import { dirname, join } from "node:path";
import { createApiInspector } from "../../vendor/csharp-game-inspector/extensions/inspect-game-api.ts";
import { createCodeInspector } from "../../vendor/csharp-game-inspector/extensions/inspect-game-code.ts";
import { probeDll, invalidProbeFile } from "../../vendor/csharp-game-inspector/lib/probe.ts";
import type { ApiHost, DumpHost, Progress, RunAsync } from "../../vendor/csharp-game-inspector/lib/host.ts";
import { INSPECT_BYTES } from "../../vendor/csharp-game-inspector/lib/inspection-results.ts";
import { appIdFor, expandHome, manifestForGame, readModRepoConfig, type GamePaths } from "./game-paths";
import { gameNotReady, recordedGame } from "./native-runtime";
import { resolveDotnet, resolveRuntime } from "./dotnet";
import { runAsync, serialize } from "./proc";
import { managedAliases, selectAssemblies } from "./inspector-sources.ts";
import { gameAssemblies } from "./game-assemblies.ts";

type ApiParams = Parameters<ReturnType<typeof createApiInspector>>[0];
type CodeParams = Parameters<ReturnType<typeof createCodeInspector>>[0];

// A cancelled waiter must not wait for a long-running dump, release its lock,
// or start another build once the current owner finishes.
export function queueInspection<T>(key: string, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return serialize(key, task);
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    serialize(key, () => {
      signal.removeEventListener("abort", cancel);
      signal.throwIfAborted();
      return task();
    }).then(resolve, reject);
  });
}

function host(game: GamePaths, view: ReturnType<typeof gameAssemblies>, signal?: AbortSignal): ApiHost & DumpHost {
  const hotfix = game.codeSource === "hotfix";
  const root = hotfix ? managedAliases(view.codeRoot, view.aotRoots, view.codeAssetBuildId) : game.managedDir;
  const execute: RunAsync = (file, args, options) => {
    signal?.throwIfAborted();
    // The body/dump probe already resolves siblings of each absolute DLL.
    // It accepts one extra search directory via --managed, not --resolver-dirs.
    const action = args[args.indexOf("--action") + 1];
    const managed = args.indexOf("--managed");
    if (hotfix && managed >= 0 && ["decompile", "il", "members", "dump"].includes(action)) {
      args = [...args];
      args[managed + 1] = join(root, "aot_meta");
    }
    return runAsync(file, args, { ...options, signal });
  };
  return {
    runAsync: execute, probeDll, invalidProbeFile,
    dotnetPath: cwd => resolveRuntime(cwd)?.path ?? "",
    groupLabels: [],
    missingTargetHint: "NEXT: Verify the DLL name and the installed game build.",
    selectSources: (_, query, role) => selectAssemblies({ root, managedDir: view.codeRoot, hotfix }, query, role),
    expandHome, gameName: () => "Depersonalization",
    requireManagedDir: () => ({ gameDir: game.gameDir, managedDir: root }),
    loadConfig: () => ({
      version: 1, runtime: "mono",
      dump: { assemblies: hotfix ? ["Project.Scripts.Runtime", "Project.Data.Runtime", "Assembly-CSharp"] : ["Assembly-CSharp"] },
    }),
    serialize: (key, task) => queueInspection(key, task, signal),
    sdk: cwd => {
      const version = resolveRuntime(cwd)?.version ?? null;
      return { found: !!version, ready: !!version, version, required: 10 };
    },
    async ensureProbe(cwd) {
      if (invalidProbeFile(cwd)) throw new Error("FAIL: The bundled inspection probe is missing or invalid.");
      const dll = probeDll(cwd);
      return { dll, projectDir: dirname(dll), dotnetPath: resolveDotnet(cwd) };
    },
  };
}

function failure(action: string, reason: string, message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    details: { ok: false, reason },
    structuredContent: { status: "FAIL" as const, action, reason, message },
  };
}

async function inspect<T extends { content: { text: string }[] }>(
  cwd: string, action: string, signal: AbortSignal | undefined,
  run: (adapter: ApiHost & DumpHost) => Promise<T>,
) {
  signal?.throwIfAborted();
  const game = recordedGame(cwd);
  if (!game.ok) return failure(action, "GAME_DIRECTORY_NOT_FOUND", gameNotReady(game.reason));
  if (game.codeSource === "unavailable") return failure(action, "DLL_NOT_FOUND",
    "FAIL: no managed assemblies in HotfixBaseline/pc or Managed.\nNEXT: verify the installed game files and check whether this build ships managed assemblies.");
  const view = gameAssemblies(game.managedDir);
  if (view.codeIncomplete) return failure(action, "DLL_NOT_FOUND",
    "FAIL: The installed hotfix assembly set is incomplete.\nNEXT: Finish the game update and restart the game before inspecting its code.");
  try {
    const result = await run(host(game, view, signal));
    const build = manifestForGame(game.gameDir, appIdFor(readModRepoConfig(cwd)))?.buildId;
    const code = view.codeAssetBuildId ? " (code #" + view.codeAssetBuildId + ")" : "";
    const source = (build ? "\nBuild: " + build + code : "") + "\nSource: " + view.codeRoot;
    // Keep the upstream cursor valid even if a page has consumed its byte budget.
    const block = result.content[0];
    if (block && Buffer.byteLength(block.text + source) <= INSPECT_BYTES) block.text += source;
    return result;
  } finally {
    // A probe cancellation may have been classified as a partial read by the factory.
    signal?.throwIfAborted();
  }
}

export function inspectApi(params: ApiParams, cwd: string, signal?: AbortSignal) {
  const { action, target, member, offset, limit = 2000 } = params;
  const allowed = ["action", "target", "member", "dll", "targetDll", "access", "limit", "offset"];
  const extra = Object.entries(params).find(([k,v]) => v !== undefined && !allowed.includes(k));
  if (extra) throw new Error("INVALID_API_PARAMETER: " + extra[0]);
  if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new Error("INVALID_API_PARAMETER: limit");
  if (offset !== undefined && (!Number.isInteger(offset) || offset < 0 || offset > 2147483647)) throw new Error("INVALID_API_PARAMETER: offset");
  if (action !== "search" && action !== "strings" && !target?.trim()) throw new Error("MISSING_API_TARGET: Pass a game type name, or find it with action=search.");
  if (member !== undefined && ["members", "search", "strings"].includes(action)) throw new Error("INVALID_API_PARAMETER: member");
  if (params.access !== undefined && action !== "references") throw new Error("INVALID_API_PARAMETER: access");
  if (params.targetDll !== undefined && action !== "references" && action !== "derived") throw new Error("INVALID_API_PARAMETER: targetDll");
  if (action === "references" && !member?.trim()) throw new Error("MISSING_API_MEMBER: Pass a member name for references.");
  if (params.access !== undefined && !["all", "call", "read", "write", "address", "method_ref"].includes(params.access))
    throw new Error("INVALID_API_ACCESS: Use all, call, read, write, address, or method_ref.");
  if (params.targetDll !== undefined && (!params.targetDll.trim() || params.targetDll.trim().startsWith("--") || /[,\\/:*?\0\r\n]/.test(params.targetDll)))
    throw new Error("INVALID_TARGET_DLL: Pass one exact DLL name.");
  if ([target, member, params.dll, params.targetDll].some(s => s !== undefined && (!s.trim() || s.trim().startsWith("--") || /[\0\r\n]/.test(s))) ||
      params.dll?.split(",").some(s => !s.trim())) throw new Error("INVALID_API_PARAMETER: Pass a non-empty type, member, or DLL value.");
  return inspect(cwd, action, signal, async adapter => {
    const result = await createApiInspector(adapter)({ ...params, limit }, { cwd });
    if (action === "decompile" || action === "il") {
      const data = result.structuredContent;
      if ("text" in data && typeof data.text === "string" && /\n\.\.\. \(output truncated at \d+ bytes\)$/.test(data.text))
        throw new Error("PROBE_FAILED: A single body line exceeds the output limit.");
    }
    return result;
  });
}

export function inspectCode(params: CodeParams, cwd: string, signal?: AbortSignal, update?: (value: Progress) => void) {
  const { action, assemblies, force, context, member } = params;
  if (action !== "dump" && (force !== undefined || assemblies !== undefined)) throw new Error("INVALID_ARGS: force and assemblies require action=dump.");
  if (context !== undefined && action !== "search") throw new Error("INVALID_ARGS: context requires action=search.");
  if (member !== undefined && action !== "body") throw new Error("INVALID_ARGS: member requires action=body.");
  const extras = assemblies?.split(",").map(v => v.trim().replace(/\.dll\.bytes$/i, ".dll"));
  if (extras?.some(name => !name || /[\\/:\0\r\n]/.test(name) || name.startsWith("."))) throw new Error("INVALID_ARGS: Invalid assembly name.");
  return inspect(cwd, action, signal, adapter => createCodeInspector(adapter)({ ...params, assemblies: extras?.join(",") }, { cwd }, update));
}
