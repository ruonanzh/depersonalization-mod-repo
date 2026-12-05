import { parseEs3, quoteEs3String } from "./es3.ts";

type RecordData = Record<string, any>;

// Unchanged subtrees keep their original ES3 spelling, including unquoted Int64s,
// integer dictionary keys, vector NaNs and sprite enum encodings.
export function es3Document(source: string) {
  const ranges = new WeakMap<object, [number, number]>();
  const data: RecordData | undefined = parseEs3(source, undefined, ranges);
  if (!data) throw new Error("INVALID_ES3: Cannot read the source record.");
  function encode(value: any, depth = 0, field?: string): string {
    if (value === null || typeof value !== "object")
      return typeof value === "string" ? quoteEs3String(value) : JSON.stringify(value);
    const span = ranges.get(value);
    if (span) return source.slice(...span);
    const array = Array.isArray(value);
    const entries = array
      ? value.map((v) => encode(v, depth + 1))
      : Object.entries(value)
          .filter(([, child]) => child !== undefined)
          .map(([key, child]) => {
            const property = field === "ResourceMap" && /^-?\d+$/.test(key) ? key : quoteEs3String(key);
            return property + ": " + encode(child, depth + 1, key);
          });
    const pad = "\t".repeat(depth);
    const body = entries.length ? "\n" + pad + "\t" + entries.join(",\n" + pad + "\t") + "\n" + pad : "";
    return (array ? "[" : "{") + body + (array ? "]" : "}");
  }
  return { data, encode, ranges };
}
