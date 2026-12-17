import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

// Steam 27439983. Hotfix files can change independently of appmanifest.
const runtime = "6590a4f06de4755749b2161dd2a1502238ed435ea1c2e8d3fb4c14ef4f9ee36a";
const readers = "518d42a44ffc234376c27775ed9fb216134b557ded00655490f0a49cea65e950";
const plugins = "f99cc53526d65dacfc49ded77f6f841059f8c73c0b801b0f917d31d958b7b676";
const hashes = new Map<string, { stamp: string; hash: string }>();

function matches(file: string, expected: string) {
  try {
    const stat = statSync(file, { bigint: true });
    const stamp = [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/");
    let cached = hashes.get(file);
    if (cached?.stamp !== stamp) {
      cached = { stamp, hash: createHash("sha256").update(readFileSync(file)).digest("hex") };
      hashes.set(file, cached);
    }
    return cached.hash === expected;
  } catch {
    return false;
  }
}

export function isBaseline(dir: string): boolean {
  return basename(dir) === "pc" && basename(dirname(dir)) === "HotfixBaseline";
}

export function knownRuntime(dir: string): boolean {
  return matches(join(dir, "Project.Scripts.Runtime.dll.bytes"), runtime);
}

export type ReaderBuild = "legacy" | "27439983" | "unverified";

export function readerBuild(dir?: string): ReaderBuild {
  if (!dir || !isBaseline(dir)) return "legacy";
  return knownRuntime(dir) && matches(join(dir, "Project.ES3.Generated.dll.bytes"), readers)
    && matches(join(dir, "aot_meta", "Project.Plugins.dll.bytes"), plugins) ? "27439983" : "unverified";
}
