import { lstat, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { buildInConfigs } from "../../tools/shipped-configs.ts";
import { editorSource } from "./editor-source.ts";
import { candidateIndex } from "./candidate-index.ts";
import { imageLimit, pngInfo } from "./mod-asset-image.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { object } from "./room-design.ts";

const npcPortraitType = 1001;

// An unassigned NPC portrait can have ReferenceType 0 or 1001.
export function npcPortraitSlotType(type: unknown, key: unknown) {
  return type === npcPortraitType || (type === 0 && (key === null || key === "")) ? npcPortraitType : null;
}

export const legacyResourceLists: Record<number, string> = {
  1: "BgmResUnitDatas", 2: "SoundResUnitDatas",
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

export function localRegistration(registry: Record<string, unknown> | undefined, type: number, key: string) {
  const entry = object(resourceRows(registry, type).findLast(row => object(row)?.Key === key));
  if (typeof entry?.Path === "string" && entry.Path)
    return { path: entry.Path, extension: typeof entry.Ext === "string" ? entry.Ext : "" };
}

async function registrations(roots: string[], refs: { type: number; key: string }[]) {
  const rows = new Map<typeof refs[number], { root: string; path: string; extension: string }>();
  for (const root of roots) {
    if (rows.size === refs.length) break;
    const contents = await readAssetConfig(join(root, "InternalConfigure.txt"));
    const registry = object(object(contents?.ResourceReferenceConfigure)?.value);
    for (const ref of refs) {
      if (rows.has(ref)) continue;
      const entry = localRegistration(registry, ref.type, ref.key);
      if (entry) rows.set(ref, { root, ...entry });
    }
  }
  return rows;
}

export async function resourceRegistration(roots: string[], type: number, key: string) {
  const ref = { type, key };
  return (await registrations(roots, [ref])).get(ref);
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
  return projectTexture(project, type, row);
}

async function projectTexture(project: string, type: number, row: { path: string; extension: string }) {
  if (!/^\.png$/i.test(row.extension)) return { source: "project", previewFile: null } as const;
  const parts = row.path.split(/[/\\]/);
  if (parts.some(part => !part || part === "." || part === ".." || /[:\x00-\x1f]/.test(part))) return undefined;
  const image = join(project, "Assets", ...parts) + row.extension;
  if (await existingFile(image)) return { source: "project", previewFile: image } as const;
  // Inventory icons also support the game's package-root fallback.
  if (type === 1004 && await existingFile(join(dirname(project), ...parts)))
    return { source: "project", previewFile: null } as const;
}

// LoadAllExtraReference applies later registrations last. Search the effective entry first.
export function editorResourceRoots(game?: string) {
  return game ? buildInConfigs(game).reverse() : [];
}

// The game sprite loader reads the base registry. Only look for overrides here.
export function textureOverrides(config: string, game: string | undefined, refs: { type: number; key: string }[]) {
  const roots = [config, ...editorResourceRoots(game)].filter(root => root !== game);
  return registrations(roots, refs);
}

export async function textureOverride(config: string, game: string | undefined, type: number, key: string) {
  const ref = { type, key };
  return (await textureOverrides(config, game, [ref])).get(ref);
}

// Field references need a registration. Rendering and copying still require actual files.
export async function registeredFieldResource(config: string, type: number, key: string, game?: string) {
  if (await registeredResource([config, ...editorResourceRoots(game)], type, key)) return true;
  return !game && !!candidateIndex().resource(type, key);
}

async function bundledPreview(row: { root: string; path: string; extension: string }) {
  const parts = row.path.split(/[/\\]/);
  if (!/^\.png$/i.test(row.extension) || parts.shift() !== "Resources" || !parts.length ||
      parts.some(part => !part || part === "." || part === ".." || /[:\x00-\x1f]/.test(part))) return null;
  try {
    let file = dirname(row.root);
    for (const part of parts.slice(0, -1)) {
      file = join(file, part);
      if (!(await lstat(file)).isDirectory()) return null;
    }
    file = join(file, parts.at(-1)! + row.extension);
    const info = await lstat(file);
    if (!info.isFile() || info.size > imageLimit) return null;
    pngInfo(await readFile(file));
    return file;
  } catch {
    // An unavailable preview does not invalidate a registered game resource.
    return null;
  }
}

export async function resolveFieldTexture(project: string, config: string, type: number, key: string, game?: string) {
  const roots = editorResourceRoots(game);
  const row = await resourceRegistration(roots.includes(config) ? roots : [config, ...roots], type, key);
  if (!row && !game) {
    const hit = candidateIndex().resource(type, key);
    if (hit) return { source: "game", previewFile: null, ...hit.catalog.origin("InternalConfigure.txt") } as const;
  }
  if (!row) return undefined;
  const metadata = editorSource(row.root, roots.includes(row.root) ? game : undefined, "InternalConfigure.txt");
  if (metadata.sourceType === "project") {
    const local = await projectTexture(project, type, row);
    return local && { ...local, ...metadata };
  }
  const previewFile = metadata.sourceType === "base_game" ? null : await bundledPreview(row);
  return { source: "game", previewFile, ...metadata } as const;
}
