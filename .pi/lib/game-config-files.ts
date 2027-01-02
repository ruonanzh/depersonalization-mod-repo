import { lstatSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { installedHotfix, gameProfile } from "./game-hotfix.ts";

function config(assets: string) {
  return installedHotfix(assets, false).hotfix;
}

export function officialBuild(assets: string): string {
  const patch = config(assets);
  return patch?.configRoot ? [patch.configRoot, patch.branch, patch.appVersion, patch.configBuildId].join("|") : "";
}

export function configSourceLine(assets: string): string {
  const patch = config(assets);
  return patch?.configRoot ? `Config: #${patch.configBuildId} (${patch.configRoot} over ${assets})` : "";
}

// Only official config paths participate. DLC, Workshop, ExtraUGCProject,
// editor snapshots and the bound project keep their existing priority.
const gameDirectories = new Set(["Game", "GameModules", "ArtSpineConfig", "ExhibitionMode", "Mobile", "NetworkHallRoom"]);
const gameFiles = new Set(["AllInternaleVoicePackge.txt", "InternalConfigure.txt", "SceneTextureFilterName.txt"]);

export function isGameConfigPath(path: string, patch = false) {
  // FixData is an ES3 file on disk, with no confirmed FactoryConfigLoader.ReadPath call.
  return gameDirectories.has(path.split(/[\\/]/, 1)[0]) || gameFiles.has(path) || (!patch && path === "FixData.txt");
}

function patchPath(path: string) {
  const full = resolve(path);
  const marker = sep + "StreamingAssets" + sep;
  const start = full.lastIndexOf(marker);
  if (start < 0) return;
  const rel = full.slice(start + marker.length);
  if (!isGameConfigPath(rel, true)) return;
  const root = config(full.slice(0, start + marker.length - 1))?.configRoot;
  if (root) return join(root, rel);
}

export function officialFile(path: string): string {
  if (!/\.txt$/i.test(path)) return path;
  const patch = patchPath(path);
  return patch && lstatSync(patch, { throwIfNoEntry: false })?.isFile() ? patch : path;
}

export function officialLogicalPath(path: string, assets: string): string {
  if (path.startsWith(assets + sep)) return path;
  const root = join(gameProfile(), "Assets");
  if (!path.startsWith(root + sep)) return path;
  return join(assets, relative(root, path));
}

function directory(dir: string) {
  return lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;
}

export function officialDirectoryExists(dir: string): boolean {
  if (directory(dir)) return true;
  const patch = patchPath(dir);
  return !!patch && directory(patch);
}

function entries(dir: string, kind: "file" | "dir", full: boolean): string[] {
  const patch = patchPath(dir);
  const names = new Map<string, string>();
  for (const root of [dir, patch]) {
    if (!root || !directory(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (kind === "dir" ? !entry.isDirectory() : !entry.isFile()) continue;
      if (root === patch && kind === "file" && !/\.txt$/i.test(entry.name)) continue;
      names.set(patch ? entry.name.toLowerCase() : entry.name, full ? join(root, entry.name) : entry.name);
    }
  }
  return [...names.values()];
}

export function officialNames(dir: string, kind: "file" | "dir"): string[] {
  return entries(dir, kind, false);
}

// Resolve a whole table with two directory listings instead of probing every ID.
export function officialFiles(dir: string): string[] {
  return entries(dir, "file", true);
}
