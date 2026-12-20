import { parseEs3 } from "./es3.ts";

type SearchParams = { query?: string; field?: string; value?: string | number | boolean | null };
type Hit = { line: number; column: number };

function literalPattern(query: string) {
  // Only forward slashes can have two spellings. Keep the source intact for columns.
  const parts = query.split(/\\?\//).map(part => part.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"));
  return new RegExp(parts.join("\\\\?/"), "iu");
}

export function searchText(text: string, params: SearchParams, limit: number) {
  const lines = text.split(/\r\n?|\n/);
  const hits: Hit[] = [];
  if (params.query !== undefined) {
    const pattern = literalPattern(params.query);
    for (let i = 0; i < lines.length && hits.length < limit; i++) {
      const column = lines[i].search(pattern);
      if (column >= 0) hits.push({ line: i + 1, column });
    }
    return { lines, hits, complete: true };
  }

  // Capture every property before ES3 materializes duplicate keys as a single entry.
  const offsets: number[] = [];
  const expected = params.value;
  const parsed = parseEs3(text, undefined, undefined, undefined, true, undefined, (key, offset, start, end, value) => {
    if (key !== params.field) return;
    if (expected !== undefined) {
      // ES3 exposes some numeric IDs as strings and NaN vector components as null.
      if (typeof expected === "number") {
        if (text[start] === '"' || Number(text.slice(start, end)) !== expected) return;
        if (Number.isInteger(expected) && !Number.isSafeInteger(expected)) {
          const raw = text.slice(start, end);
          if (/^-?\d+$/.test(raw) && BigInt(raw) !== BigInt(expected)) return;
        }
      } else if (expected === null) {
        if (!text.startsWith("null", start)) return;
      } else if (value !== expected || (typeof expected === "string" && text[start] !== '"')) return;
    }
    offsets.push(offset);
  });
  if (!parsed) return { lines, hits, complete: false };

  // A nested property is parsed before its parent. Restore source order and
  // advance over line endings once, counting CRLF as one break.
  offsets.sort((a, b) => a - b);
  let line = 1;
  let start = 0;
  for (const offset of offsets) {
    if (hits.length >= limit) break;
    while (offset >= start + lines[line - 1].length) {
      start += lines[line - 1].length;
      start += text.startsWith("\r\n", start) ? 2 : 1;
      line++;
    }
    if (hits.at(-1)?.line !== line) hits.push({ line, column: offset - start });
  }
  return { lines, hits, complete: true };
}
