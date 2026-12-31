import { isUtf8 } from "node:buffer";
import { readFile } from "node:fs/promises";
import { applyBattleSkill, configuredAiSkills, skillCatalog } from "./character-battle-skills";
import { skillTarget } from "./battle-skill-target";
import { planBattleAi } from "./character-battle-ai";
import { battleFieldLiteral, battleFieldValue } from "./character-battle-fields";
import { join } from "node:path";
import { shippedConfigs, tableFiles } from "../../tools/shipped-configs.ts";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { npcPortraitSlotType, resolveFieldTexture } from "./editor-assets";
import { gameTypeName } from "./editor-types.ts";
import { candidateIndex } from "./candidate-index.ts";
import { type Es3PropertyRanges, fieldText, parseCompatibleEs3, quoteEs3String } from "./es3";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";
import { defaultHead, defaultPortrait, isRoleType, modelKey, roleModelData, rolePortraitField, roomModel, visitRoomNpcs, visitRoomRecords } from "./role-model";

const modelBinding = /^npc\.(0|[1-9]\d{0,9})\.model$/;
export function isRoleField(field: unknown): boolean {
  return typeof field === "string" && (modelBinding.test(field) || /^roleModel\.[^/\\\s]+\.portrait$/.test(field));
}

// Patch only ES3 value spans. Stringifying the document loses unquoted dictionary keys and Int64 references.
async function document(file: string) {
  const previous = await readFile(file);
  if (!isUtf8(previous)) return;
  const source = previous.toString("utf8");
  const objects = new WeakMap<object, [number, number]>();
  const properties: Es3PropertyRanges = new WeakMap();
  const doc = parseCompatibleEs3(source, undefined, objects, properties);
  if (!doc) return;
  const patches: { start: number; end: number; value: string }[] = [];
  function set(row: object, key: string, value: string) {
    const span = properties.get(row)?.get(key);
    if (span) patches.push({ start: span[0], end: span[1], value });
    else {
      const range = objects.get(row);
      if (!range) throw new Error("NPC_FIELD_MISSING");
      const start = range[1] - 1;
      patches.push({ start, end: start, value: (Object.keys(row).length ? "," : "") + quoteEs3String(key) + ":" + value });
    }
  }
  function write(dataOnly = false): Write {
    let text = source;
    for (const patch of patches.sort((a, b) => b.start - a.start))
      text = text.slice(0, patch.start) + patch.value + text.slice(patch.end);
    if (dataOnly) {
      const span = properties.get(doc!)?.get("Data");
      if (!span) throw new Error("NPC_FIELD_MISSING");
      text = '{"Data":' + text.slice(span[0], span[1] + text.length - source.length) + "}\n";
    }
    return { file, previous, bytes: Buffer.from(text) };
  }
  return { doc, source, properties, set, write, patches };
}

type CopyAssets = string | (() => string | undefined);

function* modelRoots(root: string, copyAssets?: CopyAssets) {
  yield join(root, configDir);
  const game = typeof copyAssets === "function" ? copyAssets() : copyAssets;
  if (game) yield* shippedConfigs(game);
}

export async function readRoleModelFile(file: string, local = true) {
  const data = await document(file);
  if (!data) return;
  const row = roleModelData(data.doc.Data);
  if (row) return { ...data, row, local };
}

async function lookupModel(root: string, paths: Set<string>, matches: (name: string) => boolean, copyAssets?: CopyAssets) {
  const folder = configDir + "/Game/RoleModel/";
  const projectFiles = [...paths].filter(path => path.startsWith(folder) && /^[^/]+\.txt$/.test(path.slice(folder.length)));
  for (const config of modelRoots(root, copyAssets)) {
    const local = config === join(root, configDir);
    const files = local ? projectFiles.map(file => join(root, file)) : tableFiles(join(config, "Game/RoleModel"));
    let found;
    for (const file of files) {
      const model = await readRoleModelFile(file, local);
      if (!model || !matches(String(model.row.ModelName))) continue;
      if (found) throw new Error("NPC_FIELD_CONFLICT");
      found = model;
    }
    if (found) return found;
  }
}

async function findModel(...args: Parameters<typeof lookupModel>) {
  const model = await lookupModel(...args);
  if (model) return model;
  throw new Error("NPC_RESOURCE_NOT_FOUND");
}

export type Model = Awaited<ReturnType<typeof findModel>>;
function updateDefault(model: Model, key: string, dataOnly = false) {
  const head = defaultHead(model.row);
  const ref = object(head?.IconResference);
  const value = `{"ReferenceType":1001,"Key":${quoteEs3String(key)}}`;
  if (!key) {
    // Remove the default slot, including any embedded sprite. Preserve other ES3 items verbatim.
    const list = model.row.HeadIcons;
    if (!head || !Array.isArray(list)) throw new Error("NPC_FIELD_CONFLICT");
    const raw = fieldText(model.source, model.properties);
    const keep = [];
    for (const [index, item] of list.entries()) {
      if (item === head) continue;
      const text = raw(list, String(index));
      if (!text) throw new Error("NPC_RECORD_INVALID");
      keep.push(text);
    }
    model.set(model.row, "HeadIcons", "[" + keep.join(",") + "]");
  } else if (ref) {
    if (!npcPortraitSlotType(ref.ReferenceType, ref.Key)) throw new Error("NPC_RESOURCE_NOT_FOUND");
    if (ref.ReferenceType !== 1001) model.set(ref, "ReferenceType", "1001");
    model.set(ref, "Key", quoteEs3String(key));
  } else if (head) model.set(head, "IconResference", value);
  else {
    const list = model.row.HeadIcons;
    if (list != null && !Array.isArray(list)) throw new Error("NPC_RECORD_INVALID");
    const record = `{"Type":0,"Offset":{"x":0,"y":0},"Icon":null,"IconResference":${value}}`;
    const span = model.properties.get(model.row)?.get("HeadIcons");
    const prefix = span && list?.length ? model.source.slice(span[0], span[1] - 1) + "," : "[";
    model.set(model.row, "HeadIcons", prefix + record + "]");
  }
  const write = model.write(dataOnly);
  const saved = roleModelData(parseCompatibleEs3(write.bytes.toString())?.Data);
  if (!saved || defaultPortrait(saved) !== key || (!key && defaultHead(saved))) throw new Error("NPC_VALIDATION_FAILED");
  return write;
}

async function inheritRooms(root: string, paths: Set<string>, id: number, old: string, writes: Write[]) {
  if (!old) return;
  for (const path of paths) {
    if (!path.startsWith(configDir + "/GameModules/") || !/\/Room\/[^/]+\.txt$/.test(path)) continue;
    const room = await document(join(root, path));
    if (!room) continue;
    visitRoomNpcs(object(room.doc.Design)?.value, row => {
      if (row.RoleConfigId !== id || roomModel(row) !== old) return;
      const prefab = object(row.ModelRes);
      // A second, distinct reference may be an intentional scene override.
      if (prefab?.Key && prefab.Key !== old) return;
      if (row.OverrideModelName === old) room.set(row, "OverrideModelName", "null");
      if (prefab?.Key === old) room.set(prefab, "Key", "null");
    });
    if (room.patches.length) writes.push(room.write());
  }
}

async function character(root: string, paths: Set<string>, id: number) {
  if (!Number.isSafeInteger(id) || id < 0) throw new Error("INVALID_NPC_RECORD");
  const path = `${configDir}/Game/Charator/${id}.txt`;
  if (!paths.has(path)) throw new Error("NPC_RECORD_NOT_FOUND");
  const npc = await document(join(root, path));
  if (!npc) throw new Error("NPC_RECORD_INVALID");
  const data = object(npc.doc.Data);
  const row = object(data?.value);
  if (!row || row.CharacterId !== Number(id) || !isRoleType(row.__type ?? data?.__type, "MOD.CharacterData"))
    throw new Error("INVALID_NPC_RECORD");
  return { npc, row };
}

async function sharedModel(root: string, paths: Set<string>, id: number, name: string) {
  for (const path of paths) {
    if (!path.startsWith(configDir + "/") || !path.endsWith(".txt")) continue;
    const file = path.slice(configDir.length + 1);
    const table = /^Game\/(Charator|PartnerData|CharacterCreation)\//.exec(file)?.[1];
    if (!table && !/^GameModules\/[^/]+\/Room\/[^/]+\.txt$/.test(file)) continue;
    const doc = parseCompatibleEs3(await readFile(join(root, path), "utf8"));
    // An unreadable record could refer to the same model. Edit a private copy.
    if (!doc) return true;
    if (table) {
      const row = object(object(doc.Data)?.value);
      if (!row || table === "Charator" && row.CharacterId === id) continue;
      const key = table === "CharacterCreation" ? row.RoleModelName || object(row.RoleModelReference)?.Key : modelKey(row);
      if (key === name) return true;
    } else {
      let shared = false;
      visitRoomRecords(doc, row => {
        if (shared) return;
        const type = gameTypeName(row.__type);
        if (type === "MOD_Data_Npc")
          shared = (row.RoleConfigId !== id || row.IsPartner === true || row.IsHeroNpc === true) && roomModel(row) === name;
        else if (type === "GamePlayEvent.SwitchRoleModelOption")
          shared = (object(row.ModelReference)?.Key || row.RoleModelName) === name;
        else if (type === "GamePlayEvent.WorkShopExtra.HeroSwitchRoleModel")
          shared = !row.RestModule && row.ModuleName === name;
      });
      if (shared) return true;
    }
  }
  return false;
}

export type NpcPortrait = { characterId: number; modelName: string; expectedKey: string };

// The caller has either verified this key or is registering it in the same write batch.
export async function planNpcPortrait(parent: string, paths: Set<string>, target: NpcPortrait, key: string, game?: CopyAssets) {
  return planNpcModel(parent, paths, target.characterId, target.modelName, game, (model, copied) => {
    if (defaultPortrait(model.row) !== target.expectedKey) throw new Error("NPC_FIELD_CONFLICT");
    return updateDefault(model, key, copied);
  });
}

export async function planNpcModel(parent: string, paths: Set<string>, id: number, old: string, game: CopyAssets | undefined,
  update: (model: Model, copied: boolean) => Write) {
  const root = join(parent, PROJECT_NAME);
  const { npc, row } = await character(root, paths, id);
  if (!old || modelKey(row) !== old) throw new Error("NPC_FIELD_CONFLICT");
  const used = new Set<string>();
  const model = await findModel(root, paths, name => {
    used.add(name.toLowerCase());
    return name === old;
  }, game);

  const copied = !model.local || await sharedModel(root, paths, id, old);
  const writes: Write[] = [];
  let modelName = old;
  if (copied) {
    const directory = configDir + "/Game/RoleModel/";
    for (const path of paths) if (path.startsWith(directory)) used.add(path.slice(directory.length, -4).toLowerCase());
    modelName = "NPC_" + id;
    for (let n = 2; used.has(modelName.toLowerCase()); n++) modelName = "NPC_" + id + "_" + n;
    model.set(model.row, "ModelName", quoteEs3String(modelName));
    const copy = update(model, true);
    if (roleModelData(parseCompatibleEs3(copy.bytes.toString())?.Data)?.ModelName !== modelName) throw new Error("NPC_VALIDATION_FAILED");
    writes.push({ file: join(root, directory, modelName + ".txt"), bytes: copy.bytes });
    npc.set(row, "RoleModeName", quoteEs3String(modelName));
    writes.push(npc.write());
    await inheritRooms(root, paths, id, old, writes);
  } else writes.push(update(model, false));
  return { writes, modelName, copied };
}

export async function planCharacterBattleFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], game?: string) {
  if (!Array.isArray(changes) || !changes.length) throw new Error("INVALID_NPC_FIELDS");
  const seen = new Set<string>();
  const records = new Map<number, Awaited<ReturnType<typeof character>>>();
  for (const change of changes) {
    const match = typeof change?.field === "string" && /^characterBattle\.(0|[1-9]\d{0,9})\.([\w.]+)$/.exec(change.field);
    if (!match || seen.has(change.field) || typeof change.expectedValue !== "string" || typeof change.newValue !== "string")
      throw new Error("INVALID_NPC_FIELDS");
    seen.add(change.field);
    const id = Number(match[1]), key = match[2];
    const record = records.get(id) ?? await character(join(parent, PROJECT_NAME), paths, id);
    records.set(id, record);
    if (key.startsWith("ai.") || key.startsWith("skills.")) {
      // One page control per request. Validate references against the latest file.
      if (changes.length !== 1) throw new Error("INVALID_NPC_FIELDS");
      const config = join(parent, PROJECT_NAME, configDir);
      const catalog = skillCatalog(config, game);
      if (key.startsWith("skills.")) {
        applyBattleSkill(record.row, record.npc, key, change.expectedValue, change.newValue, catalog);
      } else {
        const choices = key.endsWith(".skill") ? configuredAiSkills(record.row, catalog) : [];
        planBattleAi(record.row, record.npc.set, key, change.expectedValue, change.newValue, choices,
          (kind, id) => skillTarget(catalog.lookup(kind, id), config, game).preferenceApplicable === true);
      }
      continue;
    }
    const before = battleFieldValue(record.row, key);
    if (before === undefined) throw new Error("INVALID_NPC_FIELDS");
    if (before !== change.expectedValue) throw new Error("NPC_FIELD_CONFLICT");
    record.npc.set(record.row, key, battleFieldLiteral(key, change.newValue));
  }
  return { changes: changes.map(c => ({ field: c.field, after: c.newValue })),
    writes: [...records.values()].map(({ npc }) => npc.write()), workbookChecks: [], overrides: [] };
}

export async function planRoleFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], copyAssets?: CopyAssets) {
  const c = changes?.[0] as ProfileFieldChange & { copyModel?: boolean; characterId?: number };
  if (!Array.isArray(changes) || changes.length !== 1 || !isRoleField(c?.field) || c.copyModel === true ||
      typeof c.expectedValue !== "string" || typeof c.newValue !== "string" || c.newValue.length > 1024 ||
      /[\x00-\x1f\ud800-\udfff]/u.test(c.newValue)) throw new Error("INVALID_NPC_FIELDS");
  const root = join(parent, PROJECT_NAME);
  const writes: Write[] = [];
  let stale = false;
  const id = modelBinding.exec(c.field)?.[1];
  if (!c.newValue && (id || c.characterId === undefined || !c.expectedValue)) throw new Error("INVALID_NPC_FIELDS");
  if (id) {
    const { npc, row } = await character(root, paths, Number(id));
    const old = modelKey(row);
    if (old !== c.expectedValue) throw new Error("NPC_FIELD_CONFLICT");
    // Assigning an existing model needs only its name. Copying one still uses findModel.
    const match = await lookupModel(root, paths, name => name === c.newValue);
    if (!match && !candidateIndex().lookup("RoleModel", c.newValue))
      throw new Error("NPC_RESOURCE_NOT_FOUND");
    npc.set(row, "RoleModeName", quoteEs3String(c.newValue));
    writes.push(npc.write());
    if (old !== c.newValue) await inheritRooms(root, paths, Number(id), old, writes);
  } else {
    if (c.newValue && !await resolveFieldTexture(root, join(root, configDir), 1001, c.newValue))
      throw new Error("NPC_RESOURCE_NOT_FOUND");
    if (c.characterId !== undefined) {
      const modelName = decodeURIComponent(c.field.slice("roleModel.".length, -".portrait".length));
      if (rolePortraitField(modelName) !== c.field) throw new Error("INVALID_NPC_FIELDS");
      const plan = await planNpcPortrait(parent, paths, {
        characterId: c.characterId, modelName, expectedKey: c.expectedValue,
      }, c.newValue, copyAssets);
      writes.push(...plan.writes);
      // A private copy leaves the static page bound to the old appearance.
      stale = plan.copied;
    } else {
      const model = await findModel(root, paths, name => rolePortraitField(name) === c.field);
      if (defaultPortrait(model.row) !== c.expectedValue) throw new Error("NPC_FIELD_CONFLICT");
      writes.push(updateDefault(model, c.newValue));
    }
  }
  return { changes: [{ field: c.field, after: c.newValue }], stale, writes, workbookChecks: [], overrides: [] };
}
