/**
 * .NET SDK 探测（**共享**：check_runtime 与 install_runtime 都用这一份，避免两边各写一套后漂移）。
 *
 * 判据：SDK >= 8，且能编译探针并读取探针自己的程序集。
 * 候选覆盖「PATH → 用户级 ~/.dotnet → 系统级」——用户级是 install_runtime 推荐的装法，
 * 默认**不在 PATH 上**；只看 PATH 会导致「按指引装完仍被判缺 SDK」，所以必须都探。
 *
 * 多个候选都在时选**主版本最高**的：用户级的新 SDK 不该被 PATH 上的旧版本顶掉。
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readState } from "./game-paths.ts";
import { dirname, isAbsolute, join } from "node:path";
import os from "node:os";
import { ensureProbe } from "./probe.ts";
import { runAsync } from "./proc.ts";

/** 所有可能要探的 dotnet 位置（顺序仅用于展示，最终按版本选优） */
export function dotnetCandidates(): string[] {
  const bin = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const out = ["dotnet"]; // PATH
  out.push(join(os.homedir(), ".dotnet", bin));
  if (process.platform === "win32") {
    out.push("C:\\Program Files\\dotnet\\dotnet.exe");
    if (process.env.LOCALAPPDATA)
      out.push(join(process.env.LOCALAPPDATA, "Microsoft", "dotnet", "dotnet.exe"));
  } else if (process.platform === "darwin") {
    out.push("/usr/local/share/dotnet/dotnet");
  }
  return [...new Set(out)];
}

/**
 * PATH 里的**裸文件名** → 绝对路径 ✓（自己扫 PATH，**不启子进程** ✓ —— 免得冻住 agent-host 的 event loop ✗）
 * · Windows 看 `PATHEXT`（.EXE / .CMD / … ✓）；POSIX 直接找同名文件 ✓
 * · 找不到返回 null
 */
export function resolveOnPath(name: string): string | null {
  const dirs = (process.env.PATH ?? "").split(process.platform === "win32" ? ";" : ":");
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    if (!isAbsolute(dir)) continue;
    for (const ext of exts) {
      const p = join(dir, name + ext);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

function sdkVersion(stdout: string): string | null {
  return stdout.trim().match(/^\d+\.\d+\.\d+\S*$/m)?.[0] ?? null;
}

function runVersion(p: string, cwd: string): string | null {
  try {
    return sdkVersion(execFileSync(p, ["--version"], { cwd, encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return null;
  }
}

const parts = (v: string): number[] => v.split(".").map((n) => parseInt(n, 10) || 0);

/** 版本号比较（a - b 的符号）；用于从多个 dotnet 里选最高的那个 */
function cmpVersion(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function installedPaths(): string[] {
  const paths = new Map<string, string>();
  for (const raw of dotnetCandidates()) {
    // ⭐ 裸名（PATH 候选）先解析成**完整路径** ✓ —— 否则落库成 "dotnet" ✗，
    //    之后在**不带 PATH** 的进程里 execFile("dotnet") 会跑不起来 ✗（U42 B1 那条 ✓）
    const c = raw === "dotnet" ? resolveOnPath(raw) : raw;
    if (!c || !existsSync(c)) continue;
    const key = process.platform === "win32" ? c.toLowerCase() : c;
    if (!paths.has(key)) paths.set(key, c);
  }
  return [...paths.values()];
}

function rankSDKs(entries: { path: string; version: string | null }[]) {
  return entries.flatMap(({ path, version }) => version ? [{ path, version, major: parts(version)[0] }] : [])
    .sort((a, b) => cmpVersion(b.version, a.version));
}

// Always ask MSBuild to check the build, even if a previous SDK left a DLL.
// Query our own assembly to exercise the runtime and metadata dependencies without a game.
export async function checkDotnet(cwd: string, signal?: AbortSignal) {
  const probeDir = join(cwd, "tools", "api-probe");
  const candidates = rankSDKs(await Promise.all(installedPaths().map(async path => {
    signal?.throwIfAborted();
    try {
      const result = await runAsync(path, ["--version"], { cwd, signal, timeoutMs: 5000 });
      return { path, version: sdkVersion(result.stdout) };
    } catch {
      signal?.throwIfAborted();
      return { path, version: null };
    }
  })));
  let failure: { version: string; stage: string; diagnostic: string } | undefined;
  for (const sdk of candidates) {
    if (sdk.major < 8) break;
    let stage = "build";
    try {
      const dll = await ensureProbe(sdk.path, probeDir, sdk.major, signal, true);
      stage = "run";
      const result = await runAsync(sdk.path, [dll, "--managed", dirname(dll), "--dll", "api-probe",
        "--action", "search", "--target", "ApiProbe", "--limit", "1"], { cwd, signal, timeoutMs: 15000 });
      if (!/TYPE\s+ApiProbe\b/.test(result.stdout)) throw new Error("ApiProbe type missing");
      return { ok: true, ...sdk } as const;
    } catch (error) {
      signal?.throwIfAborted();
      const e = error as Error & { stdout?: string; stderr?: string };
      failure ??= { version: sdk.version, stage, diagnostic: (e.stderr || e.stdout || e.message).slice(0, 1500) };
    }
  }
  if (failure) {
    const { version, stage, diagnostic } = failure;
    return { ok: false, version, diagnostic,
      message: `FAIL: .NET SDK ${version} could not ${stage} api-probe. No installation has been performed.\nNEXT: check the SDK and tools/api-probe files, then retry check_runtime.` } as const;
  }
  return { ok: false, version: candidates[0]?.version } as const;
}

// The workspace file can contain arbitrary text. Only use a recorded path
// that is still a candidate on this machine and still provides SDK 8+.
export function resolveDotnet(cwd = process.cwd()): string {
  const recorded = readState(cwd).runtime?.dotnet;
  if (typeof recorded === "string" && isAbsolute(recorded) && existsSync(recorded)
      && (dotnetCandidates().includes(recorded) || resolveOnPath("dotnet") === recorded)
      && parts(runVersion(recorded, cwd) ?? "")[0] >= 8) return recorded;
  return rankSDKs(installedPaths().map(path => ({ path, version: runVersion(path, cwd) })))[0]?.path ?? "dotnet";
}
