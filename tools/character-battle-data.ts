import { skillTarget } from "../.pi/lib/battle-skill-target.ts";
import { battleStrategyReferences } from "./battle-strategy-references.ts";
import { targetPreference } from "./battle-target-preference.ts";
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { object } from "../.pi/lib/room-design.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { isRoleType } from "../.pi/lib/role-model.ts";
import { battleSkillArt } from "./battle-skill-art.ts";
import { type Skill, skillCatalog, configuredBattleSkills, configuredAiSkills, skillInUse } from "../.pi/lib/character-battle-skills.ts";

type Row = Record<string, unknown>;

const text = (value: unknown) => typeof value === "string" ? value : "";
const integer = (value: unknown) => typeof value === "number" && Number.isInteger(value) ? value : 0;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.filter(item => object(item)) : [];

function recordData(file: string) {
  const record = object(parseCompatibleEs3(readFileSync(file, "utf8"))?.Data);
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

export async function characterBattleData(record: string, game?: string) {
  const file = resolve(record), dir = dirname(file);
  const row = recordData(file);
  if (basename(dir) !== "Charator" || basename(dirname(dir)) !== "Game" ||
      !row || !isRoleType(row.__type, "MOD.CharacterData") ||
      typeof row.CharacterId !== "number" || !Number.isInteger(row.CharacterId) || basename(file) !== row.CharacterId + ".txt")
    throw new Error("Invalid Game/Charator record");
  const catalog = skillCatalog(dirname(dirname(dir)), game);
  const skills = configuredBattleSkills(row, catalog).map(skill => ({
    ...skill, locked: skillInUse(row, skill.kind, skill.id),
  }));
  const skillOptions = {
    monster: skills.some(s => s.kind === "monster") ? catalog.list("monster") : [],
    character: skills.some(s => s.kind === "character") ? catalog.list("character") : [],
    magic: skills.some(s => s.kind === "magic") ? catalog.list("magic") : [],
  };
  const aiOptions = configuredAiSkills(row, catalog);
  function group(data: Row, common = false) {
    const pool = common ? data.CommonActions : data.Actions;
    return {
      key: common ? "" : text(data.Key), fixed:data.FixedOrderAction === true,
      random:data.RandomAction === true, reserve:data.ReserveAfterSelect === true,
      actions: (Array.isArray(pool) ? pool : []).flatMap((item, index) => {
        const action = object(item);
        if (!action) return [];
        const prefer = object(action.PreferData);
        return {
          ...catalog.lookup(action.IsMagic ? "magic" : action.IsMonster ? "monster" : "character", integer(action.Id)),
          index, hasPriority:Number.isInteger(prefer?.Priority),
          label:text(action.Name), priority:integer(prefer?.Priority),
          preference:targetPreference(prefer),
          prefer:typeof prefer?.Type === "number" ? prefer.Type : undefined,
          item:action.IsItemUsage === true, throwItem:action.IsThrowItem === true,
        };
      }),
    };
  }
  const ai = object(row.AI);
  const strategies = rows(ai?.Strategys).map(entry => group(entry));
  const keys = strategies.map(s => s.key).filter(Boolean);
  const refs = keys.length ? battleStrategyReferences(dirname(dirname(dir)), game, row.CharacterId, keys) : [];
  const common = ai ? group(ai,true) : null;
  // Locked slots need only their current image. Do not unpack every game icon for a read-only list.
  const options = skills.flatMap(s => !s.locked && skillOptions[s.kind].some(x=>x.id === s.id) ? [s.kind] : []);
  const actions = [...(common?.actions ?? []), ...strategies.flatMap(s=>s.actions)];
  const previews = [...skills, ...actions.filter(a=>!a.item && !a.throwItem),
    ...[...new Set(options)].flatMap(kind=>skillOptions[kind])];
  const byKey = new Map(previews.map(s=>[s.kind+":"+s.id,s]));
  const art = await battleSkillArt([...byKey.values()], dirname(dirname(dir)), game);
  const targets = new Map([...byKey].map(([key, skill]) => [key, skillTarget(skill, dirname(dirname(dir)), game)]));
  function withArt<T extends Skill>(skill: T) {
    const key = skill.kind+":"+skill.id;
    return { ...skill, ...art.get(key), ...targets.get(key) };
  }
  function withActions(g: ReturnType<typeof group>) {
    return { ...g, actions:g.actions.map(a=>a.item || a.throwItem ? a : withArt(a)) };
  }
  return {id:row.CharacterId, name:text(object(row.CharacterName)?.InputText), row, base:baseValues(row),
    skills:skills.map(withArt), aiOptions:aiOptions.map(withArt),
    skillOptions:{monster:skillOptions.monster.map(withArt), character:skillOptions.character.map(withArt),
      magic:skillOptions.magic.map(withArt)},
    ai:common ? {common:withActions(common), strategies:strategies.map(s => ({ ...withActions(s),
      references:refs.filter(r => r.key === s.key) }))} : null};
}
