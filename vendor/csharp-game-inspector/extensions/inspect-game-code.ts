import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { ambiguity, boundedInspection, boundResult, INSPECT_BYTES, pageLine, partialCoverage, partialMiss } from "../lib/inspection-results.ts";
import type { InspectorFields, InspectorResult, InspectorStatus } from "../lib/structured.ts";
import type { DumpHost, Progress } from "../lib/host.ts";
import { resolveDumpTypes, typeSource } from "../lib/type-resolution.ts";
import {
  bodyHeader,
  buildDump,
  checkFreshness,
  codeLinesPage,
  dumpDir,
  dumpExtras,
  extractMethod,
  listTree,
  memberListHeader,
  listMembers,
  folderBytes,
  type Manifest,
  searchHeader,
  searchPage,
  takeCapped,
  truncate,
  treeDir,
} from "../lib/decompile.ts";

const MB = (bytes: number): string =>
  bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB` : `${Math.round(bytes / 1024)} KB`;

function incomplete(manifest: Manifest | null, status = false) {
  const records = manifest?.assemblies ?? [];
  const missing = manifest?.partial?.missing ?? [];
  const failedAssemblies = records.filter(a => a.failed > 0)
    .map(a => ({ assembly: basename(a.dllPath), failed: a.failed }));
  if (!missing.length && !failedAssemblies.length) return;
  const failedTypes = failedAssemblies.reduce((sum, a) => sum + a.failed, 0);
  const failures = status ? missing.map(item => `configured assembly is unavailable: ${item}`) : missing;
  const coverage = failedTypes ? [
    "PARTIAL: Some types could not be decompiled.",
    `Read: ${records.length} ${records.length === 1 ? "assembly" : "assemblies"}.`,
    `Failed types: ${failedTypes}`,
    ...failedAssemblies.map(a => `Assembly: ${a.assembly} (${a.failed} failed)`),
    ...failures.map(f => "Failed: " + f),
    "Results cover only successfully decompiled types.",
  ].join("\n") : partialCoverage(records.map(a => a.name), records.length + missing.length, failures);
  return {
    coverage: truncate(coverage, Infinity, INSPECT_BYTES / 4),
    retry: failedTypes
      ? "NEXT: Use inspect_game_api for the affected types or retry with action=dump and force=true after resolving the failure."
      : "NEXT: Restore the failed assemblies and retry this action.",
    miss: (lookup: string) => failedTypes ? [
      `0 matches for "${lookup}" in the available dump.`,
      "The target may exist in an unread assembly or a failed type.",
      "Do not conclude that the target does not exist.",
    ].join("\n") : partialMiss(lookup),
    details: { reason: "INCOMPLETE_DUMP", missing, failedTypes, failedAssemblies },
  };
}

// Preserve aggregate counts even when a detailed coverage list is clipped.
function boundedEntries<T>(entries: readonly T[]): T[] {
  let bytes = 2;
  const kept = [];
  for (const entry of entries) {
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (bytes > INSPECT_BYTES / 8) break;
    kept.push(entry);
  }
  return kept;
}

function dumpCoverage(manifest: Manifest | null, partial?: ReturnType<typeof incomplete>) {
  const assemblies = (manifest?.assemblies ?? []).map(a => ({
    assembly: a.name, files: a.files ?? 0, failed: a.failed ?? 0,
  }));
  const coverage = boundedEntries(assemblies);
  const missing = boundedEntries(partial?.details.missing ?? []);
  const failedAssemblies = boundedEntries(partial?.details.failedAssemblies ?? []);
  const truncated = coverage.length < assemblies.length || (partial &&
    (missing.length < partial.details.missing.length || failedAssemblies.length < partial.details.failedAssemblies.length));
  return {
    coverage,
    ...(partial ? { ...partial.details, missing, failedAssemblies } : {}),
    ...(manifest?.contents?.typeFiles === undefined ? {} : { typeFiles: manifest.contents.typeFiles }),
    ...(truncated ? {
      coverageTruncated: true, assemblyCount: assemblies.length,
      missingCount: partial?.details.missing.length ?? 0,
      failedAssemblyCount: partial?.details.failedAssemblies.length ?? 0,
    } : {}),
  };
}

interface CodeQuery {
  action: "status" | "dump" | "type" | "body" | "search";
  target?: string;
  member?: string;
  context?: number;
  offset?: number;
  limit?: number;
  force?: boolean;
  assemblies?: string;
}

export function createCodeInspector(host: DumpHost) {
  const { requireManagedDir, serialize } = host;
  return async function inspect(params: CodeQuery, ctx: { cwd: string }, onUpdate?: (update: Progress) => void) {
    const target = params.target ?? "";
    if (params.action !== "status" && params.action !== "dump" && !target.trim()) {
      throw new Error("INVALID_ARGS: target must not be empty.");
    }
    if (params.action === "body" && !params.member?.trim()) {
      throw new Error("INVALID_ARGS: action=body requires a non-empty member.");
    }
    const { context, offset = 0, limit = params.action === "search" ? 50 : 200 } = params;
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new Error("INVALID_ARGS: offset must be a non-negative integer.");
    }
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new Error("INVALID_ARGS: limit must be a positive integer.");
    }
    if (context !== undefined && (!Number.isInteger(context) || context < 0 || context > 50)) {
      throw new Error("INVALID_ARGS: context must be an integer from 0 to 50.");
    }
    const cwd = ctx.cwd;
    const output = (
      text: string,
      details: Record<string, unknown>,
      status: InspectorStatus,
      fields: InspectorFields = {},
    ) => ({
      content: [{ type: "text" as const, text: boundResult(text) }],
      details,
      structuredContent: { ...fields, status, action: params.action } satisfies InspectorResult,
    });
    let cfg;
    try {
      cfg = host.loadConfig(cwd);
    } catch (error) {
      const message = `FAIL: ${(error as Error).message}`;
      return output(message, { ok: false, reason: "CONFIG" }, "FAIL", { message: boundResult(message), reason: "CONFIG" });
    }

    // Where the DLLs are. Its absence is a business result, not an exception:
    // another tool (try_set_game_dir) can put it right.
    let managedDir: string | null = null;
    try {
      managedDir = requireManagedDir(cwd).managedDir;
    } catch {
      managedDir = null;
    }

    const dir = dumpDir(cwd);

    // The order a rebuild fails in: runtime, then the dumper, then the game, then the dump.
    // Only actions that need the dump consult it: a current dump is read without these probes.
    interface Rung {
      name: string;
      state: "ok" | "missing" | "unknown";
      detail: string;
      message?: string;
      next?: string;
    }
    let ladder: Rung[] | null = null;
    const rungs = (): Rung[] => {
      if (ladder) return ladder;
      const items: Rung[] = [];
      const add = (rung: Rung): void => {
        const blocked = items.some((r) => r.state === "missing");
        items.push(blocked ? { name: rung.name, state: "unknown", detail: "not checked until the step above is ready" } : rung);
      };
      const dotnet = host.sdk(cwd);
      const { required } = dotnet;
      if (!dotnet.ready) {
        add({
          name: "dotnet",
          state: "missing",
          detail: dotnet.found ? `dotnet ${dotnet.version} (need >= ${required})` : "not found",
          message: dotnet.found
            ? "DOTNET_TOO_OLD: Rebuilding the dump requires a compatible .NET runtime."
            : "DOTNET_MISSING: Rebuilding the dump requires a compatible .NET runtime.",
          next: "NEXT: Run check_runtime to check code inspection readiness.",
        });
      } else {
        add({ name: "dotnet", state: "ok", detail: `dotnet ${dotnet.version}` });
      }
      if (host.invalidProbeFile(cwd)) {
        add({
          name: "tools",
          state: "missing",
          detail: `The bundled API probe is missing or invalid.`,
          message: `PROBE_MISSING: The bundled API probe is missing or invalid.`,
          next: "NEXT: Restore the bundled API probe from the workspace repository and run check_runtime.",
        });
      } else {
        add({ name: "tools", state: "ok", detail: "tools/api-probe (precompiled)" });
      }
      try {
        add({ name: "game", state: "ok", detail: requireManagedDir(cwd).managedDir });
      } catch (error) {
        const text = (error as Error).message;
        const cut = text.indexOf("\nNEXT:");
        add({
          name: "game",
          state: "missing",
          detail: "no usable game directory",
          message: cut === -1 ? text : text.slice(0, cut),
          next: cut === -1 ? "" : text.slice(cut + 1),
        });
      }
      ladder = items;
      return items;
    };
    const firstProblem = (): Rung | undefined => rungs().find((r) => r.state === "missing");
    const problemText = (r: Rung): string => [r.message, r.next].filter(Boolean).join("\n");

    const rebuild = async (extra: string[]) => {
      const problem = firstProblem();
      if (problem) throw new Error(problemText(problem));
      const started = Date.now();
      let stage = "Rebuilding the dump";
      const report = (text: string) => {
        stage = text;
        onUpdate?.({ content: [{ type: "text" as const, text }], details: {} });
      };
      const beat = setInterval(() => report(`${stage} (${Math.round((Date.now() - started) / 1000)}s)`), 10_000);
      try {
        return await buildDump(host, cwd, cfg, extra, report);
      } finally {
        clearInterval(beat);
      }
    };

    const wrap = (text: string, details: Record<string, unknown>, fields: InspectorFields = {}) =>
      output(text, { ok: true, ...details }, "PASS", fields);
    const failed = (text: string, details: Record<string, unknown>, status: "PARTIAL" | "FAIL", fields: InspectorFields) =>
      output(text, { ok: false, ...details }, status, fields);

    try {
      if (params.action === "status") {
        const freshness = checkFreshness(cwd, cfg, managedDir, host.expandHome);
        const manifest = freshness.manifest;
        const partial = freshness.state === "fresh" && incomplete(manifest, true);
        if (partial) {
          const text = [partial.coverage, partial.retry].join("\n");
          const details = { dir, freshness: "fresh", ...partial.details };
          return failed(text, details, "PARTIAL", { dir, freshness: "fresh", ...dumpCoverage(manifest, partial), message: text });
        }
        const problem = firstProblem();
        const dumpRung: Rung =
          freshness.state === "fresh"
            ? {
                name: "dump",
                state: "ok",
                detail: `current (${MB(folderBytes(dir))}, ${manifest?.contents?.typeFiles ?? "?"} type files)`,
              }
            : freshness.state === "stale"
              ? { name: "dump", state: "missing", detail: `stale: ${freshness.reasons.join("; ")}` }
              : { name: "dump", state: "missing", detail: `absent (expected ${dir})` };
        const table = [...rungs(), dumpRung].map((r) => {
          const mark = r.state === "ok" ? "ok  " : r.state === "missing" ? "MISS" : "?   ";
          return `  ${r.name.padEnd(7)} ${mark} ${r.detail}`;
        });
        const coverage = (manifest?.assemblies ?? []).map((a) => `${a.name} (${a.files} files)`).join(", ");
        const facts = manifest ? [`  build: ${manifest.build?.label ?? "unknown"}`, `  coverage: ${coverage}`] : [];
        const fresh = freshness.state === "fresh";
        const [status, head] = !fresh && problem
          ? ["FAIL", `FAIL: the dump cannot be used yet. Expected ${dir}.`] as const
          : freshness.state === "missing"
            ? ["FAIL", `FAIL: no dump for this repository. Expected ${dir}.`] as const
            : !fresh
              ? ["PARTIAL", "PARTIAL: the dump is stale."] as const
              : problem
                ? ["PARTIAL", `PARTIAL: the dump is current, but a rebuild would stop at ${problem.name}.`] as const
                : ["PASS", `PASS: the dump is current. ${dir}`] as const;
        const next = problem
          ? problemText(problem)
          : fresh
            ? ""
            : "NEXT: action=search/type/body rebuild it by themselves; action=dump rebuilds now.";
        const text = [head, ...table, ...facts, next].filter(Boolean).join("\n");
        const fields = { dir, freshness: freshness.state, ...dumpCoverage(manifest) };
        return status === "PASS"
          ? wrap(text, { dir, freshness: "fresh" }, fields)
          : failed(text, { dir, freshness: freshness.state, reason: problem?.name ?? "DUMP" }, status,
            { ...fields, reason: problem?.name ?? "DUMP", message: boundResult(text) });
      }

      if (params.action === "dump") {
        const extra = (params.assemblies ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        return await serialize(`dump:${dir}`, async () => {
          const freshness = checkFreshness(cwd, cfg, managedDir, host.expandHome);
          const previous = dumpExtras(freshness.manifest);
          const sameScope = !extra.length || (extra.length === previous.length && extra.every((name, i) => name === previous[i]));
          if (freshness.state === "fresh" && sameScope && !params.force) {
            const partial = incomplete(freshness.manifest);
            const fields = { dir, freshness: "fresh", reused: true, ...dumpCoverage(freshness.manifest, partial) };
            if (partial) {
              const text = [partial.coverage, partial.retry].join("\n");
              return failed(text, { dir, ...partial.details }, "PARTIAL", { ...fields, message: text });
            }
            return wrap(`SKIP: the dump is already current (${dir}). Pass force=true to rebuild it anyway.`, {}, fields);
          }
          const built = await rebuild(extra);
          const facts = [
            `  ${dir} (${MB(folderBytes(dir))}, ${built.manifest.contents?.typeFiles ?? "?"} type files)`,
            `  coverage: ${(built.manifest.assemblies ?? []).map((a) => a.name).join(", ")}`,
          ];
          const partial = incomplete(built.manifest);
          const fields = { dir, seconds: built.seconds, freshness: "fresh", reused: false, ...dumpCoverage(built.manifest, partial) };
          if (partial) {
            const text = [partial.coverage, partial.retry].join("\n");
            return failed(text, { dir, seconds: built.seconds, ...partial.details }, "PARTIAL",
              { ...fields, message: text });
          }
          return wrap(
            [`PASS: rebuilt the dump in ${built.seconds.toFixed(1)}s.`, ...facts].join("\n"),
            { dir, seconds: built.seconds }, fields,
          );
        });
      }

      // Check under the lock: a concurrent query may already have refreshed the tree.
      const { manifest, note } = await serialize(`dump:${dir}`, async () => {
        const latest = checkFreshness(cwd, cfg, managedDir, host.expandHome);
        if (latest.state === "fresh") return { manifest: latest.manifest, note: "" };
        const built = await rebuild([]);
        const note = `# refreshed the dump in ${built.seconds.toFixed(1)}s (${latest.reasons.join("; ")})`;
        return { manifest: built.manifest, note };
      });
      const partial = incomplete(manifest);
      const coverage = partial?.coverage ?? "";
      const retry = partial?.retry ?? "";
      const noteText = truncate(note, Infinity, INSPECT_BYTES / 8);
      const respond = (
        text: string, details: Record<string, unknown>, fields: InspectorFields, status: "PASS" | "WARN" = "PASS",
      ) => {
        if (partial) {
          const missed = (details.matches === 0 && offset === 0) || details.reason === "TYPE_NOT_FOUND" || details.reason === "METHOD_NOT_FOUND";
          const lookup = params.member ? target + "." + params.member : target;
          const result = missed ? partial.miss(lookup) : text;
          const emptyPage = details.matches === 0 && offset === 0
            ? pageLine({ returned: 0, offset, next_offset: null }) : "";
          return failed([coverage, result, emptyPage, retry].filter(Boolean).join("\n"), {
            ...details, ...partial.details,
          }, "PARTIAL", {
            ...fields,
            ...dumpCoverage(manifest, partial),
            message: boundedInspection([coverage, missed || status === "WARN" ? result : ""].filter(Boolean).join("\n"),
              retry, INSPECT_BYTES / 4),
          });
        }
        const content = [text, noteText].filter(Boolean).join("\n");
        return status === "WARN"
          ? output(content, { ok: true, ...details }, status, { ...fields, message: boundResult(text) })
          : wrap(content, details, fields);
      };
      const tree = treeDir(cwd);
      const boundedHeader = (text: string) => truncate(text, Infinity, INSPECT_BYTES / 8);
      const bodyBudget = (header: string) => {
        const reserve = pageLine({ returned: limit, offset, next_offset: Math.max(1000, offset + limit) });
        const envelope = [coverage, header, reserve, "", coverage ? retry : noteText].join("\n");
        return INSPECT_BYTES - Buffer.byteLength(envelope);
      };

      if (params.action === "search") {
        const maxHeader = boundedHeader(searchHeader(target, limit, limit));
        const { text, rows, nearby, returned, files, next } = searchPage(tree, target, offset, limit, context, bodyBudget(maxHeader));
        const header = boundedHeader(!returned && !offset
          ? `PASS: 0 matches for "${target}" in the dump.`
          : searchHeader(target, returned, files));
        const metadata = { returned, offset, next_offset: next };
        const result = [header, pageLine(metadata), text].filter(Boolean).join("\n");
        return respond(result, {
          matches: returned,
          files,
          capped: next !== null,
          ...metadata,
        }, { rows, page: metadata, ...(nearby.length ? { context: nearby } : {}) });
      }

      const candidates = resolveDumpTypes(tree, target, () => listTree(tree));
      if (candidates.length > 1) {
        const names = candidates.map(t => t.assembly + "/" + t.full);
        return respond(
          ambiguity(target, names), { ok: false, reason: "AMBIGUOUS_TYPE", candidateCount: names.length },
          { reason: "AMBIGUOUS_TYPE", candidates: boundedEntries(names), candidateCount: names.length }, "WARN",
        );
      }
      if (!candidates.length) {
        return respond(
          `WARN: Type "${target}" was not found in the dump. Try action=search with a shorter name.`,
          { reason: "TYPE_NOT_FOUND" }, { reason: "TYPE_NOT_FOUND" }, "WARN",
        );
      }
      const type = candidates[0];
      const rel = type.file;
      const source = typeSource(readFileSync(join(tree, rel), "utf8"), type, params.action === "body");

      const found = params.action === "body" && params.member ? extractMethod(source, params.member) : null;
      if (found && found.length === 0) {
        const listed = takeCapped(listMembers(source, 61), 60);
        return respond(
          `WARN: Member "${params.member ?? ""}" was not found in ${rel}.\n${memberListHeader(
            listed.hits.length,
            listed.capped,
          )}\n${truncate(listed.hits.join("\n"), 60)}`,
          { reason: "METHOD_NOT_FOUND", capped: listed.capped },
          { reason: "METHOD_NOT_FOUND", path: resolve(tree, rel) }, "WARN",
        );
      }
      const header = boundedHeader(found ? bodyHeader(rel, params.member, found.length) : `# ${rel}`);
      const body = found ? found.map(block => block.text).join("\n\n") : source;
      const page = codeLinesPage(body, offset, limit, bodyBudget(header));
      const metadata = { returned: page.returned, offset, next_offset: page.next };
      return respond(`${header}\n${pageLine(metadata)}\n${page.text}`, {
        ...(found ? { methods: found.length } : { file: rel }),
        ...metadata, capped: page.next !== null,
      }, { path: resolve(tree, rel), text: page.text, page: metadata });
    } catch (error) {
      const message = (error as Error).message;
      if (message.startsWith("PROBE_DUMP_FAILED:")) throw error;
      if (!message.includes("\nNEXT:")) {
        throw new Error(`INSPECT_CODE_FAILED: ${message}`);
      }
      const text = `FAIL: ${message}`;
      return failed(text, { dir, reason: "DUMP" }, "FAIL", { dir, reason: "DUMP", message: boundResult(text) });
    }
  };
}
