import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { runAsync, serialize } from "./proc.ts";

/** 探针 DLL 已存在、且比它的源码/依赖都新 → 无需重建。 */
export function probeUpToDate(probeDir: string, probeDll: string): boolean {
  if (!existsSync(probeDll)) return false;
  const dllTime = statSync(probeDll).mtimeMs;
  const watched: string[] = [];
  try {
    for (const e of readdirSync(probeDir)) {
      if (e.endsWith(".cs") || e.endsWith(".csproj")) watched.push(join(probeDir, e));
    }
  } catch {
    return false;
  }
  const libDir = join(probeDir, "lib");
  if (existsSync(libDir)) {
    try {
      for (const e of readdirSync(libDir)) watched.push(join(libDir, e));
    } catch {
      // ignore: 读不到 lib/ 目录就不看它，仍按其余源文件判断
    }
  }
  return watched.every((p) => {
    try {
      return statSync(p).mtimeMs <= dllTime;
    } catch {
      return false;
    }
  });
}

export async function ensureProbe(dotnet: string, probeDir: string, sdkMajor: number, signal?: AbortSignal, verifyBuild = false) {
  const framework = "net" + sdkMajor + ".0";
  const probeDll = join(probeDir, "bin", "Release", framework, "api-probe.dll");
  await serialize(probeDir, async () => {
    if (!verifyBuild && probeUpToDate(probeDir, probeDll)) return;
    await runAsync(dotnet, [
      "build", probeDir, "-c", "Release", "-v", "q", "-nologo",
      "-p:ApiProbeTargetFramework=" + framework, "-p:RestoreSources=" + join(probeDir, "lib"),
    ], { cwd: probeDir, signal });
  });
  return probeDll;
}
