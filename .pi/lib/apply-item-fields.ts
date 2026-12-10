import { readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { resourceRegistration } from "./editor-assets";
import { es3Document } from "./es3-document";
import { itemEffectiveId } from "./item-id";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

const table = `${configDir}/Game/Item/`;
const fieldPattern = /^item\.(0|-?[1-9]\d{0,9})\.(name|description|icon)$/;
const properties = { name: "ItemName", description: "ItemDes", icon: "IconPathReference" } as const;
type FieldKind = keyof typeof properties;
type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;
const itemIconType = 1004;
const mythicalAttr = 3;

export function isItemField(field: unknown) {
  return typeof field === "string" && field.startsWith("item.");
}

function itemRecord(document: Document) {
  const data = object(document.data.Data);
  const record = object(data?.value);
  return (record?.__type ?? data?.__type) === "MOD.ItemData,Assembly-CSharp" ? record : undefined;
}

function boundValue(record: Row, kind: FieldKind): string | undefined {
  const slot = object(record[properties[kind]]);
  if (kind === "icon") return typeof slot?.Key === "string" ? slot.Key : "";
  if (!slot || slot.Characteristic) return undefined;
  return typeof slot.InputText === "string" ? slot.InputText : slot.InputText == null ? "" : undefined;
}

function iconType(slot: Row | undefined) {
  const type = slot?.ReferenceType;
  return typeof type === "number" && Number.isInteger(type) && type > 0 ? type : itemIconType;
}

async function existingFile(file: string) {
  try { return (await stat(file)).isFile(); }
  catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return false;
    throw error;
  }
}

export async function resolveItemIcon(project: string, type: number, key: string, gameAssets?: string) {
  const config = join(project, configDir);
  const row = await resourceRegistration([config, ...(gameAssets ? [gameAssets] : [])], type, key);
  if (!row) return undefined;
  if (row.root !== config) return { source: "game", previewFile: null };
  if (!/^\.png$/i.test(row.extension)) return { source: "project", previewFile: null };
  const parts = row.path.split(/[/\\]/);
  if (parts.some(part => !part || part === "." || part === ".." || /[:\x00-\x1f]/.test(part))) return undefined;
  const image = join(project, "Assets", ...parts) + row.extension;
  if (await existingFile(image)) return { source: "project", previewFile: image };
  // The regular inventory icon check also handles the game's package-root fallback.
  if (type === itemIconType && await existingFile(join(dirname(project), ...parts)))
    return { source: "project", previewFile: null };
}

export function itemDefinitions(source: string) {
  const record = itemRecord(es3Document(source));
  const id = itemEffectiveId(record);
  if (!record || id === undefined || !Number.isInteger(id) || id < -2147483648 || id > 2147483647)
    throw new Error("ITEM_RECORD_INVALID: Expected MOD.ItemData with an effective Int32 item ID.");
  const fields = (Object.keys(properties) as FieldKind[]).flatMap(kind => {
    const value = boundValue(record, kind);
    return value === undefined ? [] : [{ field: `item.${id}.${kind}`, value }];
  });
  return { id, itemId: record.ItemId, fields, itemType: record.ItemType,
    mythical: Array.isArray(record.ItemAttrValue) && record.ItemAttrValue.includes(mythicalAttr), mythicalId: record.MythicalId,
    equipment: record.EquipmentConfigData ?? null, iconType: iconType(object(record.IconPathReference)),
    iconReference: record.IconPathReference ?? null, legacyIconPath: record.IconPath ?? null };
}

export async function planItemFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], gameAssets?: string) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("ITEM_FIELDS_INVALID: Provide between 1 and 32 item edits.");
  const root = join(parent, PROJECT_NAME);
  const grouped = new Map<number, { change: ProfileFieldChange; kind: FieldKind }[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, id, kind] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    const key = Number(id);
    if (!id || key < -2147483648 || key > 2147483647 || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("ITEM_FIELDS_INVALID: Use unique item field IDs and valid values.");
    seen.add(change.field);
    const edits = grouped.get(key) ?? [];
    edits.push({ change, kind: kind as FieldKind });
    grouped.set(key, edits);
  }

  const records = new Map<number, { file: string; previous: Buffer; source: string; document: Document; record: Row }>();
  for (const path of paths) {
    if (!path.startsWith(table) || !/^[^/]+\.txt$/.test(path.slice(table.length))) continue;
    const file = join(root, path);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true);
    const record = itemRecord(document), id = itemEffectiveId(record);
    if (!record || id === undefined || !grouped.has(id)) continue;
    if (records.has(id)) throw new Error(`ITEM_RECORD_INVALID: Cannot identify a unique item ${id}.`);
    records.set(id, { file, previous, source, document, record });
  }

  const localization = localizedPageWorkbooks(root, paths, "item");
  const writes: Write[] = [];
  const receipts: { field: string; after: string }[] = [];
  for (const [id, edits] of grouped) {
    const sourceRecord = records.get(id);
    if (!sourceRecord) throw new Error(`ITEM_RECORD_NOT_FOUND: ${id}.`);
    const { file, previous, source, document, record } = sourceRecord;
    const updates: Row = {};
    for (const { change, kind } of edits) {
      const before = boundValue(record, kind);
      if (before === undefined) throw new Error(`ITEM_FIELD_NOT_FOUND: ${change.field}.`);
      if (before !== change.expectedValue)
        throw new Error(`ITEM_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(before)}.`);
      const after = change.newValue;
      receipts.push({ field: change.field, after });
      if (before === after) continue;
      const property = properties[kind], slot = object(record[property]);
      if (kind === "icon") {
        const ReferenceType = iconType(slot);
        if (!after || !await resolveItemIcon(root, ReferenceType, after, gameAssets))
          throw new Error(`ITEM_ICON_NOT_FOUND: ${change.field} cannot resolve ${JSON.stringify(after)}.`);
        updates[property] = slot ? document.revise(slot, { ReferenceType, Key: after }) : { ReferenceType, Key: after };
      } else if (slot) {
        const workbook = `${configDir}/GameModules/Localization_Item_${id}.xlsx`;
        const TarKey = await localization.add(workbook, change.field, before, after, slot.TarKey);
        updates[property] = document.revise(slot, { InputText: after, TarKey });
      }
    }
    if (!Object.keys(updates).length) continue;
    const span = document.ranges.get(record);
    if (!span) throw new Error(`ITEM_RECORD_INVALID: Cannot locate item ${id}.`);
    const output = source.slice(0, span[0]) + document.encode(document.revise(record, updates)) + source.slice(span[1]);
    const saved = itemRecord(es3Document(output));
    if (!saved || itemEffectiveId(saved) !== id || edits.some(({ change, kind }) => boundValue(saved, kind) !== change.newValue))
      throw new Error(`ITEM_FIELDS_INVALID: Cannot read back item ${id}.`);
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
