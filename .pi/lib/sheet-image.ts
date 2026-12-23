import { defaultHead } from "./role-model.ts";
import { object } from "./room-design.ts";

// BattleSkillData.GetIcon uses the presence of the monster reference object.
// The action element icon is a separate decoration, not a fallback skill icon.
export function battleImageReference(
  table: string,
  row: Record<string, unknown>,
) {
  if (table === "Magic") return object(row.SpritePathReference);
  if (table === "MonsterBattleSkill" && row.MonsterSkillIconReference != null)
    return object(row.MonsterSkillIconReference);
  if (row.UseCustomIcon === true) return object(row.BattleSkillIconReference);
}

export function battleAction(table: string, row: Record<string, unknown>) {
  const action = row.ActionType;
  if (
    (table === "BattleSkill" || table === "MonsterBattleSkill") &&
    !battleImageReference(table, row) &&
    typeof action === "number" &&
    Number.isInteger(action) &&
    action >= 1 &&
    action <= 5
  )
    return action;
}

export function firstIdleFrame(row: Record<string, unknown>) {
  const animations = row.AnimationList;
  const frames = Array.isArray(animations)
    ? animations.find((x) => x?.Key === "idle")?.SpriteDatas
    : undefined;
  return Array.isArray(frames) ? object(frames[0]) : undefined;
}
export function sheetImage(table: string, row: Record<string, unknown>) {
  let ref;
  if (["BattleSkill", "MonsterBattleSkill", "Magic"].includes(table))
    ref = battleImageReference(table, row);
  else if (table === "MythicalItem")
    ref = object(row.IconReference ?? row.ProjectionIconReference);
  else if (table === "ExploreInitiativeSkill") ref = object(row.Sprite);
  else if (table === "CharacterCreation") ref = object(row.HeadIconReferenece);
  else if (table === "RoleModel") {
    const sprite = object(firstIdleFrame(row)?.AnimSprite);
    ref = sprite?.Key ? sprite : object(defaultHead(row)?.IconResference);
  } else ref = object(row.IconPathReference ?? row.CharacterIconReference);
  if (
    typeof ref?.Key === "string" &&
    ref.Key &&
    typeof ref.ReferenceType === "number" &&
    Number.isInteger(ref.ReferenceType)
  )
    return { type: ref.ReferenceType, key: ref.Key };
  if (table === "Item" && typeof row.IconPath === "string") {
    const key = row.IconPath.split("/").at(-1);
    const type = row.IconPath.includes("/Item/")
      ? 1004
      : row.IconPath.includes("/BattleSkill/")
        ? 1006
        : undefined;
    if (type && key) return { type, key };
  }
}
