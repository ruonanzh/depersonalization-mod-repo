import { readdir, realpath } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { editorSnapshotConfigs } from "../../tools/shipped-configs.ts";
import { isGameConfigPath, officialFile } from "./game-config-files.ts";
import { installedHotfix } from "./game-hotfix.ts";
import { configDir, isSafeSegment, PROJECT_NAME, readBoundFile } from "./native-project.ts";

export type DataSource = "game" | "base" | "hotfix" | "mdjx" | "mod";
type Scope = { source: DataSource; file?: string; directory?: string };
type RecordFile = { file: string; source: DataSource; read: () => Promise<string> };
type Location = { root: string; source: DataSource; path: string };

const config = PROJECT_NAME + "/" + configDir + "/";
const suffix = /[._]txt$/i;

// Normalize paths produced by find_game_asset, edit_mod_room and the sample list.
function logicalPath({ source, file, directory }: Scope, parent?: string) {
  if (file === undefined && directory === undefined) return "";
  if (file !== undefined && directory !== undefined) throw new RangeError();
  let path = (file ?? directory!).replaceAll("\\", "/");
  const strip = (prefix: string) => { if (path.startsWith(prefix)) path = path.slice(prefix.length); };
  if (source === "mod") {
    if (parent) strip("your_mods/" + basename(parent) + "/" + config);
    strip(config);
  } else if (source === "mdjx") {
    strip("StreamingAssets/");
    strip("DLCUGCProject/MDJX/" + config);
    strip(config);
  } else strip(source === "hotfix" ? "Assets/" : "StreamingAssets/");
  if (directory !== undefined) path = path.replace(/\/$/, "");
  const parts = path.split("/");
  if (!parts.every(isSafeSegment) || (file !== undefined && !suffix.test(path))) throw new RangeError();
  if (source === "mod" || source === "mdjx") {
    if (/^(your_mods|DLCUGCProject|ExtraUGCProject|Project_Depersonal|StreamingAssets|Assets)$/i.test(parts[0])) throw new RangeError();
  } else if (!isGameConfigPath(path)) throw new RangeError();
  return path;
}

export async function* es3Sources(
  assets: string | undefined, modParent: string | undefined, params: Scope, signal?: AbortSignal,
): AsyncGenerator<RecordFile> {
  signal?.throwIfAborted();
  const { source, file } = params;
  const path = logicalPath(params, modParent);
  const roots: Location[] = [];
  if (source === "mod") {
    if (!modParent) throw new Error();
    roots.push({ root: modParent, source, path: config + path });
  } else {
    if (!assets) throw new Error();
    if (source === "mdjx") roots.push({ root: editorSnapshotConfigs(assets).MDJX, source, path });
    else {
      const base = join(assets, path);
      const resolved = source === "game" && file ? officialFile(base) : base;
      if (source !== "hotfix" && resolved === base) roots.push({ root: assets, source: "base", path });
      if (source === "hotfix" || (source === "game" && (!file || resolved !== base))) {
        const root = installedHotfix(assets, false).hotfix?.configRoot;
        if (root) roots.push({ root, source: "hotfix", path });
        else if (!roots.length) throw new Error();
      }
    }
  }

  // Resolve the root once, including Windows short paths and macOS /var aliases.
  for (const location of roots) location.root = await realpath(location.root);
  function record(file: string, location: Location): RecordFile {
    return { file, source: location.source, async read() {
      const text = await readBoundFile(location.root, location.path, signal);
      if (text === undefined) throw new RangeError();
      return text;
    } };
  }
  if (file !== undefined) {
    yield record(path, roots[0]);
    return;
  }

  // Merge only the current directory. A caller can stop before visiting the next subtree.
  async function* walk(dir: string, locations: Location[]): AsyncGenerator<RecordFile> {
    const children = new Map<string, { file: string; directory: boolean; locations: Location[] }>();
    let found = false;
    for (const location of locations) {
      signal?.throwIfAborted();
      const { root, path } = location;
      try {
        const actual = await realpath(join(root, path));
        if (relative(root, actual) !== (path ? join(path, ".") : "")) throw new RangeError();
        found = true;
        for (const entry of await readdir(actual, { withFileTypes: true })) {
          const name = entry.name;
          if (!dir && source !== "mod" && source !== "mdjx" &&
            !isGameConfigPath(name, source === "game" && location.source === "hotfix")) continue;
          if (!entry.isFile() && !entry.isDirectory()) throw new Error();
          if (entry.isFile() && !(location.source === "hotfix" ? /\.txt$/i : suffix).test(name)) continue;
          const file = dir ? dir + "/" + name : name;
          const child = { ...location, path: join(path, name) };
          const key = source === "game" ? name.toLowerCase() : name;
          const prior = children.get(key);
          if (prior?.directory && entry.isDirectory()) prior.locations.push(child);
          else children.set(key, { file, directory: entry.isDirectory(), locations: [child] });
        }
      } catch (error) {
        if (locations.length === 1 || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    if (!found) throw new Error();
    for (const key of [...children.keys()].sort()) {
      signal?.throwIfAborted();
      const child = children.get(key)!;
      if (child.directory) yield* walk(child.file, child.locations);
      else yield record(child.file, child.locations[0]);
    }
  }
  yield* walk(path, roots);
}
