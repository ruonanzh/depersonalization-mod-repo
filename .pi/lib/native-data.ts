import { readFileSync } from "node:fs";
import { officialFile, officialFiles, officialNames, officialLogicalPath } from "./game-config-files.ts";
import { basename, join, relative } from "node:path";
import { isDirectory, isFile } from "./game-paths";
import { configDir, PROJECT_NAME } from "./native-project";
import { es3ReadMode, readEs3String } from "./es3.ts";

function list(dir: string, kind: "file" | "dir"): string[] {
  return officialNames(dir, kind)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

export function tableNames(assets: string): string[] {
  const root = join(assets, "Game");
  return [...list(root, "dir"), ...list(root, "file").filter((name) => name.endsWith(".txt"))];
}

export function tableRecordPaths(assets: string, table: string): string[] {
  const path = join(assets, "Game", table);
  if (table.endsWith(".txt")) {
    const file = officialFile(path);
    if (isFile(file)) return [file];
  }
  return officialFiles(path).filter(file => file.endsWith(".txt"))
    .sort((a, b) => basename(a).localeCompare(basename(b), "en", { numeric: true }));
}

export function recordPath(assets: string, table: string, id?: string): string | null {
  if (table.endsWith(".txt")) {
    if (id !== undefined && id !== table && id !== table.slice(0, -4)) return null;
    const path = officialFile(join(assets, "Game", table));
    return isFile(path) ? path : null;
  }
  if (id === undefined) return null;
  const path = officialFile(join(assets, "Game", table, id.endsWith(".txt") ? id : id + ".txt"));
  return isFile(path) ? path : null;
}

export function resourceKeys(file: string) {
  const source = readFileSync(file, "utf8");
  // Scan quoted tokens independently of opaque table structures.
  const mode = /[“”]/.test(source) ? es3ReadMode(source) : true;
  const quotes = mode ? /"/g : /["“”]/g;
  const separator = mode ? /[ \t\r\n]*:[ \t\r\n]*(?=")/y : /[ \t\r\n]*:[ \t\r\n]*(?=["“”])/y;
  const keys = new Set<string>();
  try {
    for (let match; (match = quotes.exec(source));) {
      const token = readEs3String(source, match.index, mode);
      quotes.lastIndex = token.end;
      if (token.value !== "Key") continue;
      separator.lastIndex = token.end;
      if (!separator.test(source)) continue;
      const key = readEs3String(source, separator.lastIndex, mode);
      if (key.value) keys.add(key.value);
      quotes.lastIndex = key.end;
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { keys: [...keys], complete: false };
  }
  return { keys: [...keys], complete: mode !== undefined };
}

export function samplePaths(assets: string): string[] {
  const roots = [join(assets, "GameModules")];
  for (const group of ["ExtraUGCProject", "DLCUGCProject"]) {
    const dir = join(assets, group);
    for (const name of list(dir, "dir")) {
      const config = join(dir, name, PROJECT_NAME, configDir);
      if (isDirectory(config)) roots.push(join(config, "GameModules"));
    }
  }
  return roots.flatMap((root) => list(root, "dir").map((name) => officialFile(join(root, name, "ModuleForm.txt"))).filter(isFile));
}

export const assetPath = (assets: string, file: string): string => relative(assets, officialLogicalPath(file, assets)).replace(/\\/g, "/");
