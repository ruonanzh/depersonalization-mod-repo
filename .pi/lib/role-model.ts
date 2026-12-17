import { object } from "./room-design.ts";

export function modelKey(row: Record<string, unknown>) {
  const key = row.RoleModeName || object(row.ModelPathReference)?.Key;
  return typeof key === "string" ? key : "";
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
  return tag === type + ",Assembly-CSharp" || tag === type + ",Project.Scripts.Runtime";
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

export function visitRoomNpcs(value: unknown, visit: (row: Record<string, unknown>) => void) {
  if (!value || typeof value !== "object") return;
  const row = object(value);
  if (row && isRoleType(row.__type, "MOD_Data_Npc") && !row.IsPartner && !row.IsHeroNpc) visit(row);
  for (const child of Object.values(value)) visitRoomNpcs(child, visit);
}

export function roomModel(row: Record<string, unknown>) {
  const ref = object(row.Model)?._ES3Ref;
  if (ref && String(ref) !== "0") return null;
  const key = row.OverrideModelName || object(row.ModelRes)?.Key;
  return typeof key === "string" ? key : "";
}
