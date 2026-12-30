import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// Disk state for the next normal launch, not a claim about a running game or RTE.
export interface GameHotfix {
  root: string;
  appVersion: string;
  branch: string;
  configBuildId: number;
  codeAssetBuildId: number;
  configRoot?: string;
  codeRoot?: string;
  aotRoot?: string;
  codeIncomplete?: boolean;
  platformManifestSha256?: string;
}

type State = Record<string, unknown>;
type Installation = { hotfix?: GameHotfix; uncertain?: boolean };

// Refresh on replacement even when the Steam build and file length did not change.
const metadata = new Map<string, { stamp: string; value: State }>();
function read(path: string, parse: (raw: string) => State = JSON.parse): State | undefined {
  const info = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!info) return;
  if (!info.isFile()) return {};
  const stamp = [info.ino, info.size, info.mtimeNs, info.ctimeNs].join("/");
  const cached = metadata.get(path);
  if (cached?.stamp === stamp) return cached.value;
  const raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  const parsed = parse(raw);
  const value = parsed && typeof parsed === "object" ? parsed : {};
  metadata.set(path, { stamp, value });
  return value;
}

function directory(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

function version(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function gameProfile() {
  const home = (process.platform === "win32" ? process.env.USERPROFILE : process.env.HOME) || homedir();
  return join(home, process.platform === "darwin" ? "Library/Application Support" : "AppData/LocalLow",
    "MeowNature", "Depersonalization-Release");
}

// ModILPatchCoordinator.SourceKey locates the optional official manifest. Its
// buildId can differ from the active configuration ID. Do not scan old builds,
// hash game DLLs, or treat the optional patcher engine as a game dependency.
function officialCodeNames(patch: GameHotfix) {
  const hash = patch.platformManifestSha256?.toLowerCase();
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return;
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  const key = digest(["pc", patch.appVersion, patch.branch, patch.codeAssetBuildId, hash].join("\n"));
  const file = join(patch.root, "ModPatcher", "official", key.slice(0, 24), "platform-manifest.json");
  try {
    const data = read(file, raw => digest(raw) === hash ? JSON.parse(raw) : {});
    if (data?.platform !== "pc" || data.codeAssetBuildId !== patch.codeAssetBuildId || !Array.isArray(data.codeFiles)) return;
    const names = data.codeFiles.flatMap(row => typeof row?.path === "string" &&
      /^[^\\/:]+\.dll\.bytes$/i.test(row.path) && !/^(Mono\.Cecil|Project\.ModPatcher\.Runtime)\.dll\.bytes$/i.test(row.path)
      ? [row.path as string] : []);
    if (names.length) return names;
  } catch {
    // The optional manifest may be absent or unreadable on a clean install.
  }
}

function completeCode(assets: string, patch: GameHotfix, code: string) {
  const base = join(assets, "HotfixBaseline", "pc");
  if (!directory(code) || !directory(base)) return false;
  const names = officialCodeNames(patch) ?? readdirSync(base).filter(n => /\.dll\.bytes$/i.test(n));
  const required = new Set(["Project.Scripts.Runtime.dll.bytes", "Project.Data.Runtime.dll.bytes", ...names]);
  for (const name of required) {
    const stat = lstatSync(join(code, name), { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) return false;
  }
  return true;
}

function configDirectory(patch: GameHotfix, state: State) {
  const path = join(patch.root, "Assets");
  try {
    if (!directory(path)) return;
    const legacy = read(join(patch.root, "ConfigUpdate", "config_state.json"));
    if (legacy && (legacy.appVersion !== patch.appVersion || legacy.branch !== patch.branch ||
        legacy.buildId !== patch.configBuildId || (legacy.manifestSha256 && state.configManifestSha256 &&
        legacy.manifestSha256 !== state.configManifestSha256))) return;
    return path;
  } catch {
    // A partial config update must not affect code selection.
    return;
  }
}

export function installedHotfix(assets: string, includeCode = true): Installation {
  const root = gameProfile();
  const update = join(root, "HotfixUpdate");
  const app = join(dirname(assets), "app.info");
  try {
    // Do not apply the player's patches to arbitrary configs, old Mono installs or other games.
    const identity = read(app, raw => ({ app: raw.trim().replace("\r\n", "\n") }));
    if (identity?.app !== "MeowNature\nDepersonalization-Release") return {};
    const state = read(join(update, "hotfix_state.json"));
    if (!state) return {};
    const { appVersion, platform, branch, buildId, codeAssetBuildId, platformManifestSha256 } = state;
    const builtin = read(join(assets, "aa", "aa_builtin_manifest.json"));
    if (state.launcherContract !== 2 || platform !== "pc" || platform !== builtin?.platform ||
        typeof appVersion !== "string" || !appVersion || appVersion !== builtin.appVersion ||
        typeof branch !== "string" || !branch.trim() || !version(buildId) || !version(codeAssetBuildId))
      return { uncertain: true };
    const hotfix: GameHotfix = { root, appVersion, branch, configBuildId: buildId, codeAssetBuildId };
    if (typeof platformManifestSha256 === "string") hotfix.platformManifestSha256 = platformManifestSha256;
    let uncertain = false;
    if (buildId > 0) {
      hotfix.configRoot = configDirectory(hotfix, state);
      uncertain = !hotfix.configRoot;
    }
    if (includeCode && codeAssetBuildId > 0) {
      const code = join(update, "code", platform);
      const aot = join(update, "aot_meta", platform);
      try {
        if (completeCode(assets, hotfix, code)) hotfix.codeRoot = code;
        if (directory(aot)) hotfix.aotRoot = aot;
      } catch {
        // A denied code read must not invalidate the independent config version.
        hotfix.codeRoot = undefined;
      }
      if (!hotfix.codeRoot) hotfix.codeIncomplete = uncertain = true;
    }
    return { hotfix, uncertain };
  } catch {
    return { uncertain: true };
  }
}

export function gameHotfix(assets: string) {
  return installedHotfix(assets).hotfix;
}
