import { basename, dirname } from "node:path";
import { truncate } from "./decompile.ts";
import { boundResult, INSPECT_BYTES, pageLine } from "./inspection-results.ts";
import type { ApiHost, ApiSource } from "./host.ts";
import type { InspectorFields, InspectorResult, InspectorStatus } from "./structured.ts";

export interface Query {
  dll?: string;
  action: string;
  target?: string;
  member?: string;
  targetDll?: string;
  access?: string;
  offset?: number;
  limit?: number;
}

interface Scope {
  repoRoot: string;
  resolverRoot?: string;
  resolverDirectories?: string[];
  probeDll: string;
  dotnet: string;
  active: ApiSource[];
  definitions: ApiSource[];
  requested: number;
  definitionCount: number;
  notes: string[];
  describe: (s: ApiSource) => string;
}

interface RelationRow {
  text: string;
  sites: number;
  positionsStart?: number;
  positionsLength?: number;
  data?: Record<string, string | number>;
  ilOffsets?: number[];
}

interface PageRow {
  text: string;
  sites: number;
  startsGroup: boolean;
  fragment?: { start: number; end: number; total: number };
  signatureBudget?: number;
}

interface Scan {
  relation?: string;
  code: 0 | 2 | 3 | 5 | 6;
  typeFound: boolean;
  definitionFiles: string[];
  incompleteIl: boolean;
  ambiguousName?: boolean;
  headers: string[];
  errors: string[];
  hits: { file: string; rows: RelationRow[] }[];
}

/** Use fixed chunks for a query so the cursor remains valid when the limit changes. */
function* pageRows(row: RelationRow, budget: number): Generator<PageRow> {
  if (Buffer.byteLength(row.text) <= budget) {
    yield { ...row, startsGroup: true };
    return;
  }
  const start = row.positionsStart ?? 0;
  const length = row.positionsLength ?? 0;
  if (!length) {
    yield { ...row, text: truncate(row.text, Infinity, budget), startsGroup: true };
    return;
  }
  const prefix = row.text.slice(0, start).replace(/ count=\d+ $/, "");
  const suffix = row.text.slice(start + length);
  const positions = row.text.slice(start, start + length);
  const separator = positions.includes(", ") ? ", " : ",";
  const tokens = positions.split(separator);
  const frame = ` count=${tokens.length}  [sites ${tokens.length}-${tokens.length} of ${tokens.length}]`;
  const widestPosition = tokens.reduce((width, token) => Math.max(width, Buffer.byteLength(token)), 0);
  const descriptionBytes = Math.min(Math.floor(budget / 2), budget - Buffer.byteLength(frame) - widestPosition);
  const clipSignature = (text: string, max: number) => truncate(text, Infinity, max).replace(/\n(?=\.\.\. \(output truncated)/, " ");
  const before = clipSignature(prefix, Math.max(Math.floor(descriptionBytes / 2), descriptionBytes - Buffer.byteLength(suffix)));
  const after = clipSignature(suffix, descriptionBytes - Buffer.byteLength(before));
  const capacity = budget - Buffer.byteLength(before + frame + after);
  let first = 0;
  while (first < tokens.length) {
    let end = first;
    let used = 0;
    while (end < tokens.length) {
      const bytes = Buffer.byteLength(tokens[end]) + (end === first ? 0 : separator.length);
      if (used + bytes > capacity) break;
      used += bytes;
      end++;
    }
    if (end === first) throw new Error("API_PROBE_FAILED: An IL position exceeded the output budget.");
    const sites = end - first;
    const text = `${before} count=${sites} ${tokens.slice(first, end).join(separator)}${after} [sites ${first + 1}-${end} of ${tokens.length}]`;
    yield { text, sites, startsGroup: first === 0, fragment: { start: first + 1, end, total: tokens.length },
      signatureBudget: Buffer.byteLength(before + after) };
    first = end;
  }
}

// A relation may need to clip its signatures to make room for every IL site.
function clipFields(data: Record<string, string | number>, budget: number) {
  const caller = typeof data.caller === "string" ? data.caller : "";
  const target = typeof data.target === "string" ? data.target : "";
  const kinds = typeof data.kind === "string" ? Buffer.byteLength(data.kind) : 0;
  const available = Math.max(0, budget - kinds);
  const callerBytes = Math.max(Math.floor(available / 2), available - Buffer.byteLength(target));
  if (Buffer.byteLength(caller + target) <= available) return data;
  const clipped = truncate(caller, Infinity, callerBytes);
  return { ...data, caller: clipped, target: truncate(target, Infinity, available - Buffer.byteLength(clipped)), truncated: true };
}

export function validateRelationArgs(q: Query, groupLabels: string[]): void {
  if (q.action !== "references" && q.action !== "derived" && q.targetDll !== undefined) {
    throw new Error("INVALID_ARGS: targetDll is only valid for action=references or derived.");
  }
  if (q.action !== "references" && q.access !== undefined) {
    throw new Error("INVALID_ARGS: access is only valid for action=references.");
  }
  if (!["references", "callees", "derived"].includes(q.action)) return;
  if ((q.action !== "derived" || q.member !== undefined) && (typeof q.member !== "string" || !q.member.trim())) {
    throw new Error(`INVALID_ARGS: action=${q.action} requires a non-empty member.`);
  }
  // Check separators and whitespace outside generic argument lists.
  let path = "";
  let depth = 0;
  for (const char of q.target?.trim() ?? "") {
    if (char === "<") {
      if (depth++ === 0) path += "<>";
    } else if (char === ">") {
      if (--depth < 0) break;
    } else if (depth === 0) {
      path += char;
    }
  }
  if (depth !== 0 || !/^[^.+\s]+(?:[.+][^.+\s]+)*$/.test(path)) {
    throw new Error(`INVALID_ARGS: action=${q.action} requires a fully qualified declaring type name.`);
  }
  if (q.targetDll !== undefined) {
    const dll = typeof q.targetDll === "string" ? q.targetDll.trim().toLowerCase().replace(/\.dll$/, "") : "";
    if (!dll || groupLabels.includes(dll) || /[,\\/:*?\0\r\n]/.test(q.targetDll)) {
      throw new Error("INVALID_ARGS: targetDll must be an exact assembly name.");
    }
  }
  if (q.access !== undefined && !["all", "call", "read", "write", "address", "method_ref"].includes(q.access)) {
    throw new Error("INVALID_ARGS: access must be all, call, read, write, address, or method_ref.");
  }
}

export async function inspectRelations(q: Query & { target: string }, scope: Scope, host: ApiHost) {
  const { active, requested, describe, notes, definitions, dotnet, repoRoot, probeDll } = scope;
  const member = q.member?.trim();
  const name = member ? q.target + "." + member : q.target;
  const access = q.access ?? "all";
  const reply = (lines: string[], ok = true, extra: Record<string, unknown> = {},
    status: InspectorStatus = ok ? "PASS" : "FAIL", result: InspectorFields = {}) => {
    const text = boundResult(lines.join("\n"));
    return {
      content: [{ type: "text" as const, text }],
      details: { ok, action: q.action, target: q.target, member, ...(q.action === "references" ? { access } : {}), ...extra },
      structuredContent: {
        status, action: q.action, target: q.target, ...(member ? { member } : {}),
        ...(q.action === "references" ? { access } : {}),
        ...(result.page ? {} : { message: text }),
        ...result,
      } satisfies InspectorResult,
    };
  };
  const unavailable = () => reply([
    `FAIL: Cannot inspect the target assembly "${q.targetDll}".`,
    host.missingTargetHint,
  ], false, { reason: "NO_TARGET_SOURCE" }, "FAIL", {
    reason: "NO_TARGET_SOURCE", scanned: [], requested, definitions: [],
  });
  if (!definitions.length) return unavailable();

  // Resolve both lists from mod-repo.json. A single scan shares one definition and one page across roots.
  const args = [
    probeDll, "--managed", scope.resolverRoot ?? active[0].root, "--action", q.action,
    "--target", q.target,
    "--dll", JSON.stringify(active.map(s => s.dllPath)),
  ];
  if (member) args.push("--member", member);
  if (q.action !== "references" && scope.resolverDirectories?.length)
    args.push("--resolver-dirs", JSON.stringify(scope.resolverDirectories));
  if (q.action === "references") args.push("--access", access);
  if (q.action !== "callees") args.push("--target-dll", JSON.stringify(definitions.map(s => s.dllPath)));
  let scan: Scan;
  try {
    const result = await host.runAsync(dotnet, args, {
      cwd: repoRoot, env: { ...process.env, DOTNET_ROOT: dirname(dotnet), CSHARP_GAME_INSPECTOR_TYPE_INFO: "1" },
      timeoutMs: 180_000,
    });
    scan = JSON.parse(result.stdout.trim());
  } catch (error) {
    throw new Error("API_PROBE_FAILED: " + (error as Error).message);
  }
  if (scan.code === 2) throw new Error(`INVALID_ARGS: access "${access}" is not valid for the selected member.`);
  if (q.targetDll && !scan.definitionFiles.length) return unavailable();

  const checked = new Set(scan.hits.map(hit => hit.file));
  const read = active.filter(s => checked.has(s.dllPath));
  const missing = requested > active.length || scope.definitionCount > definitions.length;
  const partial = missing || scan.errors.length > 0;
  const coverage = {
    scanned: read.map(s => s.assembly), requested,
    definitions: definitions.filter(s => scan.definitionFiles.includes(s.dllPath)).map(s => s.assembly),
    definitionsRequested: scope.definitionCount,
    ...(partial ? { failures: [...new Set([...(missing ? notes : []), ...scan.errors])]
      .slice(0, 100).map(error => truncate(error, Infinity, 512)) } : {}),
  };
  const lines: string[] = [];
  const footer: string[] = [];
  if (partial) {
    // A definition miss stops before scanning callers. A scanned DLL with zero hits still has a hit record.
    const reportDefinitions = !q.targetDll && scan.definitionFiles.length < scope.definitionCount
      && (!scan.hits.length || read.length === requested);
    const resolved = reportDefinitions ? definitions.filter(s => scan.definitionFiles.includes(s.dllPath)) : read;
    const expected = reportDefinitions ? scope.definitionCount : requested;
    if (resolved.length < expected) {
      lines.push(`PARTIAL: Read ${resolved.length} of ${expected} assemblies.`, "Read: " + resolved.map(describe).join(", "));
    }
    if (!lines.length || scan.incompleteIl) lines.push(q.action === "derived"
      ? "PARTIAL: Some inheritance relationships could not be inspected."
      : "PARTIAL: Some method bodies or member references could not be inspected.");
    const errors = [...(missing ? notes : []), ...scan.errors];
    lines.push(...new Set(errors.map(e => "Failed: " + e.replace(/^NOTE: /, ""))));
    if (q.action === "references") {
      if (scan.incompleteIl) lines.push("The reported references are valid for the instructions inspected successfully.",
        "Uninspected method bodies may contain additional references.");
      lines.push("The reported references are valid for the assemblies read successfully.", "The unchecked assemblies may contain additional references.",
        "Do not conclude that the member is absent, unique, or safe to reuse.");
    }
    footer.push("NEXT: Report the available results and the coverage limitations. Retry only if complete coverage is required.");
  }
  if (scan.code === 6) {
    if (scan.ambiguousName) {
      return reply([...lines, `WARN: Ambiguous type "${q.target}".`,
        ...scan.headers.map(h => h.replace(/^# /, "")), "NEXT: Specify the fully qualified type name.", ...footer], false, {}, partial ? "PARTIAL" : "WARN", coverage);
    }
    return reply([...lines, `WARN: Multiple assemblies define "${q.target}".`,
      ...scan.headers.map(h => h.replace(/^# /, "")), q.action === "callees"
        ? "NEXT: Specify dll to select the declaring assembly." : "Specify targetDll to select the declaring assembly.", ...footer], false, {}, partial ? "PARTIAL" : "WARN", coverage);
  }
  if (!scan.hits.length) {
    if (!partial) {
      const where = definitions.map(describe).join(", ");
      lines.push(scan.typeFound ? `WARN: Member "${member}" was not found on "${q.target}" in ${where}.`
        : `WARN: Type "${q.target}" was not found in ${where}.`);
    }
    return reply([...lines, ...footer], !partial, {}, partial ? "PARTIAL" : "WARN", coverage);
  }

  const total = scan.hits.reduce((sum, h) => sum + h.rows.length, 0);
  if (!partial) {
    if (scan.relation) lines.push(`PASS: ${scan.relation} of "${name}".`);
    else lines.push(total ? `PASS: Static references for "${name}".` : `PASS: 0 static references for "${name}".`);
  }
  lines.push(...scan.headers.map(h => h.replace(/^# /, "")));
  const scanned = "Scanned: " + read.map(s => basename(s.dllPath)).join(", ");
  if (q.action === "callees") footer.unshift("NOTE: Static call targets only. Runtime dispatch, reflection and indirect calls may differ.");
  if (q.action === "references") footer.unshift(total || partial
    ? "NOTE: Static references only. Reflection, dynamic dispatch, and indirect calls may be missed."
    : "NOTE: Zero static references do not prove that the member is unused. Reflection, dynamic dispatch, and indirect calls may be missed.");

  // Bound unusually large diagnostics once, independently of the requested page.
  const header = [
    truncate(lines.join("\n"), Infinity, INSPECT_BYTES / 4),
    truncate(scanned, Infinity, INSPECT_BYTES / 8),
  ].join("\n");
  const offset = q.offset ?? 0;
  const limit = q.limit ?? 400;
  let skip = offset, returned = 0, sites = 0, fragments = 0, consumed = 0;
  const body: string[] = [];
  const rows: NonNullable<InspectorResult["rows"]> = [];
  let group = 0;
  const siteCount = scan.hits.reduce((sum, hit) => sum + hit.rows.reduce((count, row) => count + row.sites, 0), 0);
  const maximumPosition = total + siteCount;
  const maxPage = pageLine({
    returned: total, offset: Math.max(1000, maximumPosition), next_offset: Math.max(1000, maximumPosition), total,
    ...(q.action === "derived" ? {} : { sites_returned: siteCount, fragments_returned: siteCount }),
  });
  const fixedBytes = Buffer.byteLength([header, maxPage, ...footer].join("\n"));
  let bodyBytes = 0;
  let hasMore = false;
  const fields = (next_offset: number | null) => ({ returned, offset, next_offset, total,
    ...(q.action === "derived" ? {} : { sites_returned: sites }),
    ...(fragments ? { fragments_returned: fragments } : {}) });
  page: for (const hit of scan.hits) {
    const source = read.find(s => s.dllPath === hit.file)!;
    let label = q.action === "derived" ? "" : truncate("[" + describe(source) + "]", 1, INSPECT_BYTES / 8);
    const rowBudget = INSPECT_BYTES - fixedBytes - 1 - (label ? Buffer.byteLength(label) + 1 : 0);
    for (const row of hit.rows) {
      const groupIndex = group++;
      for (const piece of pageRows(row, rowBudget)) {
        if (skip > 0) {
          skip--;
          continue;
        }
        const size = Buffer.byteLength(piece.text) + 1 + (label ? Buffer.byteLength(label) + 1 : 0);
        if (consumed >= limit || fixedBytes + bodyBytes + size > INSPECT_BYTES) {
          hasMore = true;
          break page;
        }
        if (label) body.push(label);
        label = "";
        body.push(piece.text);
        const fragment = piece.fragment;
        const data = piece.text === row.text ? row.data
          : fragment && row.data ? clipFields(row.data, piece.signatureBudget ?? 0)
          : undefined;
        const ilOffsets = row.ilOffsets && (fragment
          ? row.ilOffsets.slice(fragment.start - 1, fragment.end)
          : row.ilOffsets);
        rows.push({
          dll: source.assembly,
          group: groupIndex,
          ...(data ?? { text: piece.text, ...(piece.text !== row.text ? { truncated: true } : {}) }),
          ...(q.action !== "derived" ? { sites: piece.sites } : {}),
          ...(ilOffsets ? { ilOffsets } : {}),
          ...(fragment ? { fragment } : {}),
        });
        bodyBytes += size;
        consumed++;
        if (piece.startsGroup) returned++;
        if (piece.fragment) fragments++;
        sites += piece.sites;
      }
    }
  }
  const page = fields(hasMore ? offset + consumed : null);
  return reply([header, pageLine(page), ...body, ...footer], !partial, {
    scanned: read.map(describe), ...page,
  }, partial ? "PARTIAL" : "PASS", {
    ...coverage, rows, page,
    ...(partial ? { message: boundResult([lines[0], ...footer].join("\n")) } : {}),
  });
}
