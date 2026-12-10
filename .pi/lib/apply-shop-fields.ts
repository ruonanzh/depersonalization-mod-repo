import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { readEs3Int32 } from "./es3";
import { es3Document } from "./es3-document";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type ShopField = { field: string; value: string; type: "quantity" | "price" | "money"; span: [number, number, number?] };
type ShelfRow = { index: number; itemId: number; price: number | undefined; count: number | undefined;
  priceField: string | undefined; countField: string | undefined };

export function isShopField(field: unknown) {
  return typeof field === "string" && field.startsWith("shop/");
}

export function shopDefinitions(source: string, directory: string) {
  const document = es3Document(source, true);
  const module = object(object(document.data.Module)?.value);
  if (!module || typeof module.ModuleKey !== "string") throw new Error("SHOP_MODULE_INVALID: Expected Module.value with a ModuleKey.");
  const fields = new Map<string, ShopField>();
  const shops = Array.isArray(module.Shop) ? module.Shop.map(object).filter((row): row is Row => !!row) : [];
  const keyCounts = new Map<string, number>();
  for (const shop of shops) {
    if (typeof shop.ShopKey === "string") keyCounts.set(shop.ShopKey, (keyCounts.get(shop.ShopKey) ?? 0) + 1);
  }
  function int32(owner: Row, property: string) {
    const span = document.fields?.get(owner)?.get(property);
    const number = readEs3Int32(span ? source.slice(span[0], span[1]) : "");
    return number.ok ? number.value : undefined;
  }
  const result = shops.flatMap(shop => {
    const key = shop.ShopKey;
    if (typeof key !== "string" || !key || !key.isWellFormed()) return [];
    const prefix = `shop/${encodeURIComponent(directory)}/${encodeURIComponent(key)}`;
    const unambiguous = keyCounts.get(key) === 1;
    const editable: ShopField[] = [];
    function bind(owner: Row, property: string, type: ShopField["type"], suffix: string, value: unknown) {
      const span = document.fields?.get(owner)?.get(property);
      if (!unambiguous || !span || typeof value !== "number" || !Number.isFinite(value)) return undefined;
      const field = `${prefix}/${suffix}`;
      const data = { field, value: String(value), type, span };
      fields.set(field, data);
      editable.push(data);
      return field;
    }
    const moneyField = bind(shop, "ShopMoney", "money", "money", shop.ShopMoney);
    const items: ShelfRow[] = [];
    if (Array.isArray(shop.ShopItemData)) shop.ShopItemData.forEach((value, index) => {
      const row = object(value);
      if (!row) return;
      const itemId = int32(row, "ItemId");
      if (itemId === undefined) return;
      const price = int32(row, "Price"), count = int32(row, "Count"), path = `item/${index}/${itemId}`;
      items.push({ index, itemId, price, count,
        priceField: bind(row, "Price", "price", `${path}/price`, price),
        countField: bind(row, "Count", "quantity", `${path}/count`, count) });
    });
    return [{ key, money: shop.ShopMoney, moneyField, items, fields: editable.map(({ span: _span, ...data }) => data),
      shopRoleId: shop.ShopRoleId, roleImage: shop.RoleImgReference, overridePriceConfig: shop.OverridePriceConfig === true }];
  });
  return { moduleKey: module.ModuleKey, shops: result, fields };
}

function moduleDirectory(field: string) {
  const segment = /^shop\/([^/]+)\//.exec(field)?.[1];
  if (!segment) return undefined;
  try {
    const directory = decodeURIComponent(segment);
    return isSafeSegment(directory) && encodeURIComponent(directory) === segment ? directory : undefined;
  } catch {
    return undefined;
  }
}

function validValue(type: ShopField["type"], value: string) {
  if (type !== "money") {
    const number = readEs3Int32(value);
    return number.ok && number.value >= 0 && String(number.value) === value;
  }
  const number = Number(value);
  return String(number) === value && number >= 0 && Number.isFinite(Math.fround(number));
}

export async function planShopFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[]) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("SHOP_FIELDS_INVALID: Provide between 1 and 32 shop field changes.");
  const groups = new Map<string, ProfileFieldChange[]>(), seen = new Set<string>();
  for (const change of changes) {
    const directory = typeof change?.field === "string" ? moduleDirectory(change.field) : undefined;
    if (!directory || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 40)
      throw new Error("SHOP_FIELDS_INVALID: Use unique shop fields and numeric values.");
    seen.add(change.field);
    const edits = groups.get(directory) ?? [];
    edits.push(change);
    groups.set(directory, edits);
  }

  const writes: Write[] = [], receipts: { field: string; after: string }[] = [];
  for (const [directory, edits] of groups) {
    const path = `${configDir}/GameModules/${directory}/ModuleForm.txt`;
    if (!paths.has(path)) throw new Error(`SHOP_MODULE_NOT_FOUND: ${path}.`);
    const file = join(parent, PROJECT_NAME, path);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const { fields } = shopDefinitions(source, directory);
    const patches: { start: number; end: number; value: string }[] = [];
    for (const { field, expectedValue, newValue } of edits) {
      const data = fields.get(field);
      if (!data) throw new Error(`SHOP_FIELD_NOT_FOUND: ${field}.`);
      if (data.value !== expectedValue) throw new Error(`SHOP_FIELD_CONFLICT: ${field} now contains ${data.value}.`);
      if (!validValue(data.type, newValue))
        throw new Error(`SHOP_FIELD_INVALID: ${field} requires a non-negative ${data.type === "money" ? "finite Single" : "Int32"} value.`);
      if (data.value !== newValue) patches.push({ start: data.span[0], end: data.span[1], value: newValue });
      receipts.push({ field, after: newValue });
    }
    if (!patches.length) continue;
    const output = patches.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const saved = shopDefinitions(output, directory).fields;
    if (edits.some(({ field, newValue }) => saved.get(field)?.value !== newValue))
      throw new Error(`SHOP_FIELDS_INVALID: Cannot read back saved values in ${path}.`);
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  return { changes: receipts, writes, overrides: [], workbookChecks: [] };
}
