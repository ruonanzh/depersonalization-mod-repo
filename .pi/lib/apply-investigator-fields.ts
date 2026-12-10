import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Write } from "./copy-room";
import { fieldText, parseEs3, quoteEs3String, readEs3Int32, type Es3PropertyRanges } from "./es3";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

type Change = { field: string; expectedValue: string; newValue: string };
type Field = "name" | "portrait" | "model";
type Resource = { type: number } | "named-model";
const binding = /^investigator\.(0|[1-9][0-9]{0,9})\.(name|portrait|model)$/;
const legacyLists: Record<number, string> = { 1001: "HeadIconResUnitDatas", 10002: "RoleModelUnitDatas" };

async function readConfig(file: string) {
  try {
    return parseEs3(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function registeredResource(roots: string[], type: number, key: string) {
  for (const root of roots) {
    const contents = await readConfig(join(root, "InternalConfigure.txt"));
    const registry = object(object(contents?.ResourceReferenceConfigure)?.value);
    const map = object(registry?.ResourceMap);
    const list = map && Object.keys(map).length ? map[type] : registry?.[legacyLists[type]];
    if (Array.isArray(list) && list.some(entry => object(entry)?.Key === key && typeof object(entry)?.Path === "string"))
      return true;
  }
  return false;
}

async function registeredModel(roots: string[], key: string) {
  for (const root of roots) {
    const table = join(root, "Game", "RoleModel");
    let filenames: string[];
    try {
      filenames = (await readdir(table, { withFileTypes: true })).filter(entry => entry.isFile() && entry.name.endsWith(".txt"))
        .map(entry => entry.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      continue;
    }
    const preferred = `${key}.txt`;
    filenames.sort((left, right) => Number(right === preferred) - Number(left === preferred));
    for (const filename of filenames) {
      const data = await readConfig(join(table, filename));
      if (object(object(data?.Data)?.value)?.ModelName === key) return true;
    }
  }
  return false;
}

function record(source: string, index: string) {
  const ranges: Es3PropertyRanges = new WeakMap();
  const document = parseEs3(source, undefined, undefined, ranges);
  const data = object(object(document?.Data)?.value);
  const parsed = readEs3Int32(data ? fieldText(source, ranges)(data, "Index") ?? "" : "");
  if (!data || data.__type !== "CharacterCreationData,Assembly-CSharp" || !parsed.ok || parsed.value !== Number(index))
    throw new Error(`INVALID_INVESTIGATOR_RECORD: The ES3 Index or record type does not match ${index}.`);
  return { data, ranges };
}

function slot(data: Record<string, unknown>, field: Field, fieldId: string) {
  if (field === "name") return { source: data, key: "Name" };
  if (field === "model" && typeof data.RoleModelName === "string" && data.RoleModelName !== "")
    return { source: data, key: "RoleModelName", resource: "named-model" as const };
  const property = field === "portrait" ? "HeadIconReferenece" : "RoleModelReference";
  const source = object(data[property]);
  if (!source || !Number.isInteger(source.ReferenceType))
    throw new Error(`INVESTIGATOR_FIELD_MISSING: ${fieldId} needs an existing ${property} reference.`);
  return { source, key: "Key", resource: { type: source.ReferenceType as number } };
}

export async function planInvestigatorFields(parent: string, paths: Set<string>, request: Change[], gameAssets?: string) {
  if (!Array.isArray(request) || !request.length || request.length > 32)
    throw new Error("INVALID_INVESTIGATOR_FIELDS: Provide between 1 and 32 investigator field changes.");
  const project = join(parent, PROJECT_NAME);
  const roots = [join(project, configDir), ...(gameAssets ? [gameAssets] : [])];
  const grouped = new Map<string, { field: Field; change: Change }[]>();
  const seen = new Set<string>();
  for (const change of request) {
    const [, index, field] = binding.exec(change?.field) ?? [];
    if (!index || Number(index) > 2147483647 || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" ||
        !change.newValue.isWellFormed() || /[\x00-\x1f]/.test(change.newValue))
      throw new Error("INVALID_INVESTIGATOR_FIELDS: Use unique investigator field IDs and valid text.");
    seen.add(change.field);
    const fields = grouped.get(index) ?? [];
    fields.push({ field: field as Field, change });
    grouped.set(index, fields);
  }

  const writes: Write[] = [];
  const changes: { field: string; after: string }[] = [];
  for (const [index, fields] of grouped) {
    const relativePath = `${configDir}/Game/CharacterCreation/${index}.txt`;
    if (!paths.has(relativePath)) throw new Error(`INVESTIGATOR_RECORD_NOT_FOUND: No bound-project investigator record for ${index}.`);
    const file = join(project, relativePath);
    const previous = await readFile(file);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const { data, ranges } = record(text, index);
    const replacements: { start: number; end: number; value: string }[] = [];
    for (const { field, change } of fields) {
      const target = slot(data, field, change.field);
      const value = target.source[target.key];
      const span = ranges.get(target.source)?.get(target.key);
      if (!span || (value !== null && typeof value !== "string"))
        throw new Error(`INVESTIGATOR_FIELD_MISSING: Cannot locate text for ${change.field}.`);
      const before = value ?? "";
      if (before !== change.expectedValue)
        throw new Error(`INVESTIGATOR_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(before)}.`);
      if (before !== change.newValue) {
        const asset: Resource | undefined = target.resource;
        if (asset) {
          const found = change.newValue && (asset === "named-model" ? await registeredModel(roots, change.newValue) :
            await registeredResource(roots, asset.type, change.newValue));
          if (!found) throw new Error(`INVESTIGATOR_RESOURCE_NOT_FOUND: ${change.field} cannot resolve ${JSON.stringify(change.newValue)}.`);
        }
        replacements.push({ start: span[0], end: span[1], value: quoteEs3String(change.newValue) });
      }
      changes.push({ field: change.field, after: change.newValue });
    }
    const next = replacements.sort((a, b) => b.start - a.start).reduce((source, patch) =>
      source.slice(0, patch.start) + patch.value + source.slice(patch.end), text);
    const candidate = record(next, index).data;
    for (const { field, change } of fields) {
      const target = slot(candidate, field, change.field);
      if ((target.source[target.key] ?? "") !== change.newValue)
        throw new Error(`INVESTIGATOR_VALIDATION_FAILED: Cannot round-trip ${change.field}.`);
    }
    const bytes = Buffer.from(next);
    if (!bytes.equals(previous)) writes.push({ file, bytes, previous });
  }
  return { changes, writes, overrides: [], workbookChecks: [] };
}
