import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { configDir, InvalidProject, isSafeSegment, PROJECT_NAME, type ProjectEntry } from "./native-project";

export type DeliverySnapshot = ReadonlyMap<string, string>;

export type DeliveryChanges = {
  added: string[];
  modified: string[];
  deleted: string[];
};

async function listConfigTextFiles(parent: string, signal?: AbortSignal): Promise<string[]> {
  let config = parent;
  for (const segment of [PROJECT_NAME, ...configDir.split("/")]) {
    signal?.throwIfAborted();
    config = join(config, segment);
    const info = await lstat(config).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!info) return [];
    if (!info.isDirectory()) throw new InvalidProject(`Expected a real project config directory: ${config}.`);
  }
  const files: string[] = [];
  async function walk(directory: string, prefix: string) {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      signal?.throwIfAborted();
      const path = prefix + entry.name;
      if (!isSafeSegment(entry.name)) throw new InvalidProject(`Unsupported path segment: ${JSON.stringify(path)}.`);
      if (entry.isDirectory()) await walk(join(directory, entry.name), path + "/");
      else if (!entry.isFile()) throw new InvalidProject(`Link or special file in project config: ${path}.`);
      else if (entry.name.endsWith(".txt")) files.push(path);
    }
  }
  await walk(config, "");
  return files;
}

export async function readDeliverySnapshot(
  parent: string,
  entries?: readonly ProjectEntry[],
  signal?: AbortSignal,
): Promise<DeliverySnapshot> {
  signal?.throwIfAborted();
  const prefix = configDir + "/";
  const paths = entries
    ? entries.filter(({ path, directory }) => !directory && path.startsWith(prefix) && path.endsWith(".txt"))
        .map(({ path }) => path.slice(prefix.length))
    : await listConfigTextFiles(parent, signal);
  const snapshot = new Map<string, string>();
  for (const path of paths.sort()) {
    signal?.throwIfAborted();
    const segments = path.split("/");
    if (!segments.every(isSafeSegment)) throw new InvalidProject(`Unsupported path segment: ${JSON.stringify(path)}.`);
    const content = await readFile(join(parent, PROJECT_NAME, configDir, ...segments), { signal });
    snapshot.set(path, createHash("sha256").update(content).digest("hex"));
  }
  return snapshot;
}

export function diffDeliverySnapshots(before: DeliverySnapshot, after: DeliverySnapshot): DeliveryChanges {
  const added: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  for (const [path, hash] of after) {
    const previous = before.get(path);
    if (previous === undefined) added.push(path);
    else if (previous !== hash) modified.push(path);
  }
  for (const path of before.keys()) {
    if (!after.has(path)) deleted.push(path);
  }
  return { added: added.sort(), modified: modified.sort(), deleted: deleted.sort() };
}
