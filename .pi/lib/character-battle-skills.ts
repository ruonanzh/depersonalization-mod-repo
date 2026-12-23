import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildInConfigs, tableFiles } from "../../tools/shipped-configs.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { candidateIndex, skillSelectable } from "./candidate-index.ts";

export const skillTable = { character: "BattleSkill", monster: "MonsterBattleSkill", magic: "Magic" } as const;
const slots = { character: "CharacterSkillList", monster: "MonsterSkillList", magic: "Magiclist" } as const;
type Row = Record<string, unknown>;
export type Kind = keyof typeof slots;
export type Skill = { kind: Kind; id: number; name: string; source: "project" | "game" | "unknown"; file?: string };
export type SkillCatalog = ReturnType<typeof skillCatalog>;
const object = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? v as Row : undefined;
const items = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const ids = (row: Row, kind: Kind) => items(object(row[slots[kind]])?.Ids);

export function skillCatalog(project: string, game?: string) {
  const indexes = new Map<Kind, Map<number, Skill>>();
  const excluded = new Set<Skill>();
  function index(kind: Kind) {
    const existing = indexes.get(kind);
    if (existing) return existing;
    const result = new Map<number, Skill>();
    for (const root of [project, ...(game ? buildInConfigs(resolve(game)) : [])]) {
      for (const file of tableFiles(join(root, "Game", skillTable[kind]))) {
        let row;
        try { row = object(object(parseCompatibleEs3(readFileSync(file, "utf8"))?.Data)?.value); } catch { continue; }
        const id = row?.Id, name = object(row?.Name)?.InputText;
        if (!row || typeof id !== "number" || !Number.isInteger(id) || result.has(id)) continue;
        const recordType = kind === "magic" ? "MagicData" : skillTable[kind] + "TableData";
        const actual = String(row.__type).split(",")[0];
        // Workshop 3252047536 stores base battle-skill records in MonsterBattleSkill.
        if (row.__type != null && actual !== "MOD." + recordType &&
            !(kind === "monster" && actual === "MOD.BattleSkillTableData")) continue;
        const skill: Skill = { kind, id, name: typeof name === "string" ? name : "",
          source: root === project ? "project" : "game", file };
        if (!skillSelectable(id, row.IsCover === true)) excluded.add(skill);
        result.set(id, skill);
      }
    }
    if (!game) for (const catalog of candidateIndex().sources) {
      for (const row of catalog.records(skillTable[kind])) {
        const id = row.key;
        if (typeof id !== "number" || result.has(id)) continue;
        const skill: Skill = { kind, id, name: row.name ?? "", source: "game", ...catalog.origin(row.file) };
        if (!skillSelectable(id, !!row.cover)) excluded.add(skill);
        result.set(id, skill);
      }
    }
    indexes.set(kind, result);
    return result;
  }
  return {
    lookup(kind: Kind, id: number): Skill {
      return index(kind).get(id) ?? { kind, id, name: "", source: "unknown" };
    },
    list(kind: Kind) { return [...index(kind).values()].filter(skill => !excluded.has(skill)); },
  };
}

export function configuredBattleSkills(row: Row, catalog: SkillCatalog) {
  return (Object.keys(slots) as Kind[]).flatMap(kind => ids(row, kind).flatMap((id, index) =>
    typeof id === "number" && Number.isInteger(id) ? [{ ...catalog.lookup(kind, id), index }] : []));
}

export function configuredAiSkills(row: Row, catalog: SkillCatalog): Skill[] {
  const result: Skill[] = [];
  for (const kind of Object.keys(slots) as Kind[]) {
    const owned = new Set(ids(row, kind));
    if (owned.size) result.push(...catalog.list(kind).filter(s => owned.has(s.id) && s.name.trim()));
  }
  return result;
}

export function skillInUse(row: Row, kind: Kind, id: number) {
  if (ids(row, kind).filter(value => value === id).length !== 1) return false;
  const ai = object(row.AI);
  return [ai?.CommonActions, ...items(ai?.Strategys).map(s => object(s)?.Actions)].some(group =>
    items(group).some(item => {
      const a = object(item);
      return a?.Id === id && (a.IsMagic ? "magic" : a.IsMonster ? "monster" : "character") === kind;
    }));
}

export function applyBattleSkill(row: Row, npc: { set(owner: object, key: string, value: string): void },
  slot: string, expectedValue: string, newValue: string, catalog: SkillCatalog) {
  const match = /^skills\.(monster|character|magic)\.(0|[1-9]\d{0,9})$/.exec(slot);
  if (!match) throw new Error("INVALID_NPC_FIELDS");
  const kind = match[1] as Kind, list = ids(row, kind), old = list[Number(match[2])];
  if (typeof old !== "number" || !Number.isInteger(old) || String(old) !== expectedValue)
    throw new Error("NPC_FIELD_CONFLICT");
  if (!catalog.list(kind).some(skill => String(skill.id) === newValue))
    throw new Error("NPC_RESOURCE_NOT_FOUND");
  if (newValue !== expectedValue && skillInUse(row, kind, old)) throw new Error("NPC_FIELD_CONFLICT");
  npc.set(list, match[2], newValue);
}
