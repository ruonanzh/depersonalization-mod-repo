import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { fieldText, readEs3Int32 } from "./es3";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

const careerTable = `${configDir}/Game/Career/`;
const fieldPattern = /^career\.(0|[1-9]\d{0,9})\.(name|description|baseItems|focus[1-3](?:Condition|Effect|AdvancedEffect))$/;
const focusTextPaths = [1, 2, 3].flatMap(index => [
  [`focus${index}Condition`, [`FocusSkillCheckData${index}`, "CheckData", "Loc"]],
  [`focus${index}Effect`, [`FocusSkillEffectData${index}`, "Loc"]],
  [`focus${index}AdvancedEffect`, [`FocusSkillEffectData${index}`, "AdvanceLoc"]],
] as const);
const textPaths = new Map<string, readonly string[]>([["name", ["Name"]], ["description", ["Des"]], ...focusTextPaths]);
type Document = ReturnType<typeof es3Document>;
type Row = Record<string, unknown>;

export function isCareerField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("career.");
}

function careerRecord(document: Document) {
  const record = object(object(document.data.Data)?.value);
  return isGameType(record?.__type, "MOD.CareerData") ? record : undefined;
}

function intList(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || !value.every(entry => Number.isInteger(entry) && entry >= -2147483648 && entry <= 2147483647))
    return undefined;
  return value as number[];
}

function careerTextSlot(record: Row, kind: string) {
  const path = textPaths.get(kind);
  const slot = path?.reduce<Row | undefined>((owner, property) => object(owner?.[property]), record);
  if (slot && !slot.Characteristic && (path?.length === 1 || !slot.SheetKey) && typeof slot.InputText === "string") return slot;
}

function boundValue(record: Row, kind: string) {
  if (kind === "baseItems") {
    const items = intList(record.BaseItems);
    return items === undefined ? undefined : JSON.stringify(items);
  }
  return careerTextSlot(record, kind)?.InputText as string | undefined;
}

export function careerDefinitions(source: string) {
  const record = careerRecord(es3Document(source));
  if (!record || typeof record.Id !== "number" || !Number.isInteger(record.Id) || record.Id < 0 || record.Id > 2147483647)
    throw new Error("CAREER_RECORD_INVALID: Expected MOD.CareerData with an Int32 Id.");
  const fields = ["name", "description", "baseItems", ...focusTextPaths.map(([field]) => field)].flatMap(kind => {
    const value = boundValue(record, kind);
    return value === undefined ? [] : [{ field: `career.${record.Id}.${kind}`, value }];
  });
  return { id: record.Id, fields, baseItems: intList(record.BaseItems),
    skillIdsAtLeast: intList(record.SkillIdsAtLeast), skillIdsAtMost: intList(record.SkillIdsAtMost) };
}

export async function planCareerFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[]) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("CAREER_FIELDS_INVALID: Provide between 1 and 32 career edits.");
  const root = join(parent, PROJECT_NAME);
  const grouped = new Map<number, { change: ProfileFieldChange; kind: string }[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, id, kind] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!id || Number(id) > 2147483647 || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("CAREER_FIELDS_INVALID: Use unique career field IDs and valid values.");
    seen.add(change.field);
    const key = Number(id), edits = grouped.get(key) ?? [];
    edits.push({ change, kind });
    grouped.set(key, edits);
  }

  const records = new Map<number, { file: string; previous: Buffer; source: string; document: Document; record: Row }>();
  for (const path of paths) {
    if (!path.startsWith(careerTable) || !/^[^/]+\.txt$/.test(path.slice(careerTable.length))) continue;
    const file = join(root, path);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true);
    const record = careerRecord(document);
    if (!record || !grouped.has(record.Id as number)) continue;
    const key = readEs3Int32(fieldText(source, document.fields!)(record, "Id") ?? "");
    if (!key.ok || records.has(key.value)) throw new Error(`CAREER_RECORD_INVALID: Cannot identify a unique career ${record.Id}.`);
    records.set(key.value, { file, previous, source, document, record });
  }

  const localization = localizedPageWorkbooks(root, paths, "career");
  const writes: Write[] = [];
  const receipts: { field: string; after: string }[] = [];
  for (const [id, edits] of grouped) {
    const sourceRecord = records.get(id);
    if (!sourceRecord) throw new Error(`CAREER_RECORD_NOT_FOUND: ${id}.`);
    const { file, previous, source, document, record } = sourceRecord;
    const patches: { start: number; end: number; value: string }[] = [];
    for (const { change, kind } of edits) {
      const before = boundValue(record, kind);
      if (before === undefined) throw new Error(`CAREER_FIELD_NOT_FOUND: ${change.field}.`);
      if (before !== change.expectedValue)
        throw new Error(`CAREER_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(before)}.`);
      const textSlot = kind === "baseItems" ? undefined : careerTextSlot(record, kind);
      const span = textSlot ? document.ranges.get(textSlot) : document.fields?.get(record)?.get("BaseItems");
      if (!span) throw new Error(`CAREER_FIELD_NOT_FOUND: ${change.field}.`);
      const after = change.newValue;
      receipts.push({ field: change.field, after });
      if (before === after) continue;
      if (kind === "baseItems") {
        let list: number[] | undefined;
        try { list = intList(JSON.parse(after)); } catch { /* Report the field below. */ }
        if (!list || JSON.stringify(list) !== after)
          throw new Error(`CAREER_FIELDS_INVALID: ${change.field} requires a list of Int32 item IDs.`);
        // The project validator resolves this staged list against the effective item IDs and base game.
        patches.push({ start: span[0], end: span[1], value: after });
      } else {
        const slot = textSlot!;
        const workbook = `${configDir}/GameModules/Localization_Career_${id}.xlsx`;
        const TarKey = await localization.add(workbook, change.field, before, after, slot.TarKey);
        const updated = document.revise(slot, { InputText: after, TarKey });
        patches.push({ start: span[0], end: span[1], value: document.encode(updated) });
      }
    }
    if (!patches.length) continue;
    const output = patches.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const saved = careerRecord(es3Document(output));
    for (const { change, kind } of edits) {
      if (!saved || boundValue(saved, kind) !== change.newValue)
        throw new Error(`CAREER_FIELDS_INVALID: Cannot read back ${change.field}.`);
    }
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
