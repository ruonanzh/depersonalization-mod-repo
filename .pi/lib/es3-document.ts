import { isUtf8 } from "node:buffer";
import { es3ReadMode, parseCompatibleEs3, parseEs3, quoteEs3String, readEs3Int32, type Es3PropertyRanges } from "./es3.ts";

import { hasComponentHeader, roomSections } from "./room-design.ts";
import { sceneReferences, syncSceneCopies } from "./es3-objects.ts";

type RecordData = Record<string, any>;

// A table scan can encounter unfinished records. Callers still require a unique
// readable record for each requested ID before planning any writes.
export function indexedEs3(bytes: Buffer) {
  if (!isUtf8(bytes)) return;
  const source = bytes.toString("utf8");
  try {
    return { source, document: es3Document(source, true) };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("INVALID_ES3:")) return undefined;
    throw error;
  }
}

// Unchanged subtrees keep their original ES3 spelling, including unquoted Int64s,
// integer dictionary keys, vector NaNs and sprite enum encodings.
export function es3Document(source: string, editable = false) {
  const ranges = new WeakMap<object, [number, number]>();
  const fields: Es3PropertyRanges | undefined = editable ? new WeakMap() : undefined;
  const originals = new WeakMap<object, RecordData>();
  const fragments = new WeakMap<object, string>();
  function readFragment(text: string): RecordData {
    const record = parseCompatibleEs3(text, undefined, ranges, fields);
    if (!record) throw new Error("INVALID_ES3: Cannot read the imported record.");
    function mark(value: unknown) {
      if (!value || typeof value !== "object") return;
      fragments.set(value, text);
      Object.values(value).forEach(mark);
    }
    mark(record);
    return record;
  }
  const data: RecordData | undefined = parseCompatibleEs3(source, undefined, ranges, fields);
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
  // Rebuild only changed paths so cached source spans cannot hide a misplaced header.
  function orderNode(node: RecordData): RecordData {
    if (!node || typeof node !== "object") return node;
    let next = node;
    for (const key of ["components", "children"]) {
      const items = node[key];
      if (!Array.isArray(items)) continue;
      const ordered = items.map((item) => {
        if (key === "children") return orderNode(item);
        if (!item || typeof item !== "object" || !("__type" in item) || !("_ES3Ref" in item)) return item;
        if (hasComponentHeader(item) && (!("goID" in item) || Object.keys(item)[2] === "goID")) return item;
        const { __type, _ES3Ref, goID, ...data } = item;
        const component = { __type, _ES3Ref, ...("goID" in item ? { goID } : {}), ...data };
        originals.set(component, originals.get(item) ?? item);
        return component;
      });
      if (ordered.some((item, i) => item !== items[i])) next = revise(next, { [key]: ordered });
    }
    return next;
  }

  function syncCopies(text: string) {
    return fields ? syncSceneCopies(source, sceneReferences(data!), fields, text) : text;
  }
  function encodeDocument(value: any): string {
    for (const key of [...roomSections, "SceneTemplate"]) {
      const section = value?.[key];
      if (!section?.value) continue;
      const root = orderNode(section.value);
      if (root !== section.value) value = revise(value, { [key]: revise(section, { value: root }) });
    }
    // A reused wrapper or map can bypass encodeField. Normalize only the key
    // tokens, preserving raw IDs, enum encodings and unrelated string keys.
    const text = encode(value);
    if ([...roomSections, "SceneTemplate"].some(key => value?.[key]?.value)) return syncCopies(text);
    if (!value?.ResourceReferenceConfigure?.value?.ResourceMap) return text;
    const parts: string[] = [];
    let offset = 0;
    const mode = es3ReadMode(text);
    if (mode === undefined) throw new Error("INVALID_ES3: Cannot read the source record.");
    const parsed = parseEs3(text, undefined, undefined, undefined, mode, (key, start, end) => {
      const number = readEs3Int32(key);
      if (!number.ok) throw new Error("ASSET_REGISTRY_INVALID: ResourceMap keys must be Int32 values.");
      if (text.slice(start, end) === key) return;
      parts.push(text.slice(offset, start), String(number.value));
      offset = end;
    });
    if (!parsed) throw new Error("INVALID_ES3: Cannot read the source record.");
    return parts.length ? parts.join("") + text.slice(offset) : text;
  }
  return { data, encode: encodeDocument, syncCopies, ranges, fields, revise, reviseArray, readFragment };
}
