import { es3ReadMode, parseEs3 } from "./es3.ts";

// Decide before emitting callbacks. A failed first pass can already have
// produced matches. Without curly quotes the two grammars are identical.
function searchMode(text: string) {
  return /[“”]/.test(text) ? es3ReadMode(text) : true;
}

type SearchParams = { query?: string; field?: string; value?: string | number | boolean | null };
type Hit = { line: number; column: number; paths: string[] };
type Path = readonly (string | number)[];

function formatPath(path: Path) {
  return "$" + path.map(key => typeof key === "string" && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
    ? "." + key : "[" + JSON.stringify(key) + "]").join("");
}

function literalPattern(query: string) {
  // Only forward slashes can have two spellings. Keep the source intact for columns.
  const parts = query.split(/\\?\//).map(part => part.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"));
  return new RegExp(parts.join("\\\\?/"), "giu");
}

function literalHits(text: string, lines: string[], query: string, limit: number) {
  const hits: Hit[] = [];
  const indent = query.search(/\S/);
  if (indent < 0) return hits;
  const matches: { offset: number; hit: Hit; path?: string }[] = [];
  const pattern = literalPattern(query);
  let start = 0;
  for (let i = 0; i < lines.length && hits.length < limit; i++) {
    const line = lines[i];
    pattern.lastIndex = 0;
    let hit: Hit | undefined;
    for (let match; (match = pattern.exec(line));) {
      if (!hit) {
        hit = { line: i + 1, column: match.index, paths: [] };
        hits.push(hit);
      }
      matches.push({ offset: start + match.index + indent, hit });
    }
    start += line.length;
    start += text.startsWith("\r\n", start) ? 2 : 1;
  }
  if (!hits.length) return hits;

  // Children finish before their parent. The first span containing a match
  // identifies its most specific field, including array elements.
  function resolve(start: number, end: number, path: Path) {
    if (end <= matches[0].offset || start > matches[matches.length - 1].offset) return;
    let lo = 0, hi = matches.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (matches[mid].offset < start) lo = mid + 1;
      else hi = mid;
    }
    let formatted: string | undefined;
    let lastHit: Hit | undefined;
    for (let i = lo; i < matches.length && matches[i].offset < end; i++) {
      const match = matches[i];
      if (match.path !== undefined) continue;
      // A key and its value can both match. Collapse those, but retain repeated keys.
      formatted ??= formatPath(path);
      match.path = lastHit === match.hit ? "" : formatted;
      lastHit = match.hit;
    }
  }
  const mode = searchMode(text);
  if (mode === undefined) return hits;
  const parsed = parseEs3(text, undefined, undefined, undefined, mode, undefined,
    (_, keyStart, _start, end, _value, path) => resolve(keyStart, end, path), resolve);
  if (parsed) {
    for (const { hit, path } of matches) {
      if (path) hit.paths.push(path);
    }
  }
  return hits;
}

export function searchText(text: string, params: SearchParams, limit: number) {
  const lines = text.split(/\r\n?|\n/);
  if (params.query !== undefined) {
    return { lines, hits: literalHits(text, lines, params.query, limit), complete: true };
  }

  // Capture every property before ES3 materializes duplicate keys as a single entry.
  const hits: Hit[] = [];
  const offsets: { offset: number; path: string }[] = [];
  const expected = params.value;
  const mode = searchMode(text);
  if (mode === undefined) return { lines, hits, complete: false };
  const parsed = parseEs3(text, undefined, undefined, undefined, mode, undefined, (key, offset, start, end, value, path) => {
    if (key !== params.field) return;
    if (expected !== undefined) {
      // ES3 exposes some numeric IDs as strings and NaN vector components as null.
      const quoted = /["“”]/.test(text[start]);
      if (typeof expected === "number") {
        if (quoted || Number(text.slice(start, end)) !== expected) return;
        if (Number.isInteger(expected) && !Number.isSafeInteger(expected)) {
          const raw = text.slice(start, end);
          if (/^-?\d+$/.test(raw) && BigInt(raw) !== BigInt(expected)) return;
        }
      } else if (expected === null) {
        if (!text.startsWith("null", start)) return;
      } else if (value !== expected || (typeof expected === "string" && !quoted)) return;
    }
    offsets.push({ offset, path: formatPath(path) });
  });
  if (!parsed) return { lines, hits, complete: false };

  // A nested property is parsed before its parent. Restore source order and
  // advance over line endings once, counting CRLF as one break.
  offsets.sort((a, b) => a.offset - b.offset);
  let line = 1;
  let start = 0;
  for (const { offset, path } of offsets) {
    while (offset >= start + lines[line - 1].length) {
      start += lines[line - 1].length;
      start += text.startsWith("\r\n", start) ? 2 : 1;
      line++;
    }
    const last = hits.at(-1);
    if (last?.line === line) last.paths.push(path);
    else if (hits.length < limit) hits.push({ line, column: offset - start, paths: [path] });
    else break;
  }
  return { lines, hits, complete: true };
}
