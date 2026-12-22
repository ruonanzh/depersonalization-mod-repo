import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRuntime } from "./dotnet.ts";

let cache: { stamp: string; rows: ReadonlyMap<string, string> } | undefined;

// Validation is synchronous. Only an unfamiliar hotfix needs a metadata scan.
export function runtimeHierarchy(dir?: string, root = fileURLToPath(new URL("../../", import.meta.url))): ReadonlyMap<string, string> | undefined {
  if (!dir) return;
  const probe = join(root, "tools", "dp-metadata");
  const stamp = [dir, probe, ...["Project.Scripts.Runtime", "Project.Data.Runtime", "aot_meta/Project.Plugins"].map(name => {
    try {
      const s = statSync(join(dir, name + ".dll.bytes"), { bigint: true });
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
    } catch { return ""; }
  })].join("|");
  if (cache?.stamp === stamp) return cache.rows;
  if (!existsSync(join(dir, "Project.Scripts.Runtime.dll.bytes"))) return;
  const dotnet = resolveRuntime(root)?.path;
  if (!dotnet) return;
  const run = (...args: string[]) => {
    const result = spawnSync(dotnet, args, { cwd: probe, windowsHide: true, encoding: "utf8", maxBuffer: 32 << 20, timeout: 30000 });
    return result.status === 0 ? result.stdout : undefined;
  };
  try {
    const data = run("exec", "--runtimeconfig", join(root, "tools/api-probe/api-probe.runtimeconfig.json"),
      join(probe, "dp-metadata.dll"), dir);
    if (!data) return;
    const rows = new Map(Object.entries<string>(JSON.parse(data)));
    cache = { stamp, rows };
    return rows;
  } catch { return; }
}
