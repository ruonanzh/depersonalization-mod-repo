import { readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseCompatibleEs3 } from "./es3.ts";
import { object } from "./room-design.ts";

const npcPortraitType = 1001;

// An unassigned NPC portrait can have ReferenceType 0 or 1001.
export function npcPortraitSlotType(type: unknown, key: unknown) {
  return type === npcPortraitType || (type === 0 && (key === null || key === "")) ? npcPortraitType : null;
}

export const legacyResourceLists: Record<number, string> = {
  1001: "HeadIconResUnitDatas", 1002: "CGResUnitDatas", 1003: "CloseUpResUnitDatas",
  1004: "ItemIconResUnitDaras", 1005: "MythologicalResUnitDatas", 1006: "SkillIconResUnitDatas",
  1007: "BuffIconResUnitDatas", 1008: "MagicIconResUnitDatas", 1009: "ModuleCoverResUnitDatas",
  1010: "RelationSkillIconDatas", 1011: "CharaSprUnitDatas", 1012: "MeshMapNodeIconResUnitDatas",
  1013: "TextModSceneDatas", 1014: "ExploreSkillDatas", 1015: "LogoDatas",
  1016: "OptionTipDatas", 1017: "GameAchievementDatas", 1018: "RoleModelAnimDatas",
  1019: "ShopRoleTextureDatas", 1020: "MapBgDatas", 1021: "SceneTextureDatas",
  1022: "ScenePreviewDatas", 1023: "ExtraAndEffectDatas", 10002: "RoleModelUnitDatas",
};

export async function readAssetConfig(file: string) {
  try {
    return parseCompatibleEs3(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function resourceRows(registry: Record<string, unknown> | undefined, type: number) {
  const map = object(registry?.ResourceMap);
  const list = map && Object.keys(map).length ? map[type] : registry?.[legacyResourceLists[type]];
  return Array.isArray(list) ? list : [];
}

export async function resourceRegistration(roots: string[], type: number, key: string) {
  for (const root of roots) {
    const contents = await readAssetConfig(join(root, "InternalConfigure.txt"));
    const registry = object(object(contents?.ResourceReferenceConfigure)?.value);
    const entry = object(resourceRows(registry, type).findLast(row => object(row)?.Key === key));
    if (typeof entry?.Path === "string" && entry.Path)
      return { root, path: entry.Path, extension: typeof entry.Ext === "string" ? entry.Ext : "" };
  }
}

export async function registeredResource(roots: string[], type: number, key: string) {
  return !!await resourceRegistration(roots, type, key);
}

async function existingFile(file: string) {
  try { return (await stat(file)).isFile(); }
  catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return false;
    throw error;
  }
}

export async function resolveEditorTexture(project: string, config: string, type: number, key: string, gameAssets?: string | string[]) {
  const roots = Array.isArray(gameAssets) ? gameAssets : gameAssets ? [gameAssets] : [];
  const row = await resourceRegistration([config, ...roots], type, key);
  if (!row) return undefined;
  if (row.root !== config) return { source: "game", previewFile: null } as const;
  if (!/^\.png$/i.test(row.extension)) return { source: "project", previewFile: null } as const;
  const parts = row.path.split(/[/\\]/);
  if (parts.some(part => !part || part === "." || part === ".." || /[:\x00-\x1f]/.test(part))) return undefined;
  const image = join(project, "Assets", ...parts) + row.extension;
  if (await existingFile(image)) return { source: "project", previewFile: image } as const;
  // Inventory icons also support the game's package-root fallback.
  if (type === 1004 && await existingFile(join(dirname(project), ...parts)))
    return { source: "project", previewFile: null } as const;
}
