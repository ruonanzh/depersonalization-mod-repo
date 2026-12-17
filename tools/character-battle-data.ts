import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { object, parseEs3 } from "../.pi/lib/room-design.ts";
import { isRoleType } from "../.pi/lib/role-model.ts";
import { buildInConfigs, tableFiles } from "./shipped-configs.ts";

type Row = Record<string, unknown>;
const tables = { character: "BattleSkill", monster: "MonsterBattleSkill", magic: "Magic" } as const;
type Kind = keyof typeof tables;
type Skill = { kind: Kind; id: number; name: string; source: "project" | "game" | "unknown"; file?: string };
const text = (value: unknown) => typeof value === "string" ? value : "";
const integer = (value: unknown) => typeof value === "number" && Number.isInteger(value) ? value : 0;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.filter(item => object(item)) : [];

function recordData(file: string) {
  const record = object(parseEs3(readFileSync(file, "utf8"))?.Data);
  return object(record?.value);
}

// RoleData.GetBaseMaxHp/Mp, AddDamage and BaseDodgeValue. Use BattleConfig's
// default ratios for the preview, before equipment and temporary effects.
function baseValues(row: Row) {
  const strength = integer(row.Strength), dexterity = integer(row.Dexterity);
  return {
    HP: Math.max(1, Math.ceil(integer(row.Constitution) / 5) + integer(row.HP_Extra)),
    MP: Math.max(0, Math.ceil(integer(row.Intelligence) / 5) + integer(row.MP_Extra)),
    SV: integer(row.WillPower),
    DB: text(row.DB_Extra) || (strength < 30 ? "0" : "1D" + Math.ceil(strength / 20)),
    Dodge: Math.floor(dexterity / 2) + integer(row.Dodge_Extra),
    Speed: dexterity + integer(row.Speed_Extra),
  };
}

function catalog(project: string, game?: string) {
  const indexes = new Map<Kind, Map<number, Skill>>();
  return (kind: Kind, id: number): Skill => {
    let index = indexes.get(kind);
    if (!index) {
      index = new Map();
      indexes.set(kind, index);
      for (const root of [project, ...(game ? buildInConfigs(resolve(game)) : [])]) {
        for (const file of tableFiles(join(root, "Game", tables[kind]))) {
          let row;
          try { row = recordData(file); } catch { continue; }
          if (!row || typeof row.Id !== "number" || index.has(row.Id)) continue;
          index.set(row.Id, {kind, id:row.Id, name:text(object(row.Name)?.InputText),
            source:root === project ? "project" : "game", file});
        }
      }
    }
    return index.get(id) ?? {kind, id, name:"", source:"unknown"};
  };
}

export async function characterBattleData(record: string, game?: string) {
  const file = resolve(record), dir = dirname(file);
  const row = recordData(file);
  if (basename(dir) !== "Charator" || basename(dirname(dir)) !== "Game" ||
      !row || !isRoleType(row.__type, "MOD.CharacterData") ||
      typeof row.CharacterId !== "number" || !Number.isInteger(row.CharacterId) || basename(file) !== row.CharacterId + ".txt")
    throw new Error("Invalid Game/Charator record");
  const lookup = catalog(dirname(dirname(dir)), game);
  const skills: Skill[] = [];
  for (const [field, kind] of [["CharacterSkillList","character"],["MonsterSkillList","monster"],["Magiclist","magic"]] as const) {
    const ids = object(row[field])?.Ids;
    if (Array.isArray(ids)) for (const id of ids) if (Number.isInteger(id)) skills.push(lookup(kind, id));
  }
  function group(data: Row, common = false) {
    return {
      key: common ? "" : text(data.Key), fixed:data.FixedOrderAction === true,
      random:data.RandomAction === true, reserve:data.ReserveAfterSelect === true,
      actions: rows(common ? data.CommonActions : data.Actions).map(action => {
        const prefer = object(action.PreferData);
        return {
          ...lookup(action.IsMagic ? "magic" : action.IsMonster ? "monster" : "character", integer(action.Id)),
          label:text(action.Name), priority:integer(prefer?.Priority),
          prefer:typeof prefer?.Type === "number" ? prefer.Type : undefined,
          item:action.IsItemUsage === true, throwItem:action.IsThrowItem === true,
        };
      }),
    };
  }
  const ai = object(row.AI);
  return {id:row.CharacterId, name:text(object(row.CharacterName)?.InputText), row, base:baseValues(row), skills,
    ai:ai ? {common:group(ai,true), strategies:rows(ai.Strategys).map(data => group(data))} : null};
}
