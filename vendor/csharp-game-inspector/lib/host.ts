import type { DecompileConfig, Probe } from "./decompile.ts";

export interface ApiSource {
  /** 输出里用的短标签，来自清单（游戏固定是 "game"） */
  label: string;
  /** 程序集短名，用于报错与说明 */
  assembly: string;
  dllPath: string;
  /** api-probe 的 --managed：就是 dll 所在目录 */
  root: string;
  /** 包来源的版本号；游戏程序集为 null */
  version: string | null;
}

export interface ResolvedSources {
  sources: ApiSource[];
  /** 解析过程中的说明，直接拼进工具输出 */
  notes: string[];
}

/** A game selects concrete files before inspection. Include missing files in requested. */
export interface ApiSelection extends ResolvedSources {
  requested: number;
  resolverRoot?: string;
  /** Additional dependency directories for relationship analysis. These never expand the scan. */
  resolverDirectories?: string[];
  next?: string[];
}

export type RunAsync = (
  file: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs: number },
) => Promise<{ stdout: string; stderr: string }>;

export interface ApiHost {
  runAsync: RunAsync;
  probeDll(cwd: string): string;
  invalidProbeFile(cwd: string): string | undefined;
  dotnetPath(cwd: string): string;
  /** The game chooses the default scan and whether definitions follow the caller scope. */
  selectSources(cwd: string, query: { dll?: string; targetDll?: string }, role: "scan" | "definition"): ApiSelection;
  groupLabels: string[];
  missingTargetHint: string;
}

export interface DumpHost {
  invalidProbeFile(cwd: string): string | undefined;
  loadConfig(cwd: string): DecompileConfig;
  runAsync: RunAsync;
  expandHome(path: string): string;
  gameName(cwd: string): string | undefined;
  requireManagedDir(cwd: string): { gameDir: string; managedDir: string };
  ensureProbe(cwd: string, report: (message: string) => void): Promise<Probe>;
  serialize<T>(key: string, task: () => Promise<T>): Promise<T>;
  sdk(cwd: string): { found: boolean; ready: boolean; version: string | null; required: number };
}

export interface Progress {
  content: { type: "text"; text: string }[];
  details: Record<string, unknown>;
}
