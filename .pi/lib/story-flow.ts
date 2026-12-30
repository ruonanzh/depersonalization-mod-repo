import { createRequire } from "node:module";
import { indexProject } from "./mod-files.ts";
import { configRoot } from "./mod-index.ts";
import { taskUses } from "./task-uses.ts";
import { hiddenStoryFields } from "./story-event-text.ts";
import { designBranches } from "../../tools/room-layout.ts";

const shared = createRequire(new URL("../../editors/shared/", import.meta.url));
type Data = Record<string, any>;
type Location = { module: string; file: string; room?: string; branch?: number };
type EventRow = {
  r: Data;
  root: string;
  title: string;
  group: string;
  steps?: string;
  check?: string;
  single?: string;
};
type Event = Location & { owner: string; title: string; row: EventRow; uses: ReturnType<typeof taskUses> };
type Room = Location & {
  room: string;
  title: string;
  start: boolean;
  branches: number[];
  doors: { SelfKey: string; TargetKey: string; path: string }[];
  links: { room: string; path: string; title: string }[];
};

// Preserve the event's real root and slot names, including legacy arrays.
// Never attach a complete scene component or its other events to a door row.
function collect(events: Event[], location: Location, owner: string) {
  return ({ r, root, title, steps, check, single, group }: EventRow) => {
    if (!r) return;
    if (group !== "Tags.Tags" && group !== "Triggers" && group !== "search") {
      const fields = [steps, check, single, group === "area" && "Check"].filter(Boolean) as string[];
      if (!fields.some((key) => (Array.isArray(r[key]) ? r[key].length : r[key]))) return;
      r = Object.fromEntries(fields.map((k) => [k, r[k]]));
    }
    const row = { r, root, title, steps, check, single, group };
    const uses = taskUses(r).map((use) => ({ ...use, path: root + (use.path ? "." + use.path : "") }));
    events.push({ ...location, owner, title, row, uses });
  };
}

function roomEvents(events: Event[], room: Room, data: Data) {
  const { roomStoryNodes, roomExtraRows } = shared("./room-story.js");
  const { roomEventRows } = shared("./event-model.js");
  const states = shared("./event-catalog.json").enums.ERelationState;
  const { file, module } = room;
  const source = { file, module, room: room.room };
  const design = data.Design?.value;
  const config = data.Room.value;
  const branches = designBranches(
    design?.components?.find((c: Data) => c?.BranchDatas || c?.Branchs),
    0,
    new Map(),
  );
  const branchIds = design?.children?.map((child: Data) =>
    child?.components?.map((c: Data) => branches.get(c?._ES3Ref)?.index).find(Number.isInteger),
  );
  const nodes = roomStoryNodes(design);
  const npcNames = new Map<string, string>();
  for (const { name, c } of nodes) if (c.RoleKey && c.__type?.startsWith("MOD_Data_Npc")) npcNames.set(c.RoleKey, name);
  for (const node of nodes) {
    const { c, path } = node;
    const owner = npcNames.get(c.BindNpc) || node.name.replace(/^(Node|Npc|Door)_/i, "");
    const branch = branchIds?.[Number(path.match(/^Design\.value\.children\[(\d+)\]/)?.[1])];
    const add = collect(events, { ...source, branch }, owner);
    if (c.__type?.split(",")[0] === "MOD_Data_Door") room.doors.push({ SelfKey: c.SelfKey, TargetKey: c.TargetKey, path });
    const target = c.EnterRoomOpt;
    if (target?.RoomKey && (target.Target_Role?.IsHero || target.Target_Role?.IsUseTriggerElement))
      room.links.push({ room: target.RoomKey, path: path + ".EnterRoomOpt", title: owner });
    for (const row of roomEventRows(c, path)) {
      if (config.__type?.startsWith("VisualRoomConfig") && row.group === "Triggers" && row.r.Type === 3) row.title = "点击按钮时";
      add(row);
    }
    for (const row of roomExtraRows(c, path, {}, states)) add(row);
    for (const [i, r] of (c.EventData?.Search?.SearchTags ?? []).entries()) {
      const root = path + ".EventData.Search.SearchTags[" + i + "]";
      add({ root, r, title: r.Localization_ButtonName?.InputText || "搜索场景", steps: "Opts", check: "TagChecks", group: "search" });
      add({ root: root + ".ActionCostLimit", r: r.ActionCostLimit, title: "不消耗行动力", check: "NoCostChecks", group: "rule" });
    }
    for (const [i, r] of (c.OptionsDatas ?? []).entries())
      add({
        root: path + ".OptionsDatas[" + i + "]",
        r,
        title: "地点事件 " + (i + 1),
        steps: "Options",
        check: "Checks",
        group: "map",
      });
    for (const [check, title] of [
      ["DisplayChecks", "显示地点"],
      ["TriggerChecks", "进入地点"],
    ])
      add({ root: path, r: c, title, check, group: "rule" });
    for (const [suffix, title, list] of [
      ["BranchDatas", "分支", c.BranchDatas],
      ["ExtraDesList", "地点提示", c.ExtraDesList],
      ["EventData.Scenario.Data.ScenarioDescriptions", "场景描述", c.EventData?.Scenario?.Data?.ScenarioDescriptions],
    ])
      for (const [i, r] of (list ?? []).entries())
        add({ root: path + "." + suffix + "[" + i + "]", r, title: title + " " + (r.Index ?? i + 1), check: "Checks", group: "rule" });
  }
  const add = collect(events, source, room.title);
  for (const [key, title, check] of [
    ["MapLevelData", "阶段说明", "Checks"],
    ["RoomTipConfigData.SwitchDatas", "地点提示", "Checks"],
    ["Auido.AudioTriggers", "切换背景音乐", "ConfigChecks"],
    ["ResTrigger.TriggerDatas", "切换房间画面", "ConfigChecks"],
    ["MapBgTrigger.TriggerDatas", "切换地图背景", "ConfigChecks"],
  ]) {
    const list = key.split(".").reduce((o, k) => o?.[k], config);
    for (const [i, r] of (list ?? []).entries()) add({ root: "Room.value." + key + "[" + i + "]", r, title, check, group: "rule" });
  }
}

function moduleEvents(events: Event[], source: Location, value: Data) {
  const add = collect(events, source, "模组总览");
  for (const [steps, title] of [
    ["ConfigOpts", "进入剧情时"],
    ["ConfigAfterOpts", "开场剧情结束后"],
  ])
    add({
      root: "Module.value.IntroduceConfig.BeforeStartConfig",
      r: value.IntroduceConfig?.BeforeStartConfig,
      steps,
      title,
      group: "module",
    });
  for (const [key, title] of [
    ["ActionCostTriggerEvents", "行动事件"],
    ["RuleModuleStageTriggers", "阶段事件"],
  ])
    for (const [i, r] of (value.MeshMap?.[key] ?? []).entries())
      add({ root: "Module.value.MeshMap." + key + "[" + i + "]", r, title, steps: "Opts", check: "Checks", group: "module" });
  for (const [i, r] of (value.Shop ?? []).entries()) {
    const shop = collect(events, source, r.ShopKey || "商店 " + (i + 1));
    const root = "Module.value.Shop[" + i + "]";
    for (const [steps, title, check] of [
      ["OpenOpt", "打开商店时"],
      ["CloseOpt", "关闭商店时"],
      ["TouchRoleOpt", "点击店主时", "TouchRoleCheck"],
    ])
      shop({ root, r, steps, title, check, group: "module" });
    if (r.OverridePriceConfig)
      for (const [key, title] of [
        ["PriceSucOpt", "议价成功"],
        ["PriceFailOpt", "议价失败"],
      ])
        shop({ root: root + "." + key, r: r[key], title, steps: "options", check: "Checks", group: "module" });
    for (const [j, item] of (r.ItemOptDatas ?? []).entries())
      shop({ root: root + ".ItemOptDatas[" + j + "]", r: item, title: "商品事件", steps: "options", check: "Checks", group: "module" });
  }
}

// Native battle and status effects can contain actual story steps. Their
// enclosing combat rules remain in the owning editor.
function gameEvents(events: Event[], file: string, table: string, value: Data) {
  const owner = value.Name?.InputText || value.ItemName?.InputText || value.ModelName || file.split("/").at(-1);
  const add = collect(events, { module: "", file }, owner);
  if (table === "RoleModel") {
    for (const [steps, title] of [
      ["CreateOpts", "创建时"],
      ["DeathOpts", "死亡时"],
    ])
      add({ root: "Data.value", r: value, steps, title, group: "role" });
    return;
  }
  if (table === "RelationSkill")
    add({
      root: "Data.value.RuleModuleActionCostLimit",
      r: value.RuleModuleActionCostLimit,
      title: "免消耗条件",
      check: "NoCostChecks",
      group: "rule",
    });
  function visit(r: Data, root: string) {
    const type = r.__type?.split(",")[0] ?? "";
    if (/ConvertToGameOption$|^MOD\.(TraitEvent\.TraitToGameOption|Item_ToGameFuntionOption)$/.test(type))
      return add({ root, r, title: "执行剧情步骤", steps: "Opts", group: "story" });
    if (type.endsWith("ConvertToGameBranchCheck")) return add({ root, r, title: "检查剧情条件", single: "Check", group: "rule" });
    const skip = hiddenStoryFields(r, root);
    for (const key of Object.keys(r)) {
      const v = r[key];
      if (!v || typeof v !== "object" || skip?.includes(key)) continue;
      if (Array.isArray(v))
        v.forEach((a, i) => {
          if (a && typeof a === "object") visit(a, root + "." + key + "[" + i + "]");
        });
      else visit(v, root + "." + key);
    }
  }
  visit(value, "Data.value");
}

export async function storyFlow({ modRoot }: { modRoot: string }) {
  const events: Event[] = [],
    rooms: Room[] = [],
    chains: (Location & { path: string; chain: Data })[] = [];
  const modules = new Map<string, string>(),
    starts = new Set<string>();
  const { unreadable } = await indexProject(modRoot, undefined, (file, data) => {
    const [folder, key, section] = file.slice(configRoot.length).split("/");
    if (
      folder === "Game" &&
      data.Data?.value &&
      /^(RoleModel|Buff|Item|Trait|ExploreInitiativeSkill|Magic|BattleSkill|MonsterBattleSkill|RelationSkill)$/.test(key)
    )
      gameEvents(events, file, key, data.Data.value);
    if (folder !== "GameModules") return;
    if (/^ModuleForm[._]txt$/i.test(section)) {
      const value = data.Module?.value ?? {},
        module = value.ModuleKey || key;
      modules.set(key, module);
      const source = { module, file };
      for (const stage of value.Stages ?? []) for (const r of stage.Rooms ?? []) if (r.IsBornRoom) starts.add(key + "/" + r.DataKey);
      for (const [i, chain] of (data.ModuleRecord?.value?.TaskChainConfigs ?? []).entries()) {
        const path = "ModuleRecord.value.TaskChainConfigs[" + i + "]";
        chains.push({ ...source, path, chain });
        const add = collect(events, source, chain.ChainName?.InputText || chain.ChainKey);
        add({ root: path, r: chain, title: "任务链关闭条件", check: "CloseChecks", group: "rule" });
        for (const [j, node] of (chain.Nodes ?? []).entries())
          for (const [k, r] of (node.GuideRooms ?? []).entries())
            add({
              root: path + ".Nodes[" + j + "].GuideRooms[" + k + "]",
              r,
              title: "引导显示条件",
              check: "DisplayChecks",
              group: "rule",
            });
      }
      moduleEvents(events, source, value);
    }
    const r = data.Room?.value;
    if (section === "Room" && r?.RoomKey) {
      const room: Room = {
        file,
        module: modules.get(key) || r.ModuleKey || key,
        room: r.RoomKey,
        title: r.Localization_RoomName?.InputText || r.RoomName?.InputText || r.RoomKey,
        start: starts.has(key + "/" + r.RoomKey),
        branches: (r.ArtBranchConfig ?? []).map((b: Data) => b.BranchId).filter(Number.isInteger),
        doors: [],
        links: [],
      };
      rooms.push(room);
      roomEvents(events, room, data);
    }
  });
  return { rooms, chains, events, unreadable };
}
