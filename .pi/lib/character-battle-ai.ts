import { quoteEs3String } from "./es3.ts";
import { object } from "./room-design.ts";

type Skill = { kind: string; id: number; source: string; name: string };

export function isBattleAiSkill(skill: Skill) {
  return ["character", "monster", "magic"].includes(skill.kind) &&
    (skill.source === "game" || skill.source === "project") && !!skill.name.trim() &&
    Number.isInteger(skill.id) && skill.id >= 0 && skill.id <= 2147483647;
}

// The caller resolves skills from the character record on disk, never from page options.
export function planBattleAi(
  row: Record<string, unknown>, set: (row: object, key: string, literal: string) => void,
  slot: string, expected: string, next: string, skills: readonly Skill[],
  acceptsPreference?: (kind: "magic" | "monster" | "character", id: number) => boolean,
) {
  const ai = object(row.AI);
  if (!ai || !Array.isArray(ai.CommonActions) || !ai.CommonActions.length) throw new Error("INVALID_NPC_FIELDS");
  function check(current: string) {
    if (expected !== current) throw new Error("NPC_FIELD_CONFLICT");
  }
  if (slot === "ai.mode") {
    check(ai.RandomAction ? "random" : ai.FixedOrderAction ? "fixed" : "priority");
    if (!["random", "fixed", "priority"].includes(next)) throw new Error("INVALID_NPC_FIELDS");
    set(ai, "RandomAction", String(next === "random"));
    set(ai, "FixedOrderAction", String(next === "fixed"));
    return;
  }
  if (slot === "ai.reserve") {
    check(String(ai.ReserveAfterSelect === true));
    if (next !== "true" && next !== "false") throw new Error("INVALID_NPC_FIELDS");
    set(ai, "ReserveAfterSelect", next);
    return;
  }
  const match = /^ai\.(0|[1-9]\d*)\.(skill|priority|preference)$/.exec(slot);
  const action = match && object(ai.CommonActions[Number(match[1])]);
  if (!match || !action || action.IsItemUsage || action.IsThrowItem) throw new Error("INVALID_NPC_FIELDS");
  if (match[2] === "priority") {
    const prefer = object(action.PreferData);
    if (!prefer || !Number.isInteger(prefer.Priority)) throw new Error("INVALID_NPC_FIELDS");
    check(String(prefer.Priority));
    if (!/^(?:0|-?[1-9]\d{0,9})$/.test(next) || Number(next) < -2147483648 || Number(next) > 2147483647)
      throw new Error("INVALID_NPC_FIELDS");
    set(prefer, "Priority", next);
    return;
  }

  if (!Number.isInteger(action.Id)) throw new Error("INVALID_NPC_FIELDS");
  const kind = action.IsMagic ? "magic" : action.IsMonster ? "monster" : "character";
  if (match[2] === "preference") {
    const prefer = object(action.PreferData);
    if (!prefer || !Number.isInteger(prefer.Type) || !/^[0-4]$/.test(String(prefer.Type)) || !/^[0-4]$/.test(next))
      throw new Error("INVALID_NPC_FIELDS");
    check(String(prefer.Type));
    if (!acceptsPreference?.(kind, Number(action.Id))) throw new Error("INVALID_NPC_FIELDS");
    set(prefer, "Type", next);
    return;
  }
  check(kind + ":" + action.Id);
  const skill = skills.find(s => s.kind + ":" + s.id === next && isBattleAiSkill(s));
  if (!skill) throw new Error("INVALID_NPC_FIELDS");
  set(action, "Id", String(skill.id));
  set(action, "Name", quoteEs3String(skill.name));
  set(action, "IsMagic", String(skill.kind === "magic"));
  set(action, "IsMonster", String(skill.kind === "monster"));
}
