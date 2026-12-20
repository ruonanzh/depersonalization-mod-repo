import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { readVdf, type Vdf } from "./steam-vdf.ts";

export const GAME_SENTINEL = "Assembly-CSharp.dll";
const WINDOWS_DATA = "Depersonalization-Release_Data";
const WINDOWS_EXE = "Depersonalization-Release.exe";

export interface ModRepoConfig {
  game?: { name?: string; steamAppId?: string | number; installDirHint?: Record<string, string> };
  modInstall?: { relativeTo: string; path: string | Record<string, string> } | null;
  workshop?: { supported?: boolean };
}

export interface RuntimeState {
  runtime?: { dotnet?: string | null; dotnetVersion?: string | null };
  gameDir?: string | null;
  managedDir?: string | null;
  workshopDir?: string | null;
  modInstallDir?: string | null;
  [key: string]: unknown;
}

export interface GamePaths {
  gameDir: string;
  managedDir: string;
  codeSource: "hotfix" | "mono" | "unavailable";
  streamingAssets: string;
  modInstallDir: string;
}

export type PathVerdict = { ok: true; path: string } | { ok: false; path: string | null; reason: string };
type GameVerdict = (PathVerdict & { ok: false }) | ({ ok: true; path: string } & GamePaths);

export const platformKey = (): string =>
  process.platform === "win32" ? "windows" : process.platform === "darwin" ? "mac" : process.platform;

export const statePath = (cwd: string): string => join(cwd, ".gamer-agent.local.json");
export const appIdFor = (cfg: ModRepoConfig): string => String(cfg.game?.steamAppId ?? "");
export const workshopSupported = (cfg: ModRepoConfig): boolean => cfg.workshop?.supported === true;

function hasInstallPath(path: unknown): boolean {
  if (typeof path === "string") return path.trim().length > 0;
  if (!path || typeof path !== "object" || Array.isArray(path)) return false;

  const platform = platformKey();
  if ((platform === "windows" || platform === "mac") && !Object.hasOwn(path, platform)) return false;
  const declaredPaths = Object.values(path);
  return declaredPaths.length > 0 && declaredPaths.every((value) => typeof value === "string" && value.trim().length > 0);
}

export function readModRepoConfig(cwd: string): ModRepoConfig {
  let cfg: ModRepoConfig;
  try {
    cfg = JSON.parse(readFileSync(join(cwd, "mod-repo.json"), "utf8"));
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) throw new Error();
  } catch {
    throw new Error("INVALID_WORKSPACE_CONFIG: Cannot read mod-repo.json. Reopen or update the game workspace.");
  }
  if (cfg.modInstall?.relativeTo !== "gameDir" || !hasInstallPath(cfg.modInstall.path)) {
    throw new Error("INVALID_WORKSPACE_CONFIG: modInstall requires relativeTo 'gameDir' and a non-empty path for this platform. Update the game workspace.");
  }
  return cfg;
}

export const expandHome = (value: string): string => {
  const path = value.trim();
  return path === "~" || /^~[\\/]/.test(path) ? join(homedir(), path.slice(2)) : path;
};

export function resolveUserPath(cwd: string, value: string): string {
  if (!value.trim()) throw new Error("INVALID_PATH: Pass a non-empty path.");
  return resolve(cwd, expandHome(value));
}

export function readState(cwd: string): RuntimeState {
  try {
    const state = JSON.parse(readFileSync(statePath(cwd), "utf8")) as RuntimeState;
    for (const key of ["gameDir", "workshopDir", "managedDir", "modInstallDir"] as const) {
      const value = state[key];
      if (typeof value === "string" && value.trim()) state[key] = resolveUserPath(cwd, value);
    }
    return state && typeof state === "object" && !Array.isArray(state) ? state : {};
  } catch {
    return {};
  }
}

export function writeState(cwd: string, state: RuntimeState): void {
  const file = statePath(cwd);
  const tmp = file + ".tmp-" + process.pid;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n");
  renameSync(tmp, file);
}

export const isDirectory = (file: string): boolean => statSync(file, { throwIfNoEntry: false })?.isDirectory() === true;
export const isFile = (file: string): boolean => statSync(file, { throwIfNoEntry: false })?.isFile() === true;

export function checkGameDir(dir: string | null | undefined, cfg: ModRepoConfig, platform = platformKey()): GameVerdict {
  if (!dir?.trim()) return { ok: false, path: null, reason: "no game directory is recorded" };
  const path = resolve(expandHome(dir));
  if (platform === "windows") {
    const result = checkData(path, join(path, WINDOWS_DATA), cfg, platform);
    if (!result.ok) return result;
    const exe = join(path, WINDOWS_EXE);
    return isFile(exe) ? result : { ok: false, path, reason: "missing " + exe };
  }
  if (platform === "mac" && isDirectory(path)) {
    const bundles = path.endsWith(".app")
      ? [path]
      : readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.endsWith(".app")).map((entry) => join(path, entry.name));
    for (const bundle of bundles) {
      const contents = join(bundle, "Contents");
      if (!isFile(join(contents, "Info.plist"))) continue;
      if (!manifestForGame(bundle, appIdFor(cfg)) && !/^Depersonalization(?:-Release)?\.app$/i.test(basename(bundle))) continue;
      const result = checkData(bundle, join(contents, "Resources", "Data"), cfg, platform);
      if (result.ok) return result;
    }
    return { ok: false, path, reason: "could not find the game's app bundle with Contents/Resources/Data/StreamingAssets/Game under " + path };
  }
  const reason = platform === "mac" ? "missing directory " + path : "unsupported platform: " + platform;
  return { ok: false, path, reason };
}

function checkData(gameDir: string, dataDir: string, cfg: ModRepoConfig, platform: string): GameVerdict {
  const streamingAssets = join(dataDir, "StreamingAssets");
  const baseline = join(streamingAssets, "HotfixBaseline", "pc");
  const mono = join(dataDir, "Managed");
  const hotfix = isDirectory(baseline) && readdirSync(baseline).some(name => /\.dll\.bytes$/i.test(name));
  const managedDir = hotfix ? baseline : mono;
  const codeSource = hotfix ? "hotfix" : isFile(join(mono, GAME_SENTINEL)) ? "mono" : "unavailable";
  const tables = join(streamingAssets, "Game");
  if (!isDirectory(tables)) return { ok: false, path: gameDir, reason: "missing " + tables };
  const target = cfg.modInstall;
  const relative = typeof target?.path === "string" ? target.path : target?.path?.[platform];
  const modInstallDir = join(streamingAssets, "ExtraUGCProject");
  if (target?.relativeTo !== "gameDir" || typeof relative !== "string" || isAbsolute(relative) || resolve(gameDir, relative) !== modInstallDir) {
    throw new Error("INVALID_WORKSPACE_CONFIG: modInstall must resolve to StreamingAssets/ExtraUGCProject. Update the game workspace.");
  }
  return { ok: true, path: gameDir, gameDir, managedDir, codeSource, streamingAssets, modInstallDir };
}

function installRootFor(gameDir: string): string {
  const parent = dirname(gameDir);
  return gameDir.endsWith(".app") && basename(parent).toLowerCase() !== "common" ? parent : gameDir;
}

export function steamappsFor(gameDir: string): string | null {
  const common = dirname(installRootFor(gameDir));
  const steamapps = dirname(common);
  return basename(common).toLowerCase() === "common" && basename(steamapps).toLowerCase() === "steamapps" ? steamapps : null;
}

export function manifestForGame(gameDir: string, appId: string) {
  const steamapps = steamappsFor(gameDir);
  const manifest = steamapps ? steamManifest(steamapps, appId) : null;
  return manifest?.installDir === basename(installRootFor(gameDir)) ? manifest : null;
}

export function steamManifest(steamapps: string, appId: string): { installDir: string; buildId: string | null } | null {
  if (!/^\d+$/.test(appId)) return null;
  const state = readVdf(join(steamapps, "appmanifest_" + appId + ".acf"))?.AppState as Vdf | undefined;
  const installDir = state?.installdir;
  if (state?.appid !== appId || typeof installDir !== "string" || !installDir || /[\\/:]/.test(installDir) || installDir === "." || installDir === "..") return null;
  return { installDir, buildId: typeof state.buildid === "string" && /^\d+$/.test(state.buildid) ? state.buildid : null };
}

function steamRoots(platform: string): string[] {
  if (platform === "mac") return [join(homedir(), "Library", "Application Support", "Steam")];
  if (platform !== "windows") return [];
  const roots: string[] = [];
  for (const [key, value] of [
    ["HKCU\\Software\\Valve\\Steam", "SteamPath"],
    ["HKLM\\Software\\WOW6432Node\\Valve\\Steam", "InstallPath"],
    ["HKLM\\Software\\Valve\\Steam", "InstallPath"],
  ]) {
    try {
      const out = execFileSync("reg", ["query", key, "/v", value], {
        encoding: "utf8", windowsHide: true, timeout: 1500, stdio: ["ignore", "pipe", "ignore"],
      });
      const path = out.match(/REG_SZ\s+(.+)/)?.[1]?.trim();
      if (path) roots.push(path);
    } catch {
      // A Steam install can be registered only for the logged-in user.
    }
  }
  return [...new Set([...roots, "C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"])];
}

function steamLibraryRoots(platform: string): string[] {
  const roots = steamRoots(platform);
  const all = new Set(roots);
  for (const root of roots) {
    const folders = readVdf(join(root, "steamapps", "libraryfolders.vdf"))?.libraryfolders;
    if (!folders || typeof folders !== "object") continue;
    for (const [key, entry] of Object.entries(folders)) {
      if (!/^\d+$/.test(key)) continue;
      const path = typeof entry === "string" ? entry : entry.path;
      if (typeof path === "string" && path) all.add(path);
    }
  }
  return [...all];
}

export function discoverGameDir(cfg: ModRepoConfig, state: RuntimeState, platform = platformKey()): GameVerdict {
  const hint = cfg.game?.installDirHint?.[platform];
  const tried = new Set<string>();
  const verdicts: GameVerdict[] = [];
  const check = (candidate: string) => {
    const path = resolve(expandHome(candidate));
    if (tried.has(path)) return null;
    tried.add(path);
    const result = checkGameDir(path, cfg, platform);
    if (!result.ok) verdicts.push(result);
    return result;
  };
  for (const candidate of [state.gameDir, hint]) {
    if (candidate) {
      const result = check(candidate);
      if (result?.ok) return result;
    }
  }
  for (const root of steamLibraryRoots(platform)) {
    const steamapps = join(root, "steamapps");
    const manifest = steamManifest(steamapps, appIdFor(cfg));
    if (!manifest) continue;
    const result = check(join(steamapps, "common", manifest.installDir));
    if (result?.ok) return result;
  }
  const missing = verdicts[0];
  return missing ?? { ok: false, path: null, reason: "no Steam app manifest or game directory was found on this platform" };
}

export function workshopPath(gameDir: string, appId: string): string | null {
  const steamapps = steamappsFor(gameDir);
  return steamapps && appId ? join(steamapps, "workshop", "content", appId) : null;
}

export function isWorkshopPath(path: string, appId: string): boolean {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return Boolean(appId) && normalized.endsWith("/steamapps/workshop/content/" + appId);
}

export function checkWorkshopDir(path: string, appId: string): PathVerdict {
  if (!isWorkshopPath(path, appId)) {
    return { ok: false, path, reason: "expected a Steam Workshop content path ending in steamapps/workshop/content/" + appId };
  }
  return isDirectory(path) ? { ok: true, path } : { ok: false, path, reason: "directory is absent" };
}

export function ensureGameDir(cwd: string, cfg: ModRepoConfig, explicit?: string, platform = platformKey()) {
  const state = readState(cwd);
  const input = explicit === undefined ? null : checkGameDir(explicit, cfg, platform);
  const found = input?.ok ? input : discoverGameDir(cfg, state, platform);
  if (!found.ok) return { ok: false as const, reason: input && !input.ok ? input.reason + "; " + found.reason : found.reason };
  return { ...found, ...recordVerifiedGame(cwd, found, cfg), rejectedPath: input && !input.ok ? input.reason : null };
}

export function recordVerifiedGame(cwd: string, found: GamePaths, cfg = readModRepoConfig(cwd)) {
  const state = readState(cwd);
  const candidate = workshopSupported(cfg) ? workshopPath(found.gameDir, appIdFor(cfg)) : null;
  const sameInstallation = state.gameDir === found.gameDir || state.gameDir === installRootFor(found.gameDir);
  const remembered = workshopSupported(cfg) && sameInstallation && state.workshopDir
    ? checkWorkshopDir(state.workshopDir, appIdFor(cfg))
    : null;
  const workshopDir = candidate && isDirectory(candidate) ? candidate : remembered?.ok ? remembered.path : null;
  const wroteState = state.gameDir !== found.gameDir || state.managedDir !== found.managedDir
    || (state.workshopDir ?? null) !== workshopDir || state.modInstallDir !== found.modInstallDir;
  if (wroteState) {
    const next = { ...state, gameDir: found.gameDir, managedDir: found.managedDir, modInstallDir: found.modInstallDir };
    if (workshopDir) next.workshopDir = workshopDir;
    else delete next.workshopDir;
    writeState(cwd, next);
  }
  return { workshopDir, wroteState };
}
