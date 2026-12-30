import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { legacyResourceLists, resourceRows } from "../.pi/lib/editor-assets.ts";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
import { characterModel, defaultPortrait } from "../.pi/lib/role-model.ts";
import { links } from "../tools/find-skill-buff.ts";
import { effectParts } from "../tools/find-effect.ts";
import { spineFiles } from "../tools/find-animation.ts";
import { indexRecord } from "../tools/room-search-index.ts";
import { editorSnapshotConfigs } from "../tools/shipped-configs.ts";
import { officialFile, officialFiles, officialNames } from "../.pi/lib/game-config-files.ts";
import { installedHotfix } from "../.pi/lib/game-hotfix.ts";

// Only export identifiers and short labels. Never copy arbitrary fields from a record.
const tables = {
  Achievement: ["AchievementId"],
  BattleEnhance: ["Id"],
  BattleRandomEvent: ["Id", "Name"],
  BattleSkill: ["Id", "Name"],
  Buff: ["Id", "Name"],
  Career: ["Id", "Name"],
  CharacterCreation: ["Index", "Name"],
  CharacterTemplate: ["Id", "Name"],
  Charator: ["CharacterId", "CharacterName"],
  CommonBattleEffectShow: ["Id", "Key"],
  CommonShop: ["ShopKey"],
  DamageAttrInteraction: ["Id"],
  Emoji: ["Key"],
  ExploreInitiativeSkill: ["Id", "Name"],
  ExtraAnim: ["EffectName"],
  GameAchievement: ["Id", "NameLoc"],
  HelpSystemData: ["Id", "Title"],
  InterludeStudy: ["VacatId", "TitleTxt"],
  InterludeVacat: ["VacatId", "TitleTxt"],
  Item: ["ItemId", "ItemName"],
  ItemProcess: ["Id"],
  Magic: ["Id", "Name"],
  MeshMapViewConfig: ["Key"],
  MonsterBattleSkill: ["Id", "Name"],
  MythicalItem: ["Index", "Localization_Name"],
  PartnerData: ["PartnerId", "CharacterName"],
  QuickChatDefault: ["SlotIndex"],
  RelationSkill: ["Id", "Name"],
  RoleModel: ["ModelName", "Speaker"],
  RTEPlayerModData: ["Id", "Name"],
  SceneTemplate: ["TemplateName", "SceneTemName"],
  SkinAnimItem: ["Key", "SpineModelName"],
  Speaker: ["RoleName"],
  SpineAnim: ["SpineModelName"],
  TermData: ["Id", "Name"],
  TextModule: ["ModuleKey", "Localization_ModuleName"],
  Trait: ["Id", "Localization_Name"],
  Tutorial: ["Id", "Title"],
};

const read = (file) => parseCompatibleEs3(readFileSync(file, "utf8"));
const dirs = (path) => officialNames(path, "dir").sort();
// Physical files can span two volumes. Sort by logical name, never by absolute path.
const files = (path) =>
  officialFiles(path)
    .filter((file) => file.endsWith(".txt"))
    .sort((a, b) => basename(a) < basename(b) ? -1 : basename(a) > basename(b) ? 1 : 0);
const label = (v) => (typeof v === "string" ? v : (v?.InputText ?? ""));
const keys = (list, field) => [
  ...new Set(
    (list ?? []).map((r) => r[field]).filter((k) => typeof k === "string" && k),
  ),
];
const byKey = (a, b) =>
  typeof a.key === "number" && typeof b.key === "number"
    ? a.key - b.key
    : a.key < b.key
      ? -1
      : a.key > b.key
        ? 1
        : 0;

function sceneIndex(doc, template) {
  const hit = indexRecord({ root: "", file: "", template }, doc);
  if (!hit) return;
  return { branches: hit.branches, objects: hit.objects.filter(Boolean) };
}

function references(row) {
  const refs = [];
  for (const [field, ref] of Object.entries(row)) {
    if (
      ref?.Key &&
      Number.isInteger(ref.ReferenceType) &&
      ref.ReferenceType > 0
    )
      refs.push({ field, ReferenceType: ref.ReferenceType, Key: ref.Key });
  }
  return refs;
}

function tableRow(table, file) {
  const doc = read(file);
  const data = doc.Data;
  const row = data.value;
  const [field, name] = tables[table];
  const key = table === "Item" ? itemEffectiveId(row) : row[field];
  if (!Number.isInteger(key) && !(typeof key === "string" && key))
    throw new Error("Missing key: " + file);
  const entry = { key, file: "Game/" + table + "/" + basename(file) };
  if (name && label(row[name])) entry.name = label(row[name]);
  const refs = references(row);
  if (refs.length) entry.references = refs;
  if (table === "Item") {
    entry.itemType = row.ItemType;
    if (row.IconPath) entry.iconPath = row.IconPath;
    if (row.MythicalId) entry.mythicalId = row.MythicalId;
  }
  if (table === "Magic" && row.SpritePath) entry.iconPath = row.SpritePath;
  if (table === "MythicalItem") entry.itemId = row.ItemId;
  if (["BattleSkill", "MonsterBattleSkill", "Magic"].includes(table)) {
    if (row.UseItemTargetType) entry.useItemTarget = true;
    if (row.TargetSelectDatas?.length)
      entry.targets = row.TargetSelectDatas.map((target) => ({
        type: target?.TargetType,
        ...(target?.UseWeaponTargetType ? { weapon: true } : {}),
        ...(target?.TargetType === 11 ? { id: target.TargetId } : {}),
        ...(target?.Checks?.length ? { conditional: true } : {}),
      }));
  }
  if (
    [
      "Item",
      "Magic",
      "BattleSkill",
      "MonsterBattleSkill",
      "ExploreInitiativeSkill",
      "RelationSkill",
      "Buff",
      "MythicalItem",
      "Trait",
      "CommonBattleEffectShow",
    ].includes(table)
  ) {
    const preset = row.UseSimplifiedConfig && row.PresetData;
    const events = preset?.EffectConfig?.EventConfig?.EventQuickConfigs;
    const related = links({ ...row, quickEvents: events });
    for (const [field, list] of Object.entries(related))
      if (list.length) entry[field] = list;
    if (table === "Buff") {
      if (
        !entry.name &&
        typeof preset?.BasicConfig?.BuffName === "string" &&
        preset.BasicConfig.BuffName
      )
        entry.name = preset.BasicConfig.BuffName;
      for (const field of [
        "BuffType",
        "BuffEffectType",
        "OverlayType",
        "Duration",
        "MaxLayer",
      ]) {
        const n = row[field] ?? preset?.BasicConfig?.[field];
        if (Number.isInteger(n)) entry[field] = n;
      }
      entry.triggers = [
        ...new Set(
          (events ?? row.Events ?? [])
            .map((e) => e?.EBuffTrigger)
            .filter(Number.isInteger),
        ),
      ];
    }
  }
  if (table === "Charator" || table === "PartnerData") {
    entry.model = characterModel(row);
    for (const slot of [
      "MonsterSkillList",
      "CharacterSkillList",
      "Magiclist",
      "Bufflist",
      "Specialist",
      "ItemBagList",
      "ItemEquipmentList",
      "ItemWeaponList",
    ]) {
      if (row[slot]?.Ids?.length) entry[slot] = row[slot].Ids;
    }
  }
  if (table === "Charator") {
    entry.textKeys = {};
    for (const field of [
      "CharacterName",
      "CharacterNamePool",
      "CharacterDes",
      "BattleTips",
    ]) {
      const values = keys([row[field]].flat().filter(Boolean), "TarKey");
      if (values.length) entry.textKeys[field] = values;
    }
  }
  if (row.IsCover === true) entry.cover = true;
  if (table === "TermData")
    entry.kind = (row.__type ?? data.__type).split(",")[0];
  if (table === "SceneTemplate") {
    entry.templateId = row.TemplateId;
    entry.scene = sceneIndex(doc, true);
  }
  if (table === "SpineAnim") {
    entry.path = row.JsonFilePath?.replaceAll("\\", "/") ?? "";
    entry.atlas = row.AtlasTextFilePath?.replaceAll("\\", "/") ?? "";
  }
  if (table === "RoleModel") {
    entry.actions = keys(row.AnimationList, "Key");
    if (row.SpineAnimConfigName) entry.spine = row.SpineAnimConfigName;
    if (row.SpineAnimationList?.length)
      entry.mappings = row.SpineAnimationList.map((a) => [
        a.Key,
        a.SpineAnimationName,
      ]);
    const portrait = defaultPortrait(row);
    if (portrait) entry.portrait = portrait;
  }
  if (table === "ExtraAnim" || table === "CommonBattleEffectShow") {
    const common = table === "CommonBattleEffectShow";
    const parts = effectParts(
      common,
      common ? row.EffectShow?.EffectShows : row.AnimationList,
    );
    entry.actions = [...parts.actions];
    if (parts.refs.size) entry.effects = [...parts.refs.values()];
    if (parts.paths.size) entry.paths = [...parts.paths];
    if (parts.frames.size) entry.spriteNames = [...parts.frames];
    if (parts.linked.size) entry.effectNames = [...parts.linked];
  }
  if (table === "SkinAnimItem" && row.SpineSkinName)
    entry.skin = row.SpineSkinName;
  if (row.DefaultPlayAnim) entry.defaultAction = row.DefaultPlayAnim;
  return entry;
}

function moduleKeys(dir) {
  const form = officialFile(join(dir, "ModuleForm.txt"));
  const doc = existsSync(form) ? read(form) : {};
  const record = doc.ModuleRecord?.value ?? {};
  const mod = doc.Module?.value ?? {};
  const rooms = join(dir, "Room"),
    maps = join(dir, "BigMap");
  const entries = (base, section, field, name) =>
    files(base).map((path) => {
      const file = basename(path);
      const data = read(path);
      const row = data[section].value;
      const entry = { key: row[field] || null, name: label(row[name]), file };
      if (section === "Room" && file !== ".txt") {
        const scene = sceneIndex(data, false);
        if (scene) entry.scene = scene;
        const npcs = new Set(),
          items = new Set();
        function visit(node) {
          if (!node || typeof node !== "object") return;
          if (
            node.__type?.startsWith("MOD_Data_Npc,") &&
            Number.isInteger(node.RoleConfigId) &&
            node.RoleConfigId
          )
            npcs.add(node.RoleConfigId);
          if (Number.isInteger(node.ItemId) && node.ItemId)
            items.add(node.ItemId);
          for (const id of node.NeedItems?.Ids ?? [])
            if (Number.isInteger(id)) items.add(id);
          if (
            /^GamePlayEvent\.Drop\.(Add|Delete)ItemOption,/.test(node.__type)
          ) {
            for (const id of node.Ids?.length
              ? node.Ids
              : node.IdList?.length
                ? node.IdList
                : [node.Id])
              if (Number.isInteger(id) && id) items.add(id);
          }
          for (const value of Object.values(node)) visit(value);
        }
        visit(data.Design?.value);
        if (npcs.size) entry.npcs = [...npcs];
        if (items.size) entry.items = [...items];
      }
      return entry;
    });
  return {
    key: mod.ModuleKey || record.ModuleKey || null,
    hasRecord: !!doc.ModuleRecord?.value,
    rooms: entries(rooms, "Room", "RoomKey", "Localization_RoomName"),
    maps: entries(maps, "BigMapConfig", "MapKey", "MapName"),
    stages: keys(mod.Stages, "Name"),
    shops: keys(mod.Shop, "ShopKey"),
    records: keys(record.ChaptRecordConfigs, "RecordKey"),
    clues: keys(record.ChaptClueConfigs, "ClueKey"),
    hallClues: keys(doc.HallRecord?.value?.ChaptClueConfigs, "ClueKey"),
    endings: keys(record.EndingConfig, "Key"),
    tasks: (record.TaskChainConfigs ?? []).map((t) => ({
      key: t.ChainKey,
      nodes: keys(t.Nodes, "NodeKey"),
    })),
  };
}

export function snapshotBuild(assets, steamBuild) {
  const { hotfix } = installedHotfix(assets, false);
  if (!hotfix || (!hotfix.configRoot && !hotfix.codeAssetBuildId)) return steamBuild;
  const config = hotfix.configRoot ? hotfix.configBuildId : 0;
  return `${steamBuild}-cfg${config}-code${hotfix.codeAssetBuildId}`;
}

export function candidates(root, source, build) {
  const game = join(root, "Game"),
    modules = join(root, "GameModules");
  const result = {
    schema: 2,
    build,
    source,
    tables: {},
    resources: {},
    modules: {},
    clips: [],
  };
  for (const table of dirs(game)) {
    if (["ChatParam", "HotfixVerify", "UGC"].includes(table)) continue;
    if (!Object.hasOwn(tables, table))
      throw new Error("Unclassified Game table: " + table);
    const dir = join(game, table);
    result.tables[table] = files(dir)
      .map((file) => tableRow(table, file))
      .sort(byKey);
  }
  const add = (type, rows, file, field = "Id", name = "Name") => {
    result.tables[type] = rows
      .map((r, index) => ({
        key: r[field],
        name: label(r[name]),
        file: relative(root, file).replaceAll("\\", "/"),
        index,
      }))
      .sort(byKey);
  };
  // Keep paths relative to the logical game root even when reading a patch.
  const dataAt = (file) => {
    const path = officialFile(file);
    return existsSync(path) ? read(path) : undefined;
  };
  for (const type of ["BaseSkillData", "BaseRoleAttrData"]) {
    const file = join(modules, type + "TableConfig.txt");
    const config = dataAt(file);
    if (config) add(type, config[type].value, file);
  }
  const global = join(game, "MOD_GlobalData.txt");
  const globalConfig = dataAt(global);
  if (globalConfig) {
    const data = globalConfig.GlobalData.value;
    add("GlobalSkills", data.Skills, global);
    add("GlobalRoleAttrs", data.RoleAttrs, global);
  }
  const interludes = join(modules, "InterludeConfig.txt");
  const interludeConfig = dataAt(interludes);
  if (interludeConfig)
    add(
      "InterludesTable",
      interludeConfig.InterludesTable.value,
      interludes,
      "ModuleKey",
      "Localization_ModuleName",
    );
  const speak = join(game, "MOD_SpeakConfigData.txt");
  const speakConfig = dataAt(speak);
  if (speakConfig)
    add("Speak", speakConfig.Speak.value.SpeakConfigData, speak, "RoleName");
  const text = join(game, "MOD_TextParserSaveData.txt");
  const textConfig = dataAt(text);
  if (textConfig)
    add(
      "KeywordCommands",
      textConfig.TextParserSaveData.value.KeywordCommands,
      text,
      "Key",
    );
  for (const folder of dirs(modules))
    result.modules[folder] = moduleKeys(join(modules, folder));

  for (const file of spineFiles(join(root, "SpineAnims"))) {
    if (!file.endsWith(".json")) continue;
    const { animations } = JSON.parse(
      readFileSync(file, "utf8").replace(/^\uFEFF/, ""),
    );
    result.clips.push({
      file: relative(root, file).replaceAll("\\", "/"),
      actions: Object.keys(animations),
    });
  }
  result.clips.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const art = join(root, "ArtSpineConfig");
  for (const file of files(art)) {
    const row = read(file).Data.value;
    (result.tables.ArtSpineConfig ??= []).push({
      key: row.DisplayName || basename(file, ".txt"),
      file: "ArtSpineConfig/" + basename(file),
      actions: keys(row.Presentations, "Name"),
    });
  }

  const registry = read(join(root, "InternalConfigure.txt"))
    .ResourceReferenceConfigure.value;
  const map = registry.ResourceMap;
  for (const type of Object.keys(
    map && Object.keys(map).length ? map : legacyResourceLists,
  )) {
    const rows = resourceRows(registry, Number(type));
    const effective = new Map(rows.map((r) => [r.Key, r.Path]));
    const valid = [...effective]
      .filter(([k, path]) => k && path)
      .map(([k]) => k);
    result.resources[type] = {
      registrations: rows.length,
      keys: valid.sort(),
      rows: rows.map((r) => [r.Key, r.Path, r.Ext ?? null]),
    };
  }
  return result;
}

if (import.meta.main) {
  const [assets, build] = process.argv.slice(2);
  if (!assets || !/^\d+$/.test(build))
    throw new Error(
      "Usage: node scripts/export-editor-candidates.mjs <StreamingAssets> <SteamBuildId>",
    );
  const configs = editorSnapshotConfigs(resolve(assets));
  if (!existsSync(join(configs.MDJX, "Game", "Charator")))
    throw new Error("Incomplete MDJX tables");
  const output = resolve(import.meta.dirname, "../editors/candidates");
  const version = snapshotBuild(configs.base, build);
  const snapshots = Object.entries(configs).map(([source, root]) =>
    candidates(root, source, version),
  );
  mkdirSync(output, { recursive: true });
  for (const data of snapshots) {
    writeFileSync(
      join(output, data.source + ".json"),
      JSON.stringify(data, null, 2) + "\n",
    );
    console.log(
      data.source,
      Object.values(data.tables).flat().length,
      "records,",
      Object.values(data.resources).flatMap((t) => t.keys).length,
      "resource keys",
    );
  }
}
