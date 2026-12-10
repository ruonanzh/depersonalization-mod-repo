import { parseEs3, quoteEs3String, type Es3PropertyRanges } from "./es3.ts";

type RecordData = Record<string, any>;

// Unchanged subtrees keep their original ES3 spelling, including unquoted Int64s,
// integer dictionary keys, vector NaNs and sprite enum encodings.
export function es3Document(source: string, editable = false) {
  const ranges = new WeakMap<object, [number, number]>();
  const fields: Es3PropertyRanges | undefined = editable ? new WeakMap() : undefined;
  const originals = new WeakMap<object, RecordData>();
  const fragments = new WeakMap<object, string>();
  function readFragment(text: string): RecordData {
    const record = parseEs3(text, undefined, ranges, fields);
    if (!record) throw new Error("INVALID_ES3: Cannot read the imported record.");
    function mark(value: unknown) {
      if (!value || typeof value !== "object") return;
      fragments.set(value, text);
      Object.values(value).forEach(mark);
    }
    mark(record);
    return record;
  }
  const data: RecordData | undefined = parseEs3(source, undefined, ranges, fields);
  if (!data) throw new Error("INVALID_ES3: Cannot read the source record.");
  function encode(value: any, depth = 0, field?: string): string {
    if (value === null || typeof value !== "object")
      return typeof value === "string" ? quoteEs3String(value) : JSON.stringify(value);
    const span = ranges.get(value);
    if (span) return (fragments.get(value) ?? source).slice(...span);
    const array = Array.isArray(value);
    const original = originals.get(value);
    const originalText = original ? fragments.get(original) ?? source : source;
    function encodeField(key: string, child: unknown) {
      const field = original && Object.is(child, original[key]) && fields?.get(original)?.get(key);
      return field ? originalText.slice(field[0], field[1]) : encode(child, depth + 1, key);
    }
    const entries = array
      ? value.map((v, index) => encodeField(String(index), v))
      : Object.entries(value)
          .filter(([, child]) => child !== undefined)
          .map(([key, child]) => {
            const start = original && fields?.get(original)?.get(key)?.[2];
            const bare =
              /^-?\d+$/.test(key) &&
              (field === "ResourceMap" || (start !== undefined && /^[-0-9]$/.test(originalText[start])));
            return (bare ? key : quoteEs3String(key)) + ": " + encodeField(key, child);
          });
    const pad = "\t".repeat(depth);
    const body = entries.length ? "\n" + pad + "\t" + entries.join(",\n" + pad + "\t") + "\n" + pad : "";
    return (array ? "[" : "{") + body + (array ? "]" : "}");
  }
  function revise<T extends RecordData>(original: T, changed: Partial<T>): T {
    const next = { ...original, ...changed };
    originals.set(next, originals.get(original) ?? original);
    return next;
  }
  function reviseArray<T>(original: T[], next: T[]): T[] {
    originals.set(next, originals.get(original) ?? original);
    return next;
  }
  return { data, encode, ranges, fields, revise, reviseArray, readFragment };
}
