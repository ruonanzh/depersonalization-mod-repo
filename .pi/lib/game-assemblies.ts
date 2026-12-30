import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { gameHotfix } from "./game-hotfix.ts";

export function isBaseline(dir: string): boolean {
  return basename(dir) === "pc" && basename(dirname(dir)) === "HotfixBaseline";
}

// Keep the recorded directory stable. A new code build can arrive or roll
// back while the Agent Host is still running. Never merge two code builds.
export function gameAssemblies(managedDir: string) {
  const patch = isBaseline(managedDir) ? gameHotfix(dirname(dirname(managedDir))) : undefined;
  const codeRoot = patch?.codeRoot ?? managedDir;
  const aotRoots = [join(managedDir, "aot_meta")];
  if (patch?.codeRoot && patch.aotRoot) aotRoots.unshift(patch.aotRoot);
  return {
    codeRoot,
    codeAssetBuildId: patch?.codeAssetBuildId ?? 0,
    codeIncomplete: patch?.codeIncomplete ?? false,
    aotRoots,
    pluginRoot: aotRoots.find(dir => existsSync(join(dir, "Project.Plugins.dll.bytes"))) ?? aotRoots[0],
  };
}
