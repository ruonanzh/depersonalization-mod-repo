import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { sheetTextChanges } from "../.pi/lib/sheet-document.ts";
import { syncVisualRoomEvents } from "../.pi/lib/room-text-fields.ts";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") &&
      !/\.(?:ts|cjs|mjs)$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { saveDocument } = await import("../.pi/lib/sheet-save.ts");
const { eventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
const { questDefinitions } = await import("../.pi/lib/apply-quest-fields.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
hooks.deregister();

const text = (InputText, TarKey = "") => ({ InputText, TarKey });
const say = (line) => ({ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Localization_Des: text(line) });
const modulePath = "GameModules/Test/ModuleForm.txt";
const form = () => ({ Module: { __type: "BaseSheetData,Project.Scripts.Runtime", value: {
  __type: "ModuleConfig,Project.Scripts.Runtime", ModuleKey: "试验", IntroduceConfig: { Localization_Name: text("原名称") },
} } });
const def = projectDefinition("module");

async function save(t, file, previous, content) {
  const modRoot = await mkdtemp(join(tmpdir(), "story-text-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const config = join(modRoot, "Project_Depersonal/Assets/Resources/Config");
  const filePath = join(config, file);
  const books = join(config, "GameModules");
  await mkdir(books, { recursive: true });
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, previous);
  const output = await saveDocument({ modRoot, filePath, previous, content });
  assert.equal(output, await readFile(filePath, "utf8"));
  return {
    data: JSON.parse(output),
    rows: async name => (await readEndingWorkbook(join(books, "Localization_" + name + ".xlsx"))).slice(1),
  };
}

test("transfer room edits update only the matching map, node and changed fields in the module", async t => {
  const modRoot = await mkdtemp(join(tmpdir(), "transfer-map-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const dir = join(modRoot, "Project_Depersonal/Assets/Resources/Config/GameModules/Test");
  await mkdir(join(dir, "Room"), { recursive: true });
  const moduleFile = join(dir, "ModuleForm.txt"), filePath = join(dir, "Room/MAP.txt");
  const destination = { RoomKey: "旧房间", Target_Node: { TargetNodeKey: "路口" } };
  const hint = { Checks: [{ __type: "RecordCheck,Assembly-CSharp", State: 1 }], Des: text("旧提示") };
  const registry = form();
  const registered = { NodeKey: "镇医院3", Name: text("原登记名"), Pos: { x: 2, y: 3, z: 0 },
    EnterRoomOpt: { ...destination, RoleDir: 3 }, ExtraDesList: [hint, { Checks: [], Des: text("单独登记") }] };
  registry.Module.value.TransferMap = { List: [
    { MapDataKey: "别的地图", NodeList: [registered] },
    { MapDataKey: "适用性地图", IsRoot: false, ParentMapKey: "旧地图", NodeList: [{ NodeKey: "其他" }, registered] },
  ] };
  const room = { Room: { value: { __type: "TransferMapConfig,Assembly-CSharp", RoomKey: "适用性地图",
    IsRoot: false, ParentKey: "旧地图" } },
    Design: { value: { components: [
      { __type: "Transform", localPosition: { x: 2, y: 2, z: 0 } },
      { __type: "MOD_Data_TransferMapNode,Assembly-CSharp", Key: "镇医院3", NodeName: text("镇医院"),
        EnterRoomOpt: { ...destination, RoleDir: 0 }, ExtraDesList: [structuredClone(hint), { Checks: [], Des: text("其他") }] },
    ] } } };
  const [transform, node] = room.Design.value.components;
  node.ExtraDesList[0].Checks[0].PlayerRecordKey = null;
  const previous = JSON.stringify(room);
  await writeFile(moduleFile, JSON.stringify(registry));
  await writeFile(filePath, previous);
  node.ExtraDesList[0].Checks[0].State = 0;
  node.EnterRoomOpt.RoomKey = "新房间";
  transform.localPosition.x = 8;
  const saved = await saveDocument({ modRoot, filePath, previous, content: JSON.stringify(room) });
  const maps = () => readFile(moduleFile, "utf8").then(s => JSON.parse(s).Module.value.TransferMap.List);
  const [other, current] = await maps();
  assert.equal(current.NodeList[1].ExtraDesList[0].Checks[0].State, 0);
  assert.equal(current.NodeList[1].ExtraDesList[1].Des.InputText, "单独登记");
  assert.deepEqual(current.NodeList[1].Pos, { x: 8, y: 3, z: 0 });
  assert.deepEqual(current.NodeList[1].EnterRoomOpt, { ...destination, RoomKey: "新房间", RoleDir: 3 });
  assert.equal(current.NodeList[1].Name.InputText, "原登记名");
  assert.equal(other.NodeList[0].ExtraDesList[0].Checks[0].State, 1);
  assert.deepEqual(current.NodeList[0], { NodeKey: "其他" });
  node.ExtraDesList[0].Des.InputText = "医院已开门";
  const translated = await saveDocument({ modRoot, filePath, previous: saved, content: JSON.stringify(room) });
  const updated = JSON.parse(translated).Design.value.components[1].ExtraDesList[0].Des;
  assert.ok(updated.TarKey);
  assert.deepEqual((await maps())[1].NodeList[1].ExtraDesList[0].Des, updated);
  const liveRoom = JSON.parse(translated);
  const checks = liveRoom.Design.value.components[1].ExtraDesList[0].Checks;
  checks.push({ __type: "TaskChainCheck,Assembly-CSharp", NodeKey: "到达" });
  const added = await saveDocument({ modRoot, filePath, previous: translated, content: JSON.stringify(liveRoom) });
  const expected = [{ __type: "RecordCheck,Assembly-CSharp", State: 0 }];
  assert.deepEqual((await maps())[1].NodeList[1].ExtraDesList[0].Checks, [...expected, checks[1]]);
  checks.pop();
  liveRoom.Room.value.IsRoot = true;
  liveRoom.Room.value.ParentKey = "";
  liveRoom.Design.value.components.push({ __type: "MOD_Data_TransferMapNode,Assembly-CSharp", Key: "未登记" });
  await saveDocument({ modRoot, filePath, previous: added, content: JSON.stringify(liveRoom) });
  const [, root] = await maps();
  assert.deepEqual(root.NodeList[1].ExtraDesList[0].Checks, expected);
  assert.equal(root.IsRoot, true);
  assert.equal(root.ParentMapKey, "");
  assert.equal(root.NodeList.length, 2);
  const rules = projectDefinition("room");
  assert.equal(rules.open(previous).encode(), previous);
  assert.match(profileBook("room").field("Nodes").help, /同步.*模组总览/);
});

test("Both native enemy skill types expose their HUD lines", () => {
  for (const name of ["MOD.MonsterBattleSkillTableData", "MOD.BattleSkillTableData"]) {
    const value = { __type: name + ",Project.Scripts.Runtime", EffectList: [
      { __type: "BattleSkillEvent.ShowHUDTextOption,Project.Scripts.Runtime", LocData: text("宣读罪名") },
    ] };
    assert.equal(eventTextFields({ Data: { value } }, "Game/MonsterBattleSkill/116.txt").size, 1);
  }
});

test("Skill names, combat dialogue and the active HUD lines share the event text save path", async t => {
  const file = "Game/BattleSkill/1018.txt";
  const value = { __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 1018 };
  const previous = JSON.stringify({ Data: { value } });
  value.OverrideNames = [{ Priority: 1, OverrideName: text("鼓舞西蒙") }];
  value.EffectList = [{ EffectOption: [
    { __type: "BattleSkillEvent.DialogOption,Assembly-CSharp", DialogData: { Localization_DesKey: text("站起来！") } },
    { __type: "BattleSkillEvent.ShowHUDTextOption,Assembly-CSharp", LocData: text("保留"), UseRandomPool: true, RandomPool: [text("振作")] },
  ] }];
  const changes = sheetTextChanges("battle_skill", {}, value);
  assert.equal(changes.length, 3);
  const { data } = await save(t, file, previous, JSON.stringify({ Data: { value } }));
  const lines = [...eventTextFields(data, file).values()].map(x => x.slot);
  assert.deepEqual(lines.map(x => x.InputText).sort(), ["鼓舞西蒙", "站起来！", "振作"].sort());
  for (const line of lines) assert.ok(line.TarKey);
  assert.equal(data.Data.value.EffectList[0].EffectOption[1].LocData.TarKey, "");
});

test("RoleModel saves creation and death dialogue, keeping a moved line and external keys", async t => {
  const file = "Game/RoleModel/Model_NPC_057.txt";
  const external = say("外部");
  external.Localization_Des.SheetKey = "external";
  const value = { __type: "RoleModelData,Project.Scripts.Runtime", ModelName: "Model_NPC_057",
    CreateOpts: [say("原句"), say("保留"), external], DeathOpts: [] };
  const previous = JSON.stringify({ Data: { value } });
  const before = structuredClone(value);
  value.CreateOpts.reverse();
  assert.deepEqual(sheetTextChanges("role_model", before, value), []);
  value.CreateOpts[2].Localization_Des.InputText = "你好";
  value.CreateOpts[0].Localization_Des.InputText = "外部改动";
  value.DeathOpts.push({ __type: "GamePlayEvent.Check.CheckOption", ConfigSuccessOpts: [{
    __type: "GamePlayEvent.TimeLine.NpcEachDialogOption", Dialogs: [{ Data: { Localization_DesKey: text("再见") } }],
  }] });
  const { data, rows } = await save(t, file, previous, JSON.stringify({ Data: { value } }));
  const lines = [...eventTextFields(data, file).values()].map(x => x.slot);
  assert.deepEqual(lines.map(x => x.InputText), ["保留", "你好", "再见"]);
  assert.deepEqual(await rows("EventText"), lines.slice(1).map(x => [x.TarKey, x.InputText]));
  assert.equal(data.Data.value.CreateOpts[0].Localization_Des.SheetKey, "external");
});

test("One module save writes task, event and title text to their original workbooks", async t => {
  const previous = JSON.stringify(form(), null, 2) + "\n";
  const model = def.open(previous);
  const v = model.data.Data.value;
  v.IntroduceConfig.Localization_Name.InputText = "新名称";
  v.IntroduceConfig.BeforeStartConfig = { ConfigOpts: [say("开篇")], ConfigAfterOpts: [say("后记")] };
  v.MeshMap = {
    ActionCostTriggerEvents: [{ TriggerLoc: text("行动结束"), Opts: [say("行动")] }],
    RuleModuleStageTriggers: [{ TriggerLoc: text("黄昏"), Opts: [say("进阶")] }],
  };
  v.Shop = [{ OverridePriceConfig: true, PriceSucOpt: [say("成交")] }, { OverridePriceConfig: false, PriceSucOpt: [say("未启用")] }];
  (v.Records ??= {}).TaskChainConfigs = [{ ChainKey: "主线", ChainName: text("寻路"), Nodes: [
    { NodeKey: "门口", NodeName: text("找到入口"), Description: text("拜访馆长"), GuideRooms: [{ Localization_Tip: text("博物馆") }] },
  ] }];
  const content = model.encode();
  const { data, rows } = await save(t, modulePath, previous, content);
  assert.equal(data.ModuleRecord.value.__type, "RecordSignConfig,Project.Scripts.Runtime");
  assert.equal(data.ModuleRecord.value.ModuleKey, "试验");
  assert.equal(data.Module.value.Records, undefined);
  const tasks = [...questDefinitions(data, "Test").fields.values()];
  assert.equal(tasks.length, 4);
  const events = [...eventTextFields(data, modulePath).values()];
  assert.deepEqual(events.map(x => x.text), ["开篇", "后记", "行动结束", "行动", "黄昏", "进阶", "成交"]);
  for (const [book, slots] of [["Quest_Test", tasks], ["EventText", events]])
    assert.deepEqual(await rows(book), slots.map(({ slot }) => [slot.TarKey, slot.InputText]));
  assert.deepEqual(await rows("Module_Test"), [[data.Module.value.IntroduceConfig.Localization_Name.TarKey, "新名称"]]);
  assert.equal(data.Module.value.Shop[1].PriceSucOpt[0].Localization_Des.TarKey, "");
  assert.deepEqual(def.textChanges(model.data, def.open(content).data), []);
});

test("Moving tasks preserves bindings and does not schedule another localization write", () => {
  const before = form();
  before.ModuleRecord = { value: { TaskChainConfigs: [
    { ChainKey: "a", ChainName: text("甲", "original"), Nodes: [] }, { ChainKey: "b", ChainName: text("乙"), Nodes: [] },
  ] } };
  const a = def.open(JSON.stringify(before)), b = def.open(JSON.stringify(before));
  const chains = b.data.Data.value.Records.TaskChainConfigs;
  chains.reverse();
  assert.deepEqual(def.textChanges(a.data, b.data), []);
  chains[1].ChainName.InputText = "新甲";
  const changes = def.textChanges(a.data, b.data);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].previous, text("甲", "original"));
});

const bridge = name => ({ __type: name + ",Project.Scripts.Runtime", Opts: [say("新台词")] });
const battle = () => ({ EffectOption: [bridge("BattleSkillEvent.ConvertToGameOption")] });
for (const [table, type, payload] of [
  ["Item", "ItemData", { EquipmentConfigData: { InfoDatas: [
    { BaseOptions: [bridge("MOD.Item_ConvertToGameOption")] },
  ] } }],
  ["Trait", "TraitData", { WakeEvent: { Triggers: [
    { Options: [bridge("MOD.TraitEvent.TraitToGameOption")] },
  ] } }],
  ["ExploreInitiativeSkill", "ExploreInitiativeSkillData", { Opts: [bridge("Initiative_ConvertToGameOption")] }],
  ["BattleSkill", "BattleSkillTableData", { EffectList: [battle()] }],
  ["MonsterBattleSkill", "MonsterBattleSkillTableData", { EffectList: [battle()] }],
  ["Magic", "MagicData", { MagicEffectList: [battle()] }],
]) {
  test(table + " saves nested story text without touching presets or the catalog", async t => {
    const file = "Game/" + table + "/17.txt";
    const value = { __type: "MOD." + type + ",Project.Scripts.Runtime", [table === "Item" ? "ItemId" : "Id"]: 17 };
    const previous = JSON.stringify({ Data: { value } });
    Object.assign(value, payload, { PresetData: bridge("MOD.Item_ConvertToGameOption") });
    const { data, rows } = await save(t, file, previous, JSON.stringify({ Data: { value } }));
    const fields = [...eventTextFields(data, file).values()];
    assert.equal(fields.length, 1);
    assert.match(fields[0].slot.TarKey, /^dp_event_text_/);
    assert.deepEqual(await rows("EventText"), [[fields[0].slot.TarKey, "新台词"]]);
    assert.deepEqual(data.Data.value.PresetData, value.PresetData);
  });
}

test("Item saves active results and skips the older result cache", () => {
  const current = bridge("MOD.Item_ToGameFuntionOption");
  const hidden = bridge("MOD.Item_ConvertToGameOption");
  const next = { ConfigData: [{
    ResultFuncs: { 2: [hidden] },
    ConfigResultFuncs: { IgnoreGreatResult: false, SuccessOpts: [current], GreatSuccessOpts: [hidden] },
  }] };
  assert.deepEqual(sheetTextChanges("item", {}, next).map(x => x.field), [
    "Data.value.ConfigData[0].ConfigResultFuncs.SuccessOpts[0].Opts[0].Localization_Des",
  ]);
});

test("Item replacement charges use the same text saving path as equipment effects", () => {
  const next = { ReplaceChargingConfig: [{ BaseOptions: [bridge("MOD.Item_ToGameFuntionOption")] }] };
  assert.deepEqual(sheetTextChanges("item", {}, next).map(x => x.field), [
    "Data.value.ReplaceChargingConfig[0].BaseOptions[0].Opts[0].Localization_Des",
  ]);
});

test("Moving a room line preserves its own translation when inserting another line before it", () => {
  const room = projectDefinition("room");
  const open = lines => room.open(JSON.stringify({
    Room: { value: { __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "Store" } },
    Design: { value: { components: [{ __type: "MOD_Data_Door,Assembly-CSharp", ConfigBeforeOpts: lines }] } },
  })).data;
  const old = say("旧台词");
  old.Localization_Des.TarKey = "shared";
  const before = open([old, say("第二句")]);
  assert.deepEqual(room.textChanges(before, open([say("第二句"), old])), []);
  old.Localization_Des.InputText = "改过的台词";
  const changes = room.textChanges(before, open([say("开场白"), old, say("第二句")]));
  assert.deepEqual(changes.map(c => [c.current.InputText, c.previous?.TarKey, c.manual]), [
    ["开场白", undefined, false], ["改过的台词", "shared", false],
  ]);
});

test("Mesh room saves the current searches, scenario, door and NPC after moving and removing searches", async t => {
  const file = "GameModules/Park/Room/Square.txt";
  const SearchTags = [
    { Localization_ButtonName: text("旧按钮", "key1") },
    { Localization_ButtonName: text("已移除", "key2") },
    { Localization_ButtonName: text("保留", "key3") },
  ];
  const event = { Search: { SearchTags }, Scenario: { Data: {
    ScenarioTitle: text("旧标题"), ScenarioDescriptions: [{ Value: text("旧描述") }],
  } } };
  const components = [
    { __type: "MOD_Data_Node,Project.Scripts.Runtime", EventData: event },
    { __type: "MOD_Data_Door,Project.Scripts.Runtime", Localization_ButtonName: text("旧门") },
    { __type: "MOD_Data_Npc,Project.Scripts.Runtime", Localization_OverrideName: text("旧人") },
  ];
  const room = { Room: { value: { __type: "MeshRoomConfig,Project.Scripts.Runtime", RoomKey: "Square",
    Localization_RoomName: text("旧广场") } }, Design: { value: { children: [{ components }] } } };
  const previous = JSON.stringify(room);
  SearchTags.splice(1, 1);
  SearchTags.reverse();
  SearchTags[1].Localization_ButtonName.InputText = "调查游客";
  SearchTags.push({ Localization_ButtonName: text("检查喷泉"), Localization_ButtonDes: text("需要行动力"), Opts: [say("水面很安静。")] });
  event.Scenario.Data.ScenarioTitle.InputText = "标题";
  event.Scenario.Data.ScenarioDescriptions[0].Value.InputText = "描述";
  components[1].Localization_ButtonName.InputText = "前往大门";
  components[2].Localization_OverrideName.InputText = "小丑";
  room.Room.value.Localization_RoomName.InputText = "广场";
  const { data, rows } = await save(t, file, previous, JSON.stringify(room));
  const labels = data.Design.value.children[0].components[0].EventData.Search.SearchTags;
  assert.deepEqual(labels[0].Localization_ButtonName, text("保留", "key3"));
  const events = await rows("EventText");
  const books = [...await rows("TextRoom_Park"), ...events];
  assert.deepEqual(books.map(r => r[1]).sort(),
    ["调查游客", "检查喷泉", "需要行动力", "水面很安静。", "标题", "描述", "前往大门", "小丑", "广场"].sort());
  const fields = [...eventTextFields(data, file).values()].map(({ slot }) => [slot.TarKey, slot.InputText]);
  assert.deepEqual(events.sort(), fields.filter(([key]) => key !== "key3").sort());
});

test("Visual room keeps a bound node and its script steps on one localization key", async t => {
  const file = "GameModules/School/Room/Phone.txt";
  const script = { __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "旁白:\n请投币",
    List: [{ Text: "请投币" }], OptLines: [say("请投币")] };
  const node = { __type: "MOD_Data_Node,Assembly-CSharp", _ES3Ref: "1234567890123456789",
    EventData: { Triggers: [{ ConfigFuncs: [script] }] } };
  const mirror = { _ES3Ref: node._ES3Ref, EventData: structuredClone(node.EventData) };
  const binding = { __type: "SceneObjectBindComponent,Assembly-CSharp", NodeList: [
    { _ES3Ref: "other", EventData: { Triggers: [] } }, mirror,
  ] };
  const room = { Room: { value: { __type: "VisualRoomConfig,Assembly-CSharp", RoomKey: "Phone" } },
    Design: { value: { components: [binding], children: [{ components: [node] }] } } };
  const previous = JSON.stringify(room);
  const edit = projectDefinition("room").open(previous);
  assert.equal(edit.encode(), previous);
  const source = edit.scene.Design.value.children[0].components[0];
  source.EventData.Triggers[0].ConfigFuncs[0].OptLines[0].Localization_Des.InputText = "先投币，再拨号。";
  syncVisualRoomEvents(edit.scene, source);
  const content = edit.encode();
  assert.deepEqual(JSON.parse(content).Design.value.components[0].NodeList[1].EventData, source.EventData);
  const { data, rows } = await save(t, file, previous, content);
  const root = data.Design.value;
  const saved = root.children[0].components[0].EventData, copy = root.components[0].NodeList;
  const step = saved.Triggers[0].ConfigFuncs[0];
  assert.deepEqual(copy[1].EventData, saved);
  assert.deepEqual(copy[0], binding.NodeList[0]);
  assert.deepEqual(step.List, script.List);
  assert.equal(step.Content, script.Content);
  const line = step.OptLines[0].Localization_Des;
  assert.deepEqual(await rows("EventText"), [[line.TarKey, "先投币，再拨号。"]]);
});

for (const type of ["TextRoomConfig", "MapRoomConfig", "TransferMapConfig", "ExploreRoomConfig", "BattleRoomConfig", "MeshRoomConfig", "VisualRoomConfig"]) {
  test(type + " saves new event lines once, preserving existing room text routes", async t => {
    const file = "GameModules/Test/Room/Store.txt";
    const room = { Room: { value: { __type: type + ",Assembly-CSharp", RoomKey: "Store" } },
      Design: { value: { components: [] } } };
    const previous = JSON.stringify(room);
    const map = type === "MapRoomConfig" || type === "TransferMapConfig";
    const lines = [say("刚到商店"), {
      __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
      Dialogs: [{ Data: { Localization_DesKey: text("要买什么？"), Override_Localization_Name: text("老板") } }],
    }];
    room.Design.value.components.push(map
      ? { __type: (type === "MapRoomConfig" ? "MOD_Data_MapNode" : "MOD_Data_TransferMapNode") + ",Assembly-CSharp",
          OptionsDatas: [{ Options: lines }] }
      : { __type: "MOD_Data_Door,Assembly-CSharp", ConfigBeforeOpts: lines });
    const { data, rows } = await save(t, file, previous, JSON.stringify(room));
    const component = data.Design.value.components[0];
    const [narrator, talk] = map ? component.OptionsDatas[0].Options : component.ConfigBeforeOpts;
    const line = talk.Dialogs[0].Data;
    const translated = await rows("EventText");
    if (!map) translated.push(...await rows("TextRoom_Test"));
    assert.deepEqual(translated.sort(), [narrator.Localization_Des, line.Localization_DesKey, line.Override_Localization_Name]
      .map(x => [x.TarKey, x.InputText]).sort());
  });
}
