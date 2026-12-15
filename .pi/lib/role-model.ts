import { object } from "./room-design.ts";

export function modelKey(row: Record<string, unknown>) {
  const key = row.RoleModeName || object(row.ModelPathReference)?.Key;
  return typeof key === "string" ? key : "";
}

export function rolePortraitField(name: string) {
  return "roleModel." + encodeURIComponent(name) + ".portrait";
}

export function roleModelData(data: unknown) {
  const record = object(data);
  const row = object(record?.value);
  if (row && (row.__type ?? record?.__type) === "RoleModelData,Assembly-CSharp" &&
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
  if (row?.__type === "MOD_Data_Npc,Assembly-CSharp" && !row.IsPartner && !row.IsHeroNpc) visit(row);
  for (const child of Object.values(value)) visitRoomNpcs(child, visit);
}

export function roomModel(row: Record<string, unknown>) {
  const ref = object(row.Model)?._ES3Ref;
  if (ref && String(ref) !== "0") return null;
  const key = row.OverrideModelName || object(row.ModelRes)?.Key;
  return typeof key === "string" ? key : "";
}
