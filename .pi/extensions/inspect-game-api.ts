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
const accessKinds = ["all", "call", "read", "write", "address", "method_ref"] as const;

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
    description: "Read Depersonalization's managed assemblies from Mono or HotfixBaseline/pc. Search types and member signatures, find method callers and field or property accesses, inspect C# or IL, and search string literals. The vendored probe may build under tools/api-probe. It reads assembly files without executing the inspected code.",
    promptSnippet: "Inspect game types, signatures, callers, field accesses, C# and IL with the read-only managed assembly probe",
    promptGuidelines: [
      "Use inspect_game_api to check game code when inspect_game_data does not answer the question.",
      "Use inspect_game_api action=search to find types and member signatures. Use members to list a type's members, references to find callers and accesses, and decompile or il to inspect implementation details.",
      "Use inspect_game_api action=references with the declaring type and member name to find static references. Use access=write to locate assignments and access=read to locate reads. Check the caller's implementation before drawing conclusions about behavior.",
      "Static references do not establish runtime behavior. Reflection, dynamic dispatch, and indirect calls may be missed. Do not treat zero references as proof that a member is unused.",
      "When the user specifies one assembly, pass its exact name in inspect_game_api's dll parameter. Do not broaden the scope without permission.",
      "When reporting inspect_game_api results, distinguish the DLLs checked from the DLLs with matches. Use the Scope summary to report coverage.",
      "When inspect_game_api returns PARTIAL, report matches from the checked DLLs and identify the unchecked DLLs. Do not use incomplete coverage to claim that a name is absent, unique, or safe to reuse.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("search"), Type.Literal("members"), Type.Literal("decompile"), Type.Literal("il"), Type.Literal("strings"), Type.Literal("references")]),
      target: Type.Optional(Type.String({ description: "Declaring type name for members, references, decompile, or il. Use the full type name returned by search when available. Substring for search or strings." })),
      member: Type.Optional(Type.String({ description: "Member name for references, decompile, or il. Required for references. Pass the member name without its declaring type or parameter list. Matching overloads are reported separately." })),
      dll: Type.Optional(Type.String({ description: "DLL name, comma-separated names, wildcard, or an absolute DLL path. For references, this selects the assemblies to scan for callers and accesses. Defaults to all baseline assemblies on hotfix builds and Assembly-CSharp on Mono." })),
      access: Type.Optional(Type.Union(accessKinds.map(value => Type.Literal(value)), {
        description: "Optional. Filter references by access kind. Use all for every supported reference, call for method and constructor calls, read for field reads and property getters, write for field writes and property setters, address for field address accesses, or method_ref for method pointer references. Defaults to all.",
      })),
      targetDll: Type.Optional(Type.String({ description: "Optional. For references only. Exact DLL name containing the target member definition. Use this to disambiguate types or inspect references from another assembly. The dll parameter controls which assemblies are scanned for references." })),
      // Validate fractions before pi-schema can coerce them to integers.
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, maximum: 2000, description: "Optional. Maximum probe output lines, including DLL headers. Defaults to 2000. Search, references, and strings return at most 500 matches per page. The byte limit may reduce this number. Read returned from the Page summary for the actual count." })),
      offset: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: 2147483647, description: "Optional. Number of matches to skip across all selected DLLs for search, references, or strings. Defaults to 0. For the next page, use next_offset from the Page summary. Stop when next_offset=none. Do not calculate the offset from limit or count output lines." })),
    }, { additionalProperties: false }),
    async execute(_id, params, signal, _update, ctx) {
      const { action, target, member, limit = 2000, offset } = params;
      const refs = action === "references";
      const paged = action === "search" || action === "strings" || refs;
      const allowed = ["action", "target", "dll", "limit"];
      if (paged) allowed.push("offset");
      if (action === "decompile" || action === "il") allowed.push("member");
      if (refs) allowed.push("member", "access", "targetDll");
      const invalid = Object.entries(params).find(([key, value]) => value !== undefined && !allowed.includes(key));
      if (invalid) throw new Error("INVALID_API_PARAMETER: " + invalid[0]);
      if (!paged && !["members", "decompile", "il"].includes(action)) throw new Error("INVALID_API_PARAMETER: action");
      if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new Error("INVALID_API_PARAMETER: limit");
      if (offset !== undefined && (!Number.isInteger(offset) || offset < 0 || offset > 2147483647)) throw new Error("INVALID_API_PARAMETER: offset");
      if ((!paged || refs) && (typeof target !== "string" || !target.trim())) {
        throw new Error("MISSING_API_TARGET: Pass a game type name, or find it with action=search.");
      }
      if ([target, member, params.dll].some(value => value !== undefined && (typeof value !== "string" || !value.trim() || value.startsWith("--") || /[\0\r\n]/.test(value))) ||
          params.dll?.split(",").some(part => !part.trim())) {
        throw new Error("INVALID_API_PARAMETER: Pass a non-empty type, member, or DLL value.");
      }
      if (refs && (typeof member !== "string" || !member.trim()))
        throw new Error("MISSING_API_MEMBER: Pass a member name for references.");
      if (params.access !== undefined && !accessKinds.includes(params.access))
        throw new Error("INVALID_API_ACCESS: Use all, call, read, write, address, or method_ref.");
      if (params.targetDll !== undefined && (typeof params.targetDll !== "string" ||
          !params.targetDll.trim() || params.targetDll.startsWith("--") || /[,\\/:*?\0\r\n]/.test(params.targetDll)))
        throw new Error("INVALID_TARGET_DLL: Pass one exact DLL name.");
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
      if (params.access) args.push("--access", params.access);
      if (params.targetDll) args.push("--target-dll", params.targetDll);
      if (offset !== undefined) args.push("--offset", String(offset));
      try {
        const { stderr, stdout } = await runAsync(DOTNET, args, { cwd: ctx.cwd, signal });
        const empty = refs && /^# Page: returned=0, total=0,/m.test(stdout);
        const text = [empty ? "PASS: No static references found in the checked assemblies." : "PASS: inspected " + dll + " (" + action + ").", source];
        if (stderr.trim()) text.push("WARN: " + stderr.trim());
        if (stdout.trim()) text.push(stdout.trimEnd());
        return {
          content: [{ type: "text" as const, text: boundedText(text.join("\n")) }],
          details: { ok: true, action, dll, managedDir: game.managedDir },
        };
      } catch (error) {
        if (signal?.aborted) throw new Error("PROBE_CANCELLED: Assembly inspection was cancelled.");
        const { code, stdout = "" } = error as { code?: number | string; stdout?: string };
        if (refs && code === 2 && diagnostic(error).includes("INVALID_API_ACCESS"))
          throw new Error("INVALID_API_ACCESS: Choose an access kind compatible with the target member.");
        if (refs && (code === 3 || code === 6)) {
          const next = code === 6 ? "Pass targetDll to select the declaring assembly."
            : "Use action=search or action=members to verify the declaring type, member name, and target DLL.";
          return {
            content: [{ type: "text" as const, text: boundedText(stdout.trimEnd() + "\n" + source, "NEXT: " + next) }],
            details: { ok: false, reason: code === 6 ? "AMBIGUOUS_API_TARGET" : "API_TARGET_NOT_FOUND" },
          };
        }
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
            content: [{ type: "text" as const, text: boundedText(text, refs
              ? "NEXT: Verify the unchecked assemblies or unresolved methods before concluding that a reference is absent."
              : "NEXT: verify the missing or unreadable DLLs and inspect them separately.") }],
            details: { ok: false, reason: "INCOMPLETE_DLL_COVERAGE", action, dll },
          };
        }
        throw new Error("PROBE_FAILED: " + diagnostic(error));
      }
    },
  });
}
