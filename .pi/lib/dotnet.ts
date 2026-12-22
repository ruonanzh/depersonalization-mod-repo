import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { homedir } from "node:os";
import { invalidProbeFile, probeDll } from "../../vendor/csharp-game-inspector/lib/probe.ts";
import { runAsync } from "./proc.ts";

const missing = "FAIL: No compatible .NET runtime was found.\nNEXT: Check the Pi Desktop toolchain and run check_runtime again.";

// Ignore workspace-recorded executable paths. Pi Desktop supplies a fresh host on each launch.
export function resolveRuntime(cwd: string) {
  const exe = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const dirs = [...(process.env.PATH ?? "").split(delimiter), join(homedir(), ".dotnet")];
  if (process.platform === "win32") {
    dirs.push("C:\\Program Files\\dotnet");
    if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, "Microsoft", "dotnet"));
  } else if (process.platform === "darwin") dirs.push("/usr/local/share/dotnet");
  const paths = [process.env.PI_DESKTOP_DOTNET, ...dirs.filter(d => isAbsolute(d)).map(d => join(d, exe))];
  for (const path of new Set(paths)) {
    if (!path || !isAbsolute(path) || !existsSync(path)) continue;
    try {
      const report = execFileSync(path, ["--list-runtimes"], {
        cwd, windowsHide: true, encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"],
      });
      const versions = [...report.matchAll(/^Microsoft\.NETCore\.App (\d+\.\d+\.\d+) /gm)]
        .map(m => m[1]).filter(v => parseInt(v, 10) >= 10)
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
      const version = versions.findLast(v => v.split(".")[0] === versions[0]?.split(".")[0]);
      if (version) return { path, version };
    } catch { /* Try another installed host. */ }
  }
}

export function resolveDotnet(cwd = process.cwd()): string {
  const runtime = resolveRuntime(cwd);
  if (!runtime) throw new Error(missing);
  return runtime.path;
}

export async function checkDotnet(cwd: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const runtime = resolveRuntime(cwd);
  if (!runtime) return { ok: false, message: missing };
  if (invalidProbeFile(cwd)) return {
    ok: false, message: "FAIL: The bundled inspection probe is missing or invalid.\nNEXT: Restore the workspace files from the pinned release and run check_runtime again.",
  };
  const dll = probeDll(cwd);
  try {
    const result = await runAsync(runtime.path, [dll, "--managed", dirname(dll), "--dll", "api-probe",
      "--action", "search", "--target", "ApiProbe", "--limit", "1"], { cwd, signal, timeoutMs: 15000 });
    if (!/TYPE\s+ApiProbe\b/.test(result.stdout)) throw new Error("ApiProbe type missing");
    return { ok: true, message: `PASS: .NET runtime ${runtime.version} ran the bundled inspection probe.` };
  } catch (error) {
    signal?.throwIfAborted();
    return { ok: false, diagnostic: String(error).slice(0, 1500),
      message: "FAIL: The bundled inspection probe could not start.\nNEXT: Check the runtime and probe files, then run check_runtime again." };
  }
}
