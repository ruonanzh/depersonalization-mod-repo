import { isGameType } from "./editor-types.ts";
import { object } from "./room-design.ts";

function keyText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// Build 27502592: CharacterData.MigrateLegacyConfigModeData fills empty
// fields from CharacterPreset.ApplyBasicQuickInfo. Its changed reference
// takes precedence over the preset name, never over an explicit name.
export function characterModel(row: Record<string, unknown>) {
  const name = keyText(row.RoleModeName);
  const prefab = keyText(object(row.ModelPathReference)?.Key);
  const basic = row.HasSimplifiedConfigData === true && object(object(row.PresetData)?.BasicConfig);
  if (!basic) return { name, prefab };
  const ref = keyText(object(basic.RoleModelPathReference)?.Key);
  const projected = ref || keyText(basic.RoleModelName);
  return { name: name || projected, prefab: prefab || projected };
}

export function modelKey(row: Record<string, unknown>) {
  const { name, prefab } = characterModel(row);
  return name || prefab;
}

export function pointGroup<T extends { AnimKeys?: string[] }>(role: { PointPosDatas?: T[] } | undefined, key?: string) {
  return key ? role?.PointPosDatas?.find(g => g?.AnimKeys?.includes(key)) : undefined;
}

export function rolePortraitField(name: string) {
  return "roleModel." + encodeURIComponent(name) + ".portrait";
}

// Portrait saves allocate NPC_<id> first, then NPC_<id>_2, NPC_<id>_3, ...
export function isPrivateRoleModel(name: unknown, privateKey: string): boolean {
  return name === privateKey || (typeof name === "string" && name.startsWith(privateKey + "_") &&
    /^(?:[2-9]|[1-9]\d+)$/.test(name.slice(privateKey.length + 1)));
}

// Both names occur in build 27439983. Preserve the original tag on write.
export function isRoleType(tag: unknown, type: string) {
  return isGameType(tag, type);
}

export function roleModelData(data: unknown) {
  const record = object(data);
  const row = object(record?.value);
  if (row && isRoleType(row.__type ?? record?.__type, "RoleModelData") &&
      typeof row.ModelName === "string" && row.ModelName) return row;
}

export function defaultHead(row?: Record<string, unknown>) {
  if (Array.isArray(row?.HeadIcons)) return object(row.HeadIcons.find(head => head?.Type === 0));
}

export function defaultPortrait(row?: Record<string, unknown>) {
  const key = object(defaultHead(row)?.IconResference)?.Key;
  return typeof key === "string" ? key : "";
}

export function visitRoomRecords(value: unknown, visit: (row: Record<string, unknown>) => void) {
  if (!value || typeof value !== "object") return;
  const row = object(value);
  if (row?.__type) visit(row);
  for (const child of Object.values(value)) visitRoomRecords(child, visit);
}

export function visitRoomNpcs(value: unknown, visit: (row: Record<string, unknown>) => void) {
  visitRoomRecords(value, row => {
    if (isRoleType(row.__type, "MOD_Data_Npc") && !row.IsPartner && !row.IsHeroNpc) visit(row);
  });
}

export function roomModel(row: Record<string, unknown>) {
  const ref = object(row.Model)?._ES3Ref;
  if (ref && String(ref) !== "0") return null;
  const key = row.OverrideModelName || object(row.ModelRes)?.Key;
  return typeof key === "string" ? key : "";
}
