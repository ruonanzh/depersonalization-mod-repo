import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gameAssemblies, isBaseline } from "./game-assemblies.ts";
export { isBaseline } from "./game-assemblies.ts";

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

export function knownRuntime(dir: string, view = gameAssemblies(dir)): boolean {
  return !view.codeIncomplete && matches(join(view.codeRoot, "Project.Scripts.Runtime.dll.bytes"), runtime);
}

export type ReaderBuild = "snapshot" | "legacy" | "27439983" | "unverified";

// The bundled rules also match the checked 27670744 baseline and code update 621.
export function usesSnapshotRules(build: ReaderBuild) {
  return build === "snapshot" || build === "27439983";
}

export function readerBuild(dir?: string): ReaderBuild {
  if (!dir) return "snapshot";
  // A physical patch folder without its baseline does not identify the AOT
  // dependency set. Never apply the Mono schema to those assemblies.
  if (/(?:^|[\\/])HotfixUpdate[\\/]code[\\/]pc[\\/]?$/i.test(dir)) return "unverified";
  if (!isBaseline(dir)) return "legacy";
  const view = gameAssemblies(dir);
  return knownRuntime(dir, view)
    && matches(join(view.codeRoot, "Project.ES3.Generated.dll.bytes"), readers)
    && matches(join(view.pluginRoot, "Project.Plugins.dll.bytes"), plugins) ? "27439983" : "unverified";
}
