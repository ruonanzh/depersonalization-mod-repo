import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { readEs3Int32 } from "./es3";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;
type Kind = "trait" | "buff";
type Editable = { property: string; owner?: string; format: "text" | "boolean" | "duration" };
const tables = {
  trait: { table: "Trait", type: "MOD.TraitData", keys: {
    name: { property: "Localization_Name", format: "text" }, description: { property: "Localization_Des", format: "text" },
    canCreate: { property: "IsCanCreateGet", format: "boolean" },
    createDescription: { owner: "CreateEvent", property: "Localization_Functin", format: "text" },
    wakeDescription: { owner: "WakeEvent", property: "Localization_Functin", format: "text" },
    sleepDescription: { owner: "SleepyEvent", property: "Localization_Functin", format: "text" },
  } },
  buff: { table: "Buff", type: "MOD.BuffTableData", keys: {
    name: { property: "Name", format: "text" }, description: { property: "Des", format: "text" },
    duration: { property: "Duration", format: "duration" }, deathClear: { property: "IsDeathClear", format: "boolean" },
  } },
} as const satisfies Record<Kind, { table: string; type: string; keys: Record<string, Editable> }>;
const fieldPattern = /^(trait|buff)\.(0|[1-9]\d{0,9})\.(name|description|canCreate|duration|deathClear|createDescription|wakeDescription|sleepDescription)$/;

export function isTraitField(field: unknown) {
  return typeof field === "string" && /^(?:trait|buff)\./.test(field);
}

function configRecord(document: Document, kind: Kind) {
  const data = object(document.data.Data), record = object(data?.value);
  return isGameType(record?.__type ?? data?.__type, tables[kind].type) ? record : undefined;
}

function fieldOwner(record: Row, binding: Editable) {
  return binding.owner ? object(record[binding.owner]) : record;
}

function currentValue(record: Row, binding: Editable): string | undefined {
  const { property, format } = binding;
  const current = fieldOwner(record, binding)?.[property];
  if (format === "boolean") return typeof current === "boolean" ? String(current) : undefined;
  if (format === "duration") return typeof current === "number" && Number.isInteger(current) ? String(current) : undefined;
  const slot = object(current);
  if (slot && !slot.Characteristic && (!binding.owner || !slot.SheetKey) && (slot.InputText == null || typeof slot.InputText === "string"))
    return slot.InputText ?? "";
}

export function traitDefinitions(source: string, kind: Kind) {
  const record = configRecord(es3Document(source), kind);
  const id = record?.Id;
  if (!record || typeof id !== "number" || !Number.isInteger(id) || id < 0 || id > 2147483647)
    throw new Error(`TRAIT_RECORD_INVALID: Expected ${tables[kind].type} with an Int32 Id.`);
  const fields = Object.entries(tables[kind].keys).flatMap(([key, definition]) => {
    const value = currentValue(record, definition);
    return value === undefined ? [] : [{ field: `${kind}.${id}.${key}`, value, format: definition.format }];
  });
  return { id, record, fields };
}

export async function planTraitFields(parent: string, paths: Set<string>, request: ProfileFieldChange[]) {
  if (!Array.isArray(request) || !request.length || request.length > 32)
    throw new Error("TRAIT_FIELDS_INVALID: Provide between 1 and 32 trait or status edits.");
  const root = join(parent, PROJECT_NAME);
  const groups = new Map<Kind, Map<number, { change: ProfileFieldChange; binding: Editable }[]>>();
  const seen = new Set<string>();
  for (const change of request) {
    const [, prefix, recordId, key] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    const kind = prefix as Kind | undefined;
    const id = Number(recordId);
    const binding = kind && (tables[kind].keys as Record<string, Editable>)[key];
    if (!kind || !Number.isInteger(id) || id > 2147483647 || !binding || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("TRAIT_FIELDS_INVALID: Use unique supported trait or status field bindings and valid values.");
    const value = change.newValue;
    if (binding.format === "boolean" && value !== "true" && value !== "false")
      throw new Error(`TRAIT_FIELD_INVALID: ${change.field} requires true or false.`);
    if (binding.format === "duration") {
      const duration = readEs3Int32(value);
      if (!duration.ok || duration.value < 0 || String(duration.value) !== value)
        throw new Error(`TRAIT_FIELD_INVALID: ${change.field} requires a non-negative Int32 value.`);
    }
    seen.add(change.field);
    const table = groups.get(kind) ?? new Map();
    const group = table.get(id) ?? [];
    group.push({ change, binding });
    table.set(id, group);
    groups.set(kind, table);
  }

  const writes: Write[] = [], workbookChecks: { file: string; rows: string[][] }[] = [];
  const changes: { field: string; after: string }[] = [];
  for (const [kind, edits] of groups) {
    const { table } = tables[kind];
    const prefix = `${configDir}/Game/${table}/`;
    const found = new Set<number>();
    const localization = localizedPageWorkbooks(root, paths, kind);
    for (const path of paths) {
      if (!path.startsWith(prefix) || !/^[^/]+\.txt$/.test(path.slice(prefix.length))) continue;
      const file = join(root, path);
      const previous = await readFile(file);
      const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
      const document = es3Document(source, true);
      const record = configRecord(document, kind);
      if (!record || typeof record.Id !== "number" || !edits.has(record.Id)) continue;
      const id = record.Id;
      if (found.has(id)) throw new Error(`TRAIT_RECORD_INVALID: Cannot identify a unique ${table} record ${id}.`);
      found.add(id);
      const patches: { start: number; end: number; value: string }[] = [];
      const fields = edits.get(id)!;
      for (const { change, binding } of fields) {
        const { field, expectedValue, newValue } = change;
        const before = currentValue(record, binding);
        const owner = fieldOwner(record, binding);
        const span = owner && document.fields?.get(owner)?.get(binding.property);
        if (before === undefined || !span) throw new Error(`TRAIT_FIELD_NOT_FOUND: ${field}.`);
        if (before !== expectedValue) throw new Error(`TRAIT_FIELD_CONFLICT: ${field} now contains ${JSON.stringify(before)}.`);
        changes.push({ field, after: newValue });
        if (before === newValue) continue;
        let value = newValue;
        if (binding.format === "text") {
          const slot = object(owner?.[binding.property])!;
          const workbook = `${configDir}/GameModules/Localization_${table}_${id}.xlsx`;
          const TarKey = await localization.add(workbook, field, before, newValue, slot.TarKey);
          value = document.encode(document.revise(slot, { InputText: newValue, TarKey }));
        }
        patches.push({ start: span[0], end: span[1], value });
      }
      if (!patches.length) continue;
      const output = patches.sort((a, b) => b.start - a.start).reduce((text, patch) =>
        text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
      const saved = configRecord(es3Document(output), kind);
      if (!saved || saved.Id !== id || fields.some(({ change, binding }) => currentValue(saved, binding) !== change.newValue))
        throw new Error(`TRAIT_FIELDS_INVALID: Cannot read back ${table} ${id}.`);
      writes.push({ file, previous, bytes: Buffer.from(output) });
    }
    for (const id of edits.keys()) if (!found.has(id)) throw new Error(`TRAIT_RECORD_NOT_FOUND: ${table} ${id}.`);
    const localized = await localization.plan();
    writes.push(...localized.writes);
    workbookChecks.push(...localized.workbookChecks);
  }
  return { changes, writes, overrides: [], workbookChecks };
}
