import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { resolveFieldTexture } from "./editor-assets";
import { es3Document } from "./es3-document";
import { itemEffectiveId } from "./item-id";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

const table = `${configDir}/Game/Item/`;
const fieldPattern = /^item\.(0|-?[1-9]\d{0,9})\.(name|description|icon|effectDescription|equipConfirm|throwDescription|useDescription\.(?:0|[1-9]\d*))$/;
const properties = { name: "ItemName", description: "ItemDes", icon: "IconPathReference" } as const;
type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;
const itemIconType = 1004;
const mythicalAttr = 3;
const canThrowAttr = 5;

export function isItemField(field: unknown) {
  return typeof field === "string" && field.startsWith("item.");
}

function itemRecord(document: Document) {
  const data = object(document.data.Data);
  const record = object(data?.value);
  return isGameType(record?.__type ?? data?.__type, "MOD.ItemData") ? record : undefined;
}

function descriptionEquipment(record: Row) {
  const equipment = object(record.EquipmentConfigData);
  if (equipment?.EnableOverrideDesc === true &&
      (isGameType(equipment.__type, "MOD.EquipConfigData") || isGameType(equipment.__type, "MOD.WeaponConfigData")))
    return equipment;
}

function descriptionOverride(row: Row | undefined) {
  if (row?.EnableOverrideDesc === true && row.IgnoreInfoDesc !== true) return row;
}

function fieldTarget(record: Row, kind: string) {
  if (kind === "name" || kind === "description" || kind === "icon") return { owner: record, property: properties[kind] };
  if (kind === "effectDescription") return { owner: descriptionEquipment(record), property: "OverrideDesc" };
  if (kind === "equipConfirm") {
    const equipment = object(record.EquipmentConfigData);
    return { owner: equipment?.ShowConfirmEquipPopup === true ? equipment : undefined, property: "ConfirmEquipDesc" };
  }
  if (kind === "throwDescription") {
    const enabled = Array.isArray(record.ItemAttrValue) && record.ItemAttrValue.includes(canThrowAttr);
    return { owner: enabled ? descriptionOverride(object(record.ThrowConfigData)) : undefined, property: "OverrideDesc" };
  }
  const index = Number(kind.split(".")[1]);
  const rows = Array.isArray(record.ConfigData) ? record.ConfigData : [];
  return { owner: descriptionOverride(object(rows[index])), property: "OverrideDesc" };
}

function boundValue(record: Row, kind: string): string | undefined {
  const { owner, property } = fieldTarget(record, kind);
  const slot = object(owner?.[property]);
  if (kind === "icon") return typeof slot?.Key === "string" ? slot.Key : "";
  if (!slot || slot.Characteristic || (owner !== record && slot.SheetKey)) return undefined;
  return typeof slot.InputText === "string" ? slot.InputText : slot.InputText == null ? "" : undefined;
}

function iconType(slot: Row | undefined) {
  const type = slot?.ReferenceType;
  return typeof type === "number" && Number.isInteger(type) && type > 0 ? type : itemIconType;
}

export async function resolveItemIcon(project: string, type: number, key: string, gameAssets?: string) {
  return resolveFieldTexture(project, join(project, configDir), type, key, gameAssets);
}

export function itemDefinitions(source: string) {
  const record = itemRecord(es3Document(source));
  const id = itemEffectiveId(record);
  if (!record || id === undefined || !Number.isInteger(id) || id < -2147483648 || id > 2147483647)
    throw new Error("ITEM_RECORD_INVALID: Expected MOD.ItemData with an effective Int32 item ID.");
  const uses = Array.isArray(record.ConfigData) ? record.ConfigData : [];
  const kinds = [...Object.keys(properties), "effectDescription", "equipConfirm", "throwDescription",
    ...Array.from(uses, (_, index) => `useDescription.${index}`)];
  const fields = kinds.flatMap(kind => {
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
  const grouped = new Map<number, { change: ProfileFieldChange; kind: string }[]>();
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
    edits.push({ change, kind });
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
    const patches: { start: number; end: number; value: string }[] = [];
    for (const { change, kind } of edits) {
      const before = boundValue(record, kind);
      if (before === undefined) throw new Error(`ITEM_FIELD_NOT_FOUND: ${change.field}.`);
      if (before !== change.expectedValue)
        throw new Error(`ITEM_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(before)}.`);
      const after = change.newValue;
      receipts.push({ field: change.field, after });
      if (before === after) continue;
      const { owner, property } = fieldTarget(record, kind);
      const slot = object(owner?.[property]);
      const span = owner && document.fields?.get(owner)?.get(property);
      if (kind === "icon") {
        const ReferenceType = iconType(slot);
        if (!after || !await resolveItemIcon(root, ReferenceType, after, gameAssets))
          throw new Error(`ITEM_ICON_NOT_FOUND: ${change.field} cannot resolve ${JSON.stringify(after)}. Use find_game_asset to check the icon key, reference type, and source.`);
        const icon = slot ? document.revise(slot, { ReferenceType, Key: after }) : { ReferenceType, Key: after };
        if (span) patches.push({ start: span[0], end: span[1], value: document.encode(icon) });
        else {
          const recordSpan = document.ranges.get(record);
          if (!recordSpan) throw new Error(`ITEM_RECORD_INVALID: Cannot locate item ${id}.`);
          const start = recordSpan[0] + 1;
          patches.push({ start, end: start, value: `\n\t\t\t"IconPathReference": ${document.encode(icon)},` });
        }
      } else if (slot && span) {
        const workbook = `${configDir}/GameModules/Localization_Item_${id}.xlsx`;
        const TarKey = await localization.add(workbook, change.field, before, after, slot.TarKey);
        const translated = document.revise(slot, { InputText: after, TarKey });
        patches.push({ start: span[0], end: span[1], value: document.encode(translated) });
      } else throw new Error(`ITEM_FIELD_NOT_FOUND: ${change.field}.`);
    }
    if (!patches.length) continue;
    const output = patches.sort((first, second) => second.start - first.start).reduce((text, { start, end, value }) =>
      text.slice(0, start) + value + text.slice(end), source);
    const saved = itemRecord(es3Document(output));
    if (!saved || itemEffectiveId(saved) !== id || edits.some(({ change, kind }) => boundValue(saved, kind) !== change.newValue))
      throw new Error(`ITEM_FIELDS_INVALID: Cannot read back item ${id}.`);
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
