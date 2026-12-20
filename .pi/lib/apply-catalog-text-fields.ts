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

type Field = "name" | "description" | "effectDescription";
type TextProperties = Partial<Record<Field, string>>;
type Row = Record<string, unknown>;

const battle = { types: ["MOD.BattleSkillTableData"], id: "Id",
  properties: { name: "Name", description: "Description", effectDescription: "EffectDesc" } };
const tables = {
  BattleSkill: battle,
  MonsterBattleSkill: { ...battle, types: [...battle.types, "MOD.MonsterBattleSkillTableData"] },
  ExploreInitiativeSkill: { types: ["MOD.ExploreInitiativeSkillData"], id: "Id",
    properties: { name: "Name", description: "Des" } },
  MythicalItem: { types: ["MOD.MythicalItemData"], id: "Index",
    properties: { name: "Localization_Name", description: "Localization_Des", effectDescription: "Localization_Effct" } },
} satisfies Record<string, { types: string[]; id: string; properties: TextProperties }>;
type Table = keyof typeof tables;

const fieldPattern = /^catalogtext\/([^/]+)\/(0|-?[1-9][0-9]{0,9})\/(name|description|effectDescription)$/u;
const filePattern = new RegExp(`^${configDir}/Game/([^/]+)/[^/]+\\.txt$`, "u");

export function isCatalogTextField(field: unknown) {
  return typeof field === "string" && field.startsWith("catalogtext/");
}

export function isCatalogTextTable(table: string): table is Table {
  return Object.hasOwn(tables, table);
}

function recordIdentity(source: string, document: ReturnType<typeof es3Document>, table: Table) {
  const definition = tables[table];
  const data = object(document.data.Data);
  const record = object(data?.value);
  if (!record || !definition.types.some(type => isGameType(record.__type ?? data?.__type, type))) return undefined;
  const span = document.fields?.get(record)?.get(definition.id);
  if (!span) return undefined;
  const id = readEs3Int32(source.slice(span[0], span[1]));
  return id.ok ? { record, id: id.value } : undefined;
}

function textValue(slot: Row | undefined) {
  if (slot && !slot.SheetKey && !slot.Characteristic && (slot.InputText == null || typeof slot.InputText === "string"))
    return slot.InputText ?? "";
}

export function catalogTextFields(source: string, table: Table) {
  const identity = recordIdentity(source, es3Document(source, true), table);
  if (!identity) {
    const { types, id } = tables[table];
    throw new Error(`CATALOG_TEXT_RECORD_INVALID: Expected ${types.join(" or ")} in ${table} with an Int32 ${id}.`);
  }
  const { record, id } = identity;
  const fields = Object.entries(tables[table].properties).flatMap(([key, property]) => {
    const text = textValue(object(record[property]));
    return text === undefined ? [] : [{ field: `catalogtext/${table}/${id}/${key}`, property, text }];
  });
  return { table, id, fields };
}

export async function planCatalogTextFields(parent: string, paths: Set<string>, request: ProfileFieldChange[]) {
  const invalid = "CATALOG_TEXT_INVALID: Use 1-32 unique supported catalog text bindings and valid values.";
  if (!Array.isArray(request) || request.length < 1 || request.length > 32) throw new Error(invalid);
  const root = join(parent, PROJECT_NAME);
  const groups = new Map<string, { change: ProfileFieldChange; property: string }[]>();
  const involved = new Set<Table>();
  const seen = new Set<string>();
  for (const change of request) {
    const [, table, rawId, key] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!isCatalogTextTable(table) || !readEs3Int32(rawId).ok || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue)) throw new Error(invalid);
    const property = (tables[table].properties as TextProperties)[key as Field];
    if (!property) throw new Error(invalid);
    const group = `${table}/${rawId}`;
    const edits = groups.get(group) ?? [];
    edits.push({ change, property });
    groups.set(group, edits);
    involved.add(table);
    seen.add(change.field);
  }

  const found = new Set<string>(), writes: Write[] = [], changes: { field: string; after: string }[] = [];
  const localization = localizedPageWorkbooks(root, paths, "catalog-text");
  for (const path of paths) {
    const [, table] = filePattern.exec(path) ?? [];
    if (!isCatalogTextTable(table) || !involved.has(table)) continue;
    const file = join(root, path), previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true), identity = recordIdentity(source, document, table);
    if (!identity) continue;
    const { record, id } = identity;
    const group = `${table}/${id}`, edits = groups.get(group);
    if (!edits) continue;
    if (found.has(group)) throw new Error(`CATALOG_TEXT_RECORD_INVALID: Cannot identify a unique ${group}.`);
    found.add(group);

    const patches: { start: number; end: number; value: string }[] = [];
    const workbook = `${configDir}/GameModules/Localization_${table}_${id}.xlsx`;
    for (const { change, property } of edits) {
      const slot = object(record[property]);
      const text = textValue(slot);
      const span = document.fields?.get(record)?.get(property);
      if (!slot || text === undefined || !span) throw new Error(`CATALOG_TEXT_FIELD_NOT_FOUND: ${change.field}.`);
      if (text !== change.expectedValue)
        throw new Error(`CATALOG_TEXT_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(text)}.`);
      changes.push({ field: change.field, after: change.newValue });
      if (text === change.newValue) continue;
      const key = await localization.add(workbook, change.field, text, change.newValue, slot.TarKey);
      patches.push({ start: span[0], end: span[1], value: document.encode(document.revise(slot, { InputText: change.newValue, TarKey: key })) });
    }
    if (!patches.length) continue;
    const next = patches.sort((a, b) => b.start - a.start).reduce((source, { start, end, value }) =>
      source.slice(0, start) + value + source.slice(end), source);
    const updated = recordIdentity(next, es3Document(next, true), table);
    if (updated?.id !== id || edits.some(({ change, property }) => textValue(object(updated.record[property])) !== change.newValue))
      throw new Error(`CATALOG_TEXT_RECORD_INVALID: Cannot read back ${group}.`);
    writes.push({ file, previous, bytes: Buffer.from(next) });
  }
  for (const group of groups.keys()) if (!found.has(group)) throw new Error(`CATALOG_TEXT_RECORD_NOT_FOUND: ${group}.`);
  const localized = await localization.plan();
  return { changes, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
