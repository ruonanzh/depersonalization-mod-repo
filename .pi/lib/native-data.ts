import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { isDirectory, isFile } from "./game-paths";
import { configDir, PROJECT_NAME } from "./native-project";

function list(dir: string, kind: "file" | "dir"): string[] {
  if (!isDirectory(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => kind === "dir" ? entry.isDirectory() : entry.isFile())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

export function tableNames(assets: string): string[] {
  const root = join(assets, "Game");
  return [...list(root, "dir"), ...list(root, "file").filter((name) => name.endsWith(".txt"))];
}

export function tableRecordPaths(assets: string, table: string): string[] {
  const path = join(assets, "Game", table);
  if (table.endsWith(".txt") && isFile(path)) return [path];
  return list(path, "file").filter((name) => name.endsWith(".txt")).map((name) => join(path, name));
}

export function recordPath(assets: string, table: string, id?: string): string | null {
  if (table.endsWith(".txt")) {
    if (id !== undefined && id !== table && id !== table.slice(0, -4)) return null;
    const path = join(assets, "Game", table);
    return isFile(path) ? path : null;
  }
  if (id === undefined) return null;
  const path = join(assets, "Game", table, id.endsWith(".txt") ? id : id + ".txt");
  return isFile(path) ? path : null;
}

export function resourceKeys(file: string): string[] {
  const source = readFileSync(file, "utf8");
  // Some ES3 text contains escapes outside of JSON. Read serialized Key fields directly.
  const fields = source.matchAll(/"Key"\s*:\s*"((?:\\.|[^"\\])*)"/g);
  return [...new Set([...fields].map((match) => {
    try {
      return JSON.parse(match[0].slice(match[0].indexOf(":") + 1)) as string;
    } catch {
      return match[1];
    }
  }).filter(Boolean))];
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
  return roots.flatMap((root) => list(root, "dir").map((name) => join(root, name, "ModuleForm.txt")).filter(isFile));
}

export const assetPath = (assets: string, file: string): string => relative(assets, file).replace(/\\/g, "/");
