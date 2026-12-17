import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { join } from "node:path";
import { appIdFor, GAME_SENTINEL, manifestForGame, readModRepoConfig } from "../lib/game-paths";
import { GAME_PATH_NEXT, recordedGame } from "../lib/native-runtime";
import { probeUpToDate } from "../lib/probe";
import { runAsync, serialize } from "../lib/proc";
import { boundedText, MAX_BYTES } from "../lib/tool-output";

const DEFAULT_DLL = GAME_SENTINEL.replace(/\.dll$/, "");
const DOTNET = "dotnet";

function diagnostic(error: unknown): string {
  const result = error as { stderr?: string; stdout?: string; message?: string };
  return (result.stderr?.trim() || result.stdout?.trim() || result.message || String(error)).slice(0, 1000);
}

function fail(reason: string, text: string, next: string) {
  return {
    content: [{ type: "text" as const, text: boundedText("FAIL: " + text, "NEXT: " + next) }],
    details: { ok: false, reason },
  };
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect Game API",
    description: "Read Depersonalization's managed assemblies from Mono or HotfixBaseline/pc for types, members, C# or IL, and string literals. The vendored probe may build under tools/api-probe. It reads assembly files without executing the inspected code.",
    promptSnippet: "Inspect managed game types and code with the read-only Mono probe",
    promptGuidelines: [
      "Use inspect_game_api to check game code when inspect_game_data does not answer the question.",
      "Use inspect_game_api action=search to find a type name, then members, decompile, or il to inspect it.",
      "When the user specifies one assembly, pass its exact name in inspect_game_api's dll parameter. Do not broaden the scope without permission.",
      "When reporting inspect_game_api results, distinguish the DLLs checked from the DLLs with matches. Use the Scope summary to report coverage.",
      "When inspect_game_api returns PARTIAL, report matches from the checked DLLs and identify the unchecked DLLs. Do not use incomplete coverage to claim that a name is absent, unique, or safe to reuse.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("search"), Type.Literal("members"), Type.Literal("decompile"), Type.Literal("il"), Type.Literal("strings")]),
      target: Type.Optional(Type.String({ description: "Type name for members, decompile, or il. Substring for search or strings." })),
      member: Type.Optional(Type.String({ description: "Method or field name for decompile or il." })),
      dll: Type.Optional(Type.String({ description: "DLL name, comma-separated names, wildcard, or an absolute DLL path. Defaults to all baseline assemblies on hotfix builds and Assembly-CSharp on Mono." })),
      // Validate fractions before pi-schema can coerce them to integers.
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, maximum: 2000, description: "Optional. Maximum probe output lines, including DLL headers. Defaults to 2000. Search and strings return at most 500 matches per page. The byte limit may reduce this number. Read returned from the Page summary for the actual count." })),
      offset: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: 2147483647, description: "Optional. Number of matches to skip across all selected DLLs for search or strings. Defaults to 0. For the next page, use next_offset from the Page summary. Stop when next_offset=none. Do not calculate the offset from limit or count output lines." })),
    }, { additionalProperties: false }),
    async execute(_id, params, signal, _update, ctx) {
      const { action, target, member, limit = 2000, offset } = params;
      const paged = action === "search" || action === "strings";
      const allowed = ["action", "target", "dll", "limit"];
      if (paged) allowed.push("offset");
      if (action === "decompile" || action === "il") allowed.push("member");
      const invalid = Object.entries(params).find(([key, value]) => value !== undefined && !allowed.includes(key));
      if (invalid) throw new Error("INVALID_API_PARAMETER: " + invalid[0]);
      if (!paged && !["members", "decompile", "il"].includes(action)) throw new Error("INVALID_API_PARAMETER: action");
      if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new Error("INVALID_API_PARAMETER: limit");
      if (offset !== undefined && (!Number.isInteger(offset) || offset < 0 || offset > 2147483647)) throw new Error("INVALID_API_PARAMETER: offset");
      if (!paged && (typeof target !== "string" || !target.trim())) {
        throw new Error("MISSING_API_TARGET: Pass a game type name, or find it with action=search.");
      }
      if ([target, member, params.dll].some(value => value !== undefined && (typeof value !== "string" || !value.trim() || value.startsWith("--") || /[\0\r\n]/.test(value))) ||
          params.dll?.split(",").some(part => !part.trim())) {
        throw new Error("INVALID_API_PARAMETER: Pass a non-empty type, member, or DLL value.");
      }
      const game = recordedGame(ctx.cwd);
      if (!game.ok) return fail("GAME_DIRECTORY_NOT_FOUND", game.reason, GAME_PATH_NEXT);

      if (game.codeSource === "unavailable") {
        return fail("DLL_NOT_FOUND", "no managed assemblies in HotfixBaseline/pc or Managed.", "verify the installed game files and check whether this build ships managed assemblies.");
      }
      const dll = params.dll ?? (game.codeSource === "hotfix" ? "*" : DEFAULT_DLL);
      const build = manifestForGame(game.gameDir, appIdFor(readModRepoConfig(ctx.cwd)))?.buildId;
      const source = (build ? "Build: " + build + "\n" : "") + "Source: " + game.managedDir;
      const probeDir = join(ctx.cwd, "tools", "api-probe");
      let sdkMajor: number;
      try {
        const { stdout } = await runAsync(DOTNET, ["--version"], { cwd: ctx.cwd, signal, timeoutMs: 10000 });
        sdkMajor = Number(stdout.match(/^\s*(\d+)\./m)?.[1]);
      } catch {
        if (signal?.aborted) throw new Error("PROBE_CANCELLED: Assembly inspection was cancelled.");
        return fail("PROBE_SDK_MISSING", ".NET SDK is unavailable for the Mono inspection probe.", "install .NET SDK 8 or later for inspect_game_api and retry.");
      }
      if (!Number.isSafeInteger(sdkMajor) || sdkMajor < 8) {
        return fail("PROBE_SDK_MISSING", ".NET SDK 8 or later is required for the Mono inspection probe.", "install a supported .NET SDK, verify dotnet --version, then retry inspect_game_api.");
      }
      const framework = "net" + sdkMajor + ".0";
      const probeDll = join(probeDir, "bin", "Release", framework, "api-probe.dll");
      try {
        await serialize(probeDir, async () => {
          if (probeUpToDate(probeDir, probeDll)) return;
          await runAsync(DOTNET, [
            "build", probeDir, "-c", "Release", "-v", "q", "-nologo",
            "-p:ApiProbeTargetFramework=" + framework, "-p:RestoreSources=" + join(probeDir, "lib"),
          ], { cwd: ctx.cwd, signal });
        });
      } catch (error) {
        if (signal?.aborted) throw new Error("PROBE_CANCELLED: Assembly inspection was cancelled.");
        return fail("PROBE_BUILD_FAILED", "could not build the inspection probe: " + diagnostic(error), "check the SDK and the tools/api-probe files, then retry inspect_game_api.");
      }

      const args = [probeDll, "--result-codes", "detailed", "--managed", game.managedDir, "--action", action, "--dll", dll, "--limit", String(limit)];
      if (paged) {
        // Leave room for the source, status, and partial-coverage diagnostics
        // (up to 1000 UTF-16 code units) before the probe commits its cursor.
        const budget = MAX_BYTES - Buffer.byteLength(source + dll) - 4096;
        if (budget <= 0) throw new Error("INVALID_API_PARAMETER: dll");
        args.push("--page-bytes", String(budget));
      }
      if (target) args.push("--target", target);
      if (member) args.push("--member", member);
      if (offset !== undefined) args.push("--offset", String(offset));
      try {
        const { stderr, stdout } = await runAsync(DOTNET, args, { cwd: ctx.cwd, signal });
        const text = ["PASS: inspected " + dll + " (" + action + ").", source];
        if (stderr.trim()) text.push("WARN: " + stderr.trim());
        if (stdout.trim()) text.push(stdout.trimEnd());
        return {
          content: [{ type: "text" as const, text: boundedText(text.join("\n")) }],
          details: { ok: true, action, dll, managedDir: game.managedDir },
        };
      } catch (error) {
        if (signal?.aborted) throw new Error("PROBE_CANCELLED: Assembly inspection was cancelled.");
        const { code, stdout = "" } = error as { code?: number | string; stdout?: string };
        if (code === 3) {
          return {
            content: [{ type: "text" as const, text: boundedText("WARN: no match in " + dll + " (" + action + ").\n" + source + "\n" + stdout.trimEnd()) }],
            details: { ok: false, reason: "API_TARGET_NOT_FOUND" },
          };
        }
        if (code === 4) {
          return fail("DLL_NOT_FOUND", diagnostic(error), "verify the DLL name and the installed game build, then inspect the available DLL.");
        }
        if (code === 5) {
          const text = "PARTIAL: incomplete DLL coverage (" + action + ").\n" + source + "\n" + diagnostic(error) + "\n" + stdout.trimEnd();
          return {
            content: [{ type: "text" as const, text: boundedText(text, "NEXT: verify the missing or unreadable DLLs and inspect them separately.") }],
            details: { ok: false, reason: "INCOMPLETE_DLL_COVERAGE", action, dll },
          };
        }
        throw new Error("PROBE_FAILED: " + diagnostic(error));
      }
    },
  });
}
