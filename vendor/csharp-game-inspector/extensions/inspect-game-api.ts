import { basename, dirname } from "node:path";
import { truncate } from "../lib/decompile.ts";
import { ambiguity, boundResult, fittingCount, INSPECT_BYTES, pageLine, partialCoverage, partialMiss, truncationNotice } from "../lib/inspection-results.ts";
import { inspectRelations, validateRelationArgs, type Query } from "../lib/api-references.ts";
import type { ApiHost, ApiSource } from "../lib/host.ts";
import type { InspectorPage, InspectorResult } from "../lib/structured.ts";

const ACTIONS = new Set(["search", "members", "decompile", "il", "strings", "references", "callees", "derived"]);

interface ProbeRun {
  source: ApiSource;
  stdout: string;
  error?: string;
  memberMissing?: boolean;
  rows?: InspectorResult["rows"];
  identity?: { rank: number; names: string[] };
}

function identity(stderr: string) {
  const json = stderr.match(/^# type-info (.+)$/m)?.[1];
  return json ? JSON.parse(json) as ProbeRun["identity"] : undefined;
}

function queryRows(stderr: string): InspectorResult["rows"] {
  const json = stderr.match(/^# query-rows (.+)$/m)?.[1];
  return json ? JSON.parse(json) : undefined;
}

function balanceMatchRows(
  streams: { lines: string[]; metadata(returned: number): InspectorPage }[],
  remaining: number,
  available: number,
): string[][] {
  // One row per assembly per round. Assemblies with no next row leave their share to the others.
  const rows = streams.map(() => [] as string[]);
  let pending = streams.flatMap((stream, i) => stream.lines.length ? [i] : []);
  while (remaining > 0 && pending.length > 0) {
    const next: number[] = [];
    for (const i of pending) {
      if (remaining === 0) break;
      const { lines, metadata } = streams[i];
      const count = rows[i].length;
      const line = lines[count];
      const metadataChange = Buffer.byteLength(pageLine(metadata(count + 1))) - Buffer.byteLength(pageLine(metadata(count)));
      const size = 1 + Buffer.byteLength(line) + metadataChange;
      if (size > available) continue;
      rows[i].push(line);
      available -= size;
      remaining--;
      if (count + 1 < lines.length) next.push(i);
    }
    pending = next;
  }
  return rows;
}

function failedResult(action: string, reason: string, message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    details: { ok: false, reason },
    structuredContent: { status: "FAIL", action, reason, message } satisfies InspectorResult,
  };
}

export function createApiInspector(host: ApiHost) {
  const { runAsync } = host;
  return async function inspect(params: Query, ctx: { cwd: string }) {
    const repoRoot = ctx.cwd;
    const action = String(params.action ?? "");
    if (!ACTIONS.has(action)) {
      return failedResult(action, "BAD_ACTION", boundResult(`FAIL: unknown action ${JSON.stringify(params.action)}.\nNEXT: use one of search, members, decompile, il, strings, references, callees, or derived.`));
    }

    const matchPaging = action === "search" || action === "strings";
    const target = (params.target ?? "").trim();
    if (!target && (!matchPaging || params.target !== undefined)) {
      throw new Error("INVALID_ARGS: target must not be empty.");
    }
    validateRelationArgs({ ...params, target }, host.groupLabels);
    if (params.offset !== undefined && (!Number.isInteger(params.offset) || params.offset < 0)) {
      throw new Error("INVALID_ARGS: offset must be a non-negative integer.");
    }
    if (params.limit !== undefined && (!Number.isInteger(params.limit) || params.limit <= 0)) {
      throw new Error("INVALID_ARGS: limit must be a positive integer.");
    }

    const probeDll = host.probeDll(repoRoot);
    if (host.invalidProbeFile(repoRoot)) {
      return failedResult(action, "PROBE_INVALID", boundResult(`FAIL: The bundled API probe is missing or invalid.\nExpected: ${probeDll}\nNEXT: Restore the bundled API probe from the workspace repository and run check_runtime.`));
    }

    const dotnet = host.dotnetPath(repoRoot);
    if (!dotnet) {
      return failedResult(action, "NO_DOTNET", "FAIL: The .NET runtime is unavailable.\nNEXT: Run check_runtime to check code inspection readiness.");
    }

    const scan = host.selectSources(repoRoot, params, "scan");
    const { sources: active, requested, notes, resolverRoot, next = [] } = scan;
    if (!active.length) {
      const wanted = (params.dll ?? "all").trim().toLowerCase().replace(/\.dll$/, "");
      return failedResult(action, "NO_SOURCE", boundResult([
        `FAIL: no assembly to inspect${wanted === "all" ? "" : ` for label "${wanted}"`}.`,
        ...notes,
        ...(next.length ? next : ["NEXT: run try_set_game_dir first."]),
      ].join("\n")));
    }

    const describe = (s: ApiSource) =>
      s.version ? `${s.label} (${s.assembly} ${s.version})` : `${s.label} (${s.assembly})`;

    if (action === "references" || action === "derived" || action === "callees") {
      // A caller can reference a definition in a different assembly or directory.
      const definitions = action === "callees" ? scan : host.selectSources(repoRoot, params, "definition");
      return inspectRelations({ ...params, target }, {
        repoRoot, probeDll, dotnet, active, describe, requested, resolverRoot,
        resolverDirectories: scan.resolverDirectories,
        definitions: definitions.sources,
        definitionCount: definitions.requested,
        notes: [...new Set([...notes, ...definitions.notes])],
      }, host);
    }
    // Every returned row needs at least one byte, even an empty body line.
    const limit = Math.min(params.limit ?? 400, matchPaging ? INSPECT_BYTES : 2000);
    const runs: ProbeRun[] = [];
    for (const s of active) {
      const args = [
        probeDll,
        "--managed",
        resolverRoot ?? s.root,
        "--dll",
        s.dllPath,
        "--action",
        action,
      ];
      if (target) args.push("--target", target);
      if (params.member) args.push("--member", params.member);
      // Read one extra body line to distinguish an exact last page from a full page.
      args.push("--limit", String(matchPaging ? limit : limit + 1));
      if (params.offset !== undefined) args.push("--offset", String(params.offset));
      try {
        const r = await runAsync(dotnet, args, {
          cwd: repoRoot,
          env: { ...process.env, DOTNET_ROOT: dirname(dotnet), CSHARP_GAME_INSPECTOR_TYPE_INFO: "1" },
          timeoutMs: 180_000,
        });
        const stdout = r.stdout.replace(/\r?\n$/, "");
        if (stdout.startsWith("## ") || /^# (search|strings): 0 match/.test(stdout)) {
          runs.push({ source: s, stdout, identity: identity(r.stderr), rows: queryRows(r.stderr) });
        } else {
          runs.push({ source: s, stdout, error: r.stderr.trim() || "Missing probe output" });
        }
      } catch (error) {
        const err = error as { stdout?: string; stderr?: string; message: string };
        const stdout = err.stdout?.trim() ?? "";
        if (stdout.startsWith("# ERROR: no result for target=") || stdout.startsWith("WARN: Ambiguous type ")) {
          runs.push({ source: s, stdout, memberMissing: err.stderr?.includes("# member missing"), identity: identity(err.stderr ?? "") });
        } else {
          runs.push({ source: s, stdout, error: err.stderr?.trim() || stdout || err.message });
        }
      }
    }

    const valid = runs.filter(run => !run.error);
    const errors = runs.filter(run => run.error);
    if (!valid.length) {
      throw new Error("API_PROBE_FAILED: " + errors.map(run => describe(run.source) + ": " + run.error).join("\n"));
    }
    const rank = Math.max(0, ...valid.map(run => run.identity?.rank ?? 0));
    const selected = rank ? valid.filter(run => run.identity?.rank === rank) : valid;
    const hits = selected.filter(run => run.stdout.startsWith("## "));
    const scope = valid.map(run => describe(run.source)).join(", ");
    const partial = valid.length < requested;
    const failures = errors.map(run => describe(run.source) + " - " + run.error?.replace(/^## .*\n# ERROR: /, ""));
    const coverage = {
      scanned: valid.map(run => run.source.assembly), requested,
      ...(partial ? { failures: [...notes, ...failures].slice(0, 100).map(error => truncate(error, Infinity, 512)) } : {}),
    };
    const candidates = selected.flatMap(run => (run.identity?.names ?? []).map(name => ({
      name, dll: basename(run.source.dllPath),
    })));
    if (candidates.length > 1) {
      const same = candidates.every(c => c.name === candidates[0].name);
      const lines = partial ? [partialCoverage(valid.map(run => describe(run.source)), requested,
        [...notes, ...errors.map(run => describe(run.source) + " - " + run.error)])] : [];
      lines.push(ambiguity(target, candidates.map(c => `[${c.dll}] ${c.name}`), same));
      const text = boundResult(lines.join("\n"));
      return {
        content: [{ type: "text" as const, text }],
        structuredContent: {
          status: partial ? "PARTIAL" : "WARN", action, target, reason: "AMBIGUOUS_TYPE", message: text,
          candidates, ...coverage,
        } satisfies InspectorResult,
        details: { ok: false, reason: "AMBIGUOUS_TYPE", candidateCount: candidates.length, action, target },
      };
    }
    const footer: string[] = [];
    const matchNoun = action === "search" ? "symbols" : "strings";
    let summary = target ? `PASS: Matches for "${target}".` : `PASS: Listing ${matchNoun} in ${scope}.`;
    if (!hits.length) {
      const memberMissing = params.member && selected.some(run => run.memberMissing);
      if (matchPaging) summary = target ? `PASS: 0 matches for "${target}" in ${scope}.` : `PASS: 0 ${matchNoun} in ${scope}.`;
      else if (memberMissing) summary = `WARN: Member "${params.member}" was not found on "${target}" in ${scope}.`;
      else summary = `WARN: Type "${target}" was not found in ${scope}.`;
      const suggestions = valid.flatMap(run => run.stdout.split("\n"))
        .filter(line => line.startsWith("#   did you mean:"))
        .map(line => line.replace("#   did you mean:", "Did you mean:"));
      footer.push(...suggestions.slice(0, 2));
    }
    if (partial) {
      summary = partialCoverage(valid.map(run => describe(run.source)), requested, [...notes, ...failures]);
      if (!hits.length) {
        footer.unshift(target ? partialMiss(params.member ? target + "." + params.member : target)
          : `0 ${matchNoun} in the assemblies read.`);
      }
      footer.push("NEXT: Report the available results and the coverage limitations. Retry only if complete coverage is required.");
    }
    // Fit the final response, including metadata for the other assembly streams.
    const offset = params.offset ?? 0;
    const streams = (matchPaging ? valid : hits).map(run => {
      const lines = run.stdout.split(/\r?\n/);
      const header = lines.shift()!;
      if (matchPaging && lines.at(-1)?.startsWith("... (showing ")) lines.pop();
      const total = matchPaging ? Number(header.match(/\((\d+) (?:match\(es\)|string\(s\))\)$/)?.[1] ?? 0) : undefined;
      const dll = matchPaging || requested > 1 ? run.source.assembly : undefined;
      const title = [`[${describe(run.source)}]`];
      if (!matchPaging) title.push(header);
      const titleBudget = Math.floor(INSPECT_BYTES / 4 / Math.max(1, (matchPaging ? valid : hits).length));
      const metadata = (returned: number): InspectorPage => {
        const end = offset + returned;
        const more = total === undefined ? returned < lines.length : end < total;
        return {
          returned, offset, next_offset: more ? end : null,
          ...(total === undefined ? {} : { total }), ...(dll === undefined ? {} : { dll }),
        };
      };
      return {
        lines, sources: run.rows, dll: run.source.assembly, metadata,
        render(rows: string[]) {
          return [truncate(title.join("\n"), Infinity, titleBudget), pageLine(metadata(rows.length)), ...rows].join("\n");
        },
      };
    });
    let blocks = streams.map(stream => stream.render([]));
    let prefix = truncate(summary, Infinity, streams.length ? INSPECT_BYTES / 4 : INSPECT_BYTES);
    let omittedStreamPages = false;
    const answer = () => [prefix, ...blocks, ...footer].join("\n");
    const multiAssemblyMatches = matchPaging && streams.length > 1;
    const unallocatedRowsHint = "NEXT: For assemblies with remaining matches and no returned rows, query each exact dll at its reported next_offset.";
    const availableBytes = () => INSPECT_BYTES - Buffer.byteLength(answer());
    const fitPageHeaders = (extraBytes = 0) => {
      if (!blocks.length || extraBytes < availableBytes()) return;
      // Keep complete page lines even if the assembly list alone exhausts the response.
      if (!omittedStreamPages) footer.push(truncationNotice(INSPECT_BYTES), "NEXT: Specify dll to select the declaring assembly.");
      const retained = fittingCount(blocks.length, count =>
        Buffer.byteLength([prefix, ...blocks.slice(0, count), ...footer].join("\n")) + extraBytes < INSPECT_BYTES / 2);
      omittedStreamPages = true;
      prefix = prefix.replace(/^PASS:/, "PARTIAL:");
      blocks = blocks.slice(0, retained);
      streams.length = retained;
    };
    fitPageHeaders();
    let balancedRows = multiAssemblyMatches ? balanceMatchRows(streams, limit, availableBytes()) : undefined;
    const needsContinuationHint = (page: InspectorPage) => page.returned === 0 && page.next_offset !== null;
    if (balancedRows?.some((rows, i) => needsContinuationHint(streams[i].metadata(rows.length)))) {
      const hintBytes = Buffer.byteLength(unallocatedRowsHint) + 1;
      fitPageHeaders(hintBytes);
      balancedRows = balanceMatchRows(streams, limit, availableBytes() - hintBytes);
    }
    let remaining = limit;
    const pages: InspectorPage[] = [];
    const data: NonNullable<InspectorResult["rows"]> = [];
    const textBlocks: { dll: string; text: string }[] = [];
    const typedRows = action !== "decompile" && action !== "il";
    for (const [i, stream] of streams.entries()) {
      let rows = balancedRows?.[i];
      if (!rows) {
        const available = availableBytes() + Buffer.byteLength(blocks[i]);
        const count = Math.min(remaining, stream.lines.length);
        const returned = fittingCount(count, n => Buffer.byteLength(stream.render(stream.lines.slice(0, n))) <= available);
        rows = stream.lines.slice(0, returned);
        if (!returned && count && remaining === limit) {
          const space = available - Buffer.byteLength(stream.render([""]));
          if (space > 0) rows.push(truncate(stream.lines[0], Infinity, space));
        }
      }
      remaining -= rows.length;
      pages.push(stream.metadata(rows.length));
      if (typedRows) {
        for (const [i, text] of rows.entries()) {
          const source = stream.sources?.[i];
          const truncated = text !== stream.lines[i];
          data.push({ dll: stream.dll, ...(source && !truncated ? source : { text, ...(truncated ? { truncated } : {}) }) });
        }
      } else {
        textBlocks.push({ dll: stream.dll, text: rows.join("\n") });
      }
      blocks[i] = stream.render(rows);
    }
    const showContinuationHint = multiAssemblyMatches && pages.some(needsContinuationHint);
    if (showContinuationHint) footer.push(unallocatedRowsHint);

    const status = partial || omittedStreamPages ? "PARTIAL" : !hits.length && !matchPaging ? "WARN" : "PASS";
    return {
      structuredContent: {
        status, action, target, ...coverage,
        ...(pages.length === 1 ? { page: pages[0] } : { pages }),
        ...(typedRows ? { rows: data } : textBlocks.length > 1 ? { blocks: textBlocks } : { text: textBlocks[0]?.text ?? "" }),
        ...(status !== "PASS" || showContinuationHint ? { message: [prefix, ...footer].join("\n") } : {}),
      } satisfies InspectorResult,
      content: [
        {
          type: "text" as const,
          text: boundResult(answer()),
        },
      ],
      details: {
        ok: !partial && !omittedStreamPages,
        action: params.action,
        target,
        searched: active.map((s) => describe(s)),
        ran: runs.map((r) => r.source.label),
      },
    };
  };
}
