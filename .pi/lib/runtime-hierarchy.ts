import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDotnet } from "./dotnet";
import { probeUpToDate } from "./probe";

let cache: { stamp: string; rows: ReadonlyMap<string, string> } | undefined;

// Validation is synchronous. Only an unfamiliar hotfix needs a metadata scan.
export function runtimeHierarchy(dir?: string, root = fileURLToPath(new URL("../../", import.meta.url))): ReadonlyMap<string, string> | undefined {
  if (!dir) return;
  const probe = join(root, "tools", "api-probe");
  const stamp = [dir, probe, ...["Project.Scripts.Runtime", "Project.Data.Runtime", "aot_meta/Project.Plugins"].map(name => {
    try {
      const s = statSync(join(dir, name + ".dll.bytes"), { bigint: true });
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
    } catch { return ""; }
  })].join("|");
  if (cache?.stamp === stamp) return cache.rows;
  if (!existsSync(join(dir, "Project.Scripts.Runtime.dll.bytes"))) return;
  const dotnet = resolveDotnet(root);
  const run = (...args: string[]) => {
    const result = spawnSync(dotnet, args, { cwd: probe, windowsHide: true, encoding: "utf8", maxBuffer: 32 << 20, timeout: 30000 });
    return result.status === 0 ? result.stdout : undefined;
  };
  try {
    const major = Number.parseInt(run("--version") ?? "", 10);
    if (!(major >= 8)) return;
    const framework = "net" + major + ".0";
    const dll = join(probe, "bin", "Release", framework, "api-probe.dll");
    if (!probeUpToDate(probe, dll) && run("build", probe, "-c", "Release", "-v", "q", "-nologo",
      "-p:ApiProbeTargetFramework=" + framework, "-p:RestoreSources=" + join(probe, "lib")) === undefined) return;
    const data = run(dll, "--runtime-hierarchy", dir);
    if (!data) return;
    const rows = new Map(Object.entries<string>(JSON.parse(data)));
    cache = { stamp, rows };
    return rows;
  } catch { return; }
}
