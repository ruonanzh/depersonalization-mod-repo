import { readFile } from "node:fs/promises";
import { officialFile } from "./game-config-files.ts";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { parseCompatibleEs3, readEs3Int32 } from "./es3";
import { es3Document } from "./es3-document";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { object } from "./room-design";
import { buildInConfigs } from "../../tools/shipped-configs.ts";
import { candidateIndex } from "./candidate-index.ts";
import { editorSource } from "./editor-source";

type Row = Record<string, unknown>;
type Binding = { value: string; span: [number, number, number?]; kind: "enemy" | "escape" };
const fightType = "GamePlayEvent.NPC.EnterFightOption";
const fieldPattern = /^battle\/([^/]+)\/([^/]+)\/Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+\/(?:escape|enemy\/(?:0|[1-9]\d*))$/;

export function isBattleField(field: unknown) {
  return typeof field === "string" && field.startsWith("battle/");
}

function outcome(actions: unknown) {
  if (!Array.isArray(actions)) return [];
  return actions.flatMap(action => {
    const row = object(action);
    if (typeof row?.__type !== "string") return [];
    const targets = new Map<string, Set<string>>();
    visitRecords(row, "", entry => {
      for (const key of ["RoomKey", "ClueKey", "EndingKey", "ChainKey", "NodeKey", "TargetNodeKey"]) {
        const value = entry[key];
        if (typeof value !== "string" || !value) continue;
        const values = targets.get(key) ?? new Set<string>();
        values.add(value);
        targets.set(key, values);
      }
    });
    return [{ type: row.__type.split(",")[0], targets: Object.fromEntries([...targets].map(([key, values]) => [key, [...values]])) }];
  });
}

export function battleDefinitions(source: string, directory: string, room: string) {
  const document = es3Document(source, true);
  const config = object(object(document.data.Room)?.value);
  if (typeof config?.RoomKey !== "string") throw new Error("BATTLE_ROOM_INVALID: Expected a room with a RoomKey.");
  const fields = new Map<string, Binding>();
  const parents = new Map<string, Row>();
  function label(path: string): string | undefined {
    for (let parent = path; parent;) {
      const record = parents.get(parent);
      const name = object(record?.Localization_ButtonName)?.InputText || record?.TipTitle;
      if (typeof name === "string" && name) return name;
      const outer = parent.replace(/(?:\.[^.\[\]]+|\[\d+\])$/, "");
      if (outer === parent) break;
      parent = outer;
    }
  }
  const encounters: { location: string; label: string; mode: string; battleScene: unknown; canEscape: unknown; escapeField?: string;
    enemies: { index: number; id: number; field?: string }[]; roomEnemies: unknown; customWaves: unknown;
    outcomes: { win: ReturnType<typeof outcome>; loss: ReturnType<typeof outcome>; escape: ReturnType<typeof outcome> } }[] = [];
  visitRecords(document.data, "", (row, path) => {
    if (!path.startsWith(".Design.value.")) return;
    parents.set(path, row);
    if (typeof row.__type !== "string" || row.__type.split(",")[0] !== fightType) return;
    const location = path.slice(1);
    const key = `battle/${encodeURIComponent(directory)}/${encodeURIComponent(room)}/${location}`;
    const generated = path.includes(".OptLines[");
    function bind(owner: Row | unknown[], property: string, suffix: string, kind: Binding["kind"], value: string) {
      const span = document.fields?.get(owner)?.get(property);
      const field = `${key}/${suffix}`;
      if (generated || !span || !fieldPattern.test(field)) return undefined;
      fields.set(field, { value, span, kind });
      return field;
    }
    const custom = row.CustomBattleCotent === true;
    const mode = custom ? row.CustomEnemyWave === true ? "waves" : "single-wave" : "room-npc";
    const escapeField = typeof row.CanEscape === "boolean" ? bind(row, "CanEscape", "escape", "escape", String(row.CanEscape)) : undefined;
    const enemies: { index: number; id: number; field?: string }[] = [];
    const mixed = Array.isArray(row.Target_EnemyKeys) && row.Target_EnemyKeys.length > 0;
    const list = row.MonsterCfgIds;
    if (mode === "single-wave" && Array.isArray(list)) list.forEach((_, index) => {
      const span = document.fields?.get(list)?.get(String(index));
      const token = readEs3Int32(span ? source.slice(span[0], span[1]) : "");
      if (token.ok) enemies.push({ index, id: token.value,
        field: !mixed ? bind(list, String(index), `enemy/${index}`, "enemy", String(token.value)) : undefined });
    });
    encounters.push({ location, label: label(path) ?? location, mode, battleScene: row.BattleSceneKey || null,
      canEscape: row.CanEscape, escapeField, enemies, roomEnemies: custom && mode === "single-wave" ? row.Target_EnemyKeys : undefined,
      customWaves: custom && mode === "waves" ? row.CustomWaveMonsters : undefined,
      outcomes: { win: outcome(row.ConfigSuc_Opt), loss: outcome(row.ConfigFail_Opt), escape: outcome(row.ConfigEscape_Opt) } });
  });
  return { roomKey: config.RoomKey, encounters, fields };
}

const characterTable = "Game/Charator";
async function readCharacterRecord(file: string) {
  try { return parseCompatibleEs3(await readFile(file, "utf8")) ?? null; }
  catch (error) {
    if (!["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
  }
}

export async function battleCharacter(project: string, paths: ReadonlySet<string> | undefined, id: number, gameAssets?: string) {
  const record = `${characterTable}/${id}.txt`;
  const local = `${configDir}/${record}`;
  // The player takes the first exact filename from BuildIn, then from UGC.
  const roots = gameAssets ? buildInConfigs(gameAssets) : [];
  if (!gameAssets) {
    const hit = candidateIndex().filename("Charator", String(id));
    if (hit) return { id, name: hit.row.name ?? "", source: "game", ...hit.catalog.origin(hit.row.file),
      skills: hit.row.MonsterSkillList ?? [] };
  }
  const config = join(project, configDir);
  const localProject = !roots.includes(config);
  if (localProject && (paths === undefined || paths.has(local))) roots.push(config);
  for (const root of roots) {
    const document = await readCharacterRecord(officialFile(join(root, record)));
    if (document === undefined) continue;
    const data = object(object(document?.Data)?.value);
    if (!data) return undefined;
    const name = object(data.CharacterName)?.InputText;
    const ids = object(data.MonsterSkillList)?.Ids;
    const metadata = editorSource(root, localProject && root === config ? undefined : gameAssets, record);
    return { id, name: typeof name === "string" ? name : "", source: metadata.sourceType === "project" ? "project" : "game",
      ...metadata,
      skills: Array.isArray(ids) ? ids.filter(id => Number.isInteger(id)) : [] };
  }
}

function readSegment(value: string) {
  try {
    const decoded = decodeURIComponent(value);
    return isSafeSegment(decoded) && encodeURIComponent(decoded) === value ? decoded : undefined;
  } catch {
    return undefined;
  }
}

export async function planBattleFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], gameAssets?: string) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("BATTLE_FIELDS_INVALID: Provide between 1 and 32 encounter edits.");
  const rooms = new Map<string, { module: string; room: string; edits: ProfileFieldChange[] }>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, moduleId, roomId] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    const module = moduleId && readSegment(moduleId), room = roomId && readSegment(roomId);
    if (!module || !room || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 16)
      throw new Error("BATTLE_FIELDS_INVALID: Use unique encounter bindings and valid values.");
    seen.add(change.field);
    const path = `${configDir}/GameModules/${module}/Room/${room}.txt`;
    if (!paths.has(path)) throw new Error(`BATTLE_ROOM_NOT_FOUND: ${path}.`);
    if (!rooms.has(path)) rooms.set(path, { module, room, edits: [] });
    rooms.get(path)!.edits.push(change);
  }
  const project = join(parent, PROJECT_NAME);
  const writes: Write[] = [], receipts: { field: string; after: string }[] = [];
  const verified = new Set<number>();
  for (const [path, { module, room, edits }] of rooms) {
    const file = join(project, path);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const { fields } = battleDefinitions(source, module, room);
    const patches: { start: number; end: number; value: string }[] = [];
    for (const { field, expectedValue, newValue } of edits) {
      const binding = fields.get(field);
      if (!binding) throw new Error(`BATTLE_FIELD_NOT_FOUND: ${field}.`);
      if (binding.value !== expectedValue) throw new Error(`BATTLE_FIELD_CONFLICT: ${field} now contains ${binding.value}.`);
      receipts.push({ field, after: newValue });
      if (binding.value === newValue) continue;
      if (binding.kind === "escape") {
        if (newValue !== "true" && newValue !== "false") throw new Error(`BATTLE_FIELD_INVALID: ${field} requires true or false.`);
      } else {
        const id = readEs3Int32(newValue);
        if (!id.ok || id.value <= 0 || String(id.value) !== newValue)
          throw new Error(`BATTLE_FIELD_INVALID: ${field} requires a positive Int32 character ID.`);
        if (!verified.has(id.value) && !await battleCharacter(project, paths, id.value, gameAssets))
          throw new Error(`BATTLE_ENEMY_NOT_FOUND: ${field} cannot resolve character ID ${newValue}. Use find_game_asset with kind=character to check the ID and source.`);
        verified.add(id.value);
      }
      patches.push({ start: binding.span[0], end: binding.span[1], value: newValue });
    }
    if (!patches.length) continue;
    const output = patches.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const saved = battleDefinitions(output, module, room).fields;
    if (edits.some(({ field, newValue }) => saved.get(field)?.value !== newValue))
      throw new Error(`BATTLE_FIELDS_INVALID: Cannot read back saved values in ${path}.`);
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  return { changes: receipts, writes, overrides: [], workbookChecks: [] };
}
