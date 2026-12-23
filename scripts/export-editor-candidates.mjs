import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { legacyResourceLists, resourceRows } from "../.pi/lib/editor-assets.ts";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
import { defaultPortrait } from "../.pi/lib/role-model.ts";
import { editorSnapshotConfigs } from "../tools/shipped-configs.ts";

// Only export identifiers and short labels. Never copy arbitrary fields from a record.
const tables = {
  Achievement: ["AchievementId"],
  BattleEnhance: ["Id"],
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
const list = (path) =>
  existsSync(path) ? readdirSync(path, { withFileTypes: true }) : [];
const dirs = (path) =>
  list(path)
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
const files = (path) =>
  list(path)
    .filter((e) => e.isFile() && e.name.endsWith(".txt"))
    .map((e) => e.name)
    .sort();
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

function tableRow(table, file) {
  const data = read(file).Data;
  const row = data.value;
  const [field, name] = tables[table];
  const key = table === "Item" ? itemEffectiveId(row) : row[field];
  if (!Number.isInteger(key) && !(typeof key === "string" && key))
    throw new Error("Missing key: " + file);
  const entry = { key };
  if (name && label(row[name])) entry.name = label(row[name]);
  if (table === "Item") entry.itemType = row.ItemType;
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
  if (table === "SceneTemplate") entry.templateId = row.TemplateId;
  if (table === "RoleModel") {
    entry.actions = keys(row.AnimationList, "Key");
    const portrait = defaultPortrait(row);
    if (portrait) entry.portrait = portrait;
  }
  if (table === "ExtraAnim")
    entry.actions = keys(row.AnimationList, "AnimName");
  return entry;
}

function moduleKeys(dir) {
  const form = join(dir, "ModuleForm.txt");
  const doc = existsSync(form) ? read(form) : {};
  const record = doc.ModuleRecord?.value ?? {};
  const mod = doc.Module?.value ?? {};
  const rooms = join(dir, "Room"),
    maps = join(dir, "BigMap");
  const entries = (base, section, field, name) =>
    files(base).map((file) => {
      const row = read(join(base, file))[section].value;
      return { key: row[field] || null, name: label(row[name]), file };
    });
  return {
    key: mod.ModuleKey || record.ModuleKey || null,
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

export function candidates(root, source, build) {
  const game = join(root, "Game"),
    modules = join(root, "GameModules");
  const result = { build, source, tables: {}, resources: {}, modules: {} };
  for (const table of dirs(game)) {
    if (["ChatParam", "HotfixVerify", "UGC"].includes(table)) continue;
    if (!Object.hasOwn(tables, table))
      throw new Error("Unclassified Game table: " + table);
    const dir = join(game, table);
    result.tables[table] = files(dir)
      .map((file) => tableRow(table, join(dir, file)))
      .sort(byKey);
  }
  const add = (type, rows, field = "Id", name = "Name") => {
    result.tables[type] = rows
      .map((r) => ({ key: r[field], name: label(r[name]) }))
      .sort(byKey);
  };
  for (const type of ["BaseSkillData", "BaseRoleAttrData"]) {
    const file = join(modules, type + "TableConfig.txt");
    if (existsSync(file)) add(type, read(file)[type].value);
  }
  const global = join(game, "MOD_GlobalData.txt");
  if (existsSync(global)) {
    const data = read(global).GlobalData.value;
    add("GlobalSkills", data.Skills);
    add("GlobalRoleAttrs", data.RoleAttrs);
  }
  const interludes = join(modules, "InterludeConfig.txt");
  if (existsSync(interludes))
    add(
      "InterludesTable",
      read(interludes).InterludesTable.value,
      "ModuleKey",
      "Localization_ModuleName",
    );
  const speak = join(game, "MOD_SpeakConfigData.txt");
  if (existsSync(speak))
    add("Speak", read(speak).Speak.value.SpeakConfigData, "RoleName");
  const text = join(game, "MOD_TextParserSaveData.txt");
  if (existsSync(text))
    add(
      "KeywordCommands",
      read(text).TextParserSaveData.value.KeywordCommands,
      "Key",
    );
  for (const folder of dirs(modules))
    result.modules[folder] = moduleKeys(join(modules, folder));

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
    result.resources[type] = { registrations: rows.length, keys: valid.sort() };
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
  const snapshots = Object.entries(configs).map(([source, root]) =>
    candidates(root, source, build),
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
