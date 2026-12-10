import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseEs3 } from "./es3";
import { object } from "./room-design";

const legacyLists: Record<number, string> = {
  1001: "HeadIconResUnitDatas", 1004: "ItemIconResUnitDaras", 1005: "MythologicalResUnitDatas", 10002: "RoleModelUnitDatas",
};

export async function readAssetConfig(file: string) {
  try {
    return parseEs3(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function resourceRegistration(roots: string[], type: number, key: string) {
  for (const root of roots) {
    const contents = await readAssetConfig(join(root, "InternalConfigure.txt"));
    const registry = object(object(contents?.ResourceReferenceConfigure)?.value);
    const map = object(registry?.ResourceMap);
    const list = map && Object.keys(map).length ? map[type] : registry?.[legacyLists[type]];
    const entry = Array.isArray(list) ? object(list.findLast(row => object(row)?.Key === key)) : undefined;
    if (typeof entry?.Path === "string" && entry.Path)
      return { root, path: entry.Path, extension: typeof entry.Ext === "string" ? entry.Ext : "" };
  }
}

export async function registeredResource(roots: string[], type: number, key: string) {
  return !!await resourceRegistration(roots, type, key);
}
