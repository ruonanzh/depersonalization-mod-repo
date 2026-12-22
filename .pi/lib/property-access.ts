import { join } from "node:path";
import { existsSync } from "node:fs";
import { runAsync, type RunResult } from "./proc.ts";
import { resolveDotnet } from "./dotnet.ts";

// Keep the original property signatures in both probe streams before pagination.
export async function restoreAccessors(result: RunResult, args: readonly string[], cwd: string, signal?: AbortSignal) {
  const action = args[args.indexOf("--action") + 1];
  if (!["members", "search"].includes(action) || !result.stdout.includes("  property ")) return;
  const helper = join(cwd, "tools/dp-metadata/dp-metadata.dll");
  const runtime = resolveDotnet(cwd);
  if (!runtime || !existsSync(helper)) return;
  try {
    const { stdout } = await runAsync(runtime, [
      "exec", "--runtimeconfig", join(cwd, "tools/api-probe/api-probe.runtimeconfig.json"),
      helper, "--properties", args[args.indexOf("--dll") + 1],
    ], { cwd, signal, timeoutMs: 10000 });
    const access = JSON.parse(stdout);
    const enrich = (line: string) => {
      const key = line.match(/^\s*property .+? ([^ ]+)$/)?.[1];
      return key && Object.hasOwn(access, key) ? line + " " + access[key] : line;
    };
    result.stdout = result.stdout.replace(/^[ \t]*property [^\r\n]+/gm, enrich);
    result.stderr = result.stderr.replace(/^# query-rows (.+)$/m, (_, json) => {
      const rows = JSON.parse(json);
      for (const row of rows) if (row.kind === "property") row.signature = enrich(row.signature);
      return "# query-rows " + JSON.stringify(rows);
    });
  } catch {
    signal?.throwIfAborted(); // Optional metadata must not hide successful matches.
  }
}
