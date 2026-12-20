import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { resolveFieldTexture } from "./editor-assets";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

const table = `${configDir}/Game/Magic/`;
const fieldPattern = /^magic\.(0|[1-9]\d{0,9})\.(name|description|effectDescription|icon)$/;
const properties = { name: "Name", description: "MagicDesc", effectDescription: "EffectDesc", icon: "SpritePathReference" } as const;
type Field = keyof typeof properties;
type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;

export function isMagicField(field: unknown) {
  return typeof field === "string" && field.startsWith("magic.");
}

function magicRecord(document: Document) {
  const data = object(document.data.Data), record = object(data?.value);
  return isGameType(record?.__type ?? data?.__type, "MOD.MagicData") ? record : undefined;
}

function iconType(slot: Row | undefined) {
  const type = slot?.ReferenceType;
  return typeof type === "number" && Number.isInteger(type) && type > 0 ? type : undefined;
}

function boundValue(slot: Row | undefined, field: Field) {
  if (!slot) return undefined;
  if (field === "icon")
    return iconType(slot) !== undefined && (slot.Key == null || typeof slot.Key === "string") ? slot.Key ?? "" : undefined;
  return !slot.Characteristic && (slot.InputText == null || typeof slot.InputText === "string") ? slot.InputText ?? "" : undefined;
}

export function magicDefinitions(source: string) {
  const record = magicRecord(es3Document(source)), id = record?.Id;
  if (!record || typeof id !== "number" || !Number.isInteger(id) || id < 0 || id > 2147483647)
    throw new Error("MAGIC_RECORD_INVALID: Expected Data.value with a MOD.MagicData Int32 ID.");
  const fields = (Object.keys(properties) as Field[]).flatMap(field => {
    const value = boundValue(object(record[properties[field]]), field);
    return value === undefined ? [] : [{ field: `magic.${id}.${field}`, value }];
  });
  return {
    id, fields, iconType: iconType(object(record.SpritePathReference)),
    targets: record.TargetSelectDatas ?? [], costs: record.Costs ?? [], costRound: record.CostRound ?? null,
    checks: { visibility: record.ShowCheckList ?? [], usage: record.CheckList ?? [],
      anyVisibilityCheck: record.AnyCheckReach, anyUsageCheck: record.AnyLimitCheckReach, excludeTargetFilter: record.TargetFilterExcluded },
    dice: { needed: record.NeedDice, type: record.DiceType, checkType: record.DiceCheckType,
      resultType: record.ResultCheckType, config: record.DiceConfig ?? null },
    effects: { rows: record.MagicEffectList ?? [], damage: record.CustomDamage ?? null,
      needsDamage: record.NeedDamage, damageValueType: record.DamageValueType, damageRatio: record.DamageRatio, critical: record.IsCritical },
    detailLinks: record.BuffsLink ?? [],
    binding: { character: record.BindingCharacter, hero: record.BindingHero, characterId: record.BindingCharacterId },
  };
}

export async function planMagicFields(parent: string, paths: Set<string>, request: ProfileFieldChange[], gameAssets?: string) {
  if (!Array.isArray(request) || !request.length || request.length > 32)
    throw new Error("MAGIC_FIELDS_INVALID: Provide between 1 and 32 spell edits.");
  const root = join(parent, PROJECT_NAME);
  const groups = new Map<number, { change: ProfileFieldChange; field: Field }[]>();
  const seen = new Set<string>();
  for (const change of request) {
    const [, rawId, field] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    const id = Number(rawId);
    if (!rawId || id > 2147483647 || seen.has(change.field) || typeof change.expectedValue !== "string" ||
        typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("MAGIC_FIELDS_INVALID: Use unique supported spell field bindings and valid values.");
    seen.add(change.field);
    const edits = groups.get(id) ?? [];
    edits.push({ change, field: field as Field });
    groups.set(id, edits);
  }

  const found = new Set<number>();
  const writes: Write[] = [];
  const changes: { field: string; after: string }[] = [];
  const localization = localizedPageWorkbooks(root, paths, "magic");
  for (const path of paths) {
    if (!path.startsWith(table) || !/^[^/]+\.txt$/.test(path.slice(table.length))) continue;
    const file = join(root, path), previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true), record = magicRecord(document);
    const id = record?.Id;
    if (!record || typeof id !== "number" || !groups.has(id)) continue;
    if (found.has(id)) throw new Error(`MAGIC_RECORD_INVALID: Cannot identify a unique spell ${id}.`);
    found.add(id);
    const edits = groups.get(id)!;
    const patches: { start: number; end: number; value: string }[] = [];
    for (const { change, field } of edits) {
      const property = properties[field], slot = object(record[property]);
      const before = boundValue(slot, field);
      const span = document.fields?.get(record)?.get(property);
      if (!slot || before === undefined || !span) throw new Error(`MAGIC_FIELD_NOT_FOUND: ${change.field}.`);
      if (before !== change.expectedValue)
        throw new Error(`MAGIC_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(before)}.`);
      changes.push({ field: change.field, after: change.newValue });
      if (before === change.newValue) continue;
      let update: Row;
      if (field === "icon") {
        if (!change.newValue || !await resolveFieldTexture(root, join(root, configDir), iconType(slot)!, change.newValue, gameAssets))
          throw new Error(`MAGIC_ICON_NOT_FOUND: ${change.field} cannot resolve ${JSON.stringify(change.newValue)}. Use find_game_asset to check the icon key, reference type, and source.`);
        update = { Key: change.newValue };
      } else {
        const workbook = `${configDir}/GameModules/Localization_Magic_${id}.xlsx`;
        const TarKey = await localization.add(workbook, change.field, before, change.newValue, slot.TarKey);
        update = { InputText: change.newValue, TarKey };
      }
      patches.push({ start: span[0], end: span[1], value: document.encode(document.revise(slot, update)) });
    }
    if (!patches.length) continue;
    const output = patches.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const saved = magicRecord(es3Document(output));
    if (!saved || saved.Id !== id || edits.some(({ change, field }) => boundValue(object(saved[properties[field]]), field) !== change.newValue))
      throw new Error(`MAGIC_FIELDS_INVALID: Cannot read back spell ${id}.`);
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  for (const id of groups.keys()) if (!found.has(id)) throw new Error(`MAGIC_RECORD_NOT_FOUND: ${id}.`);
  const localized = await localization.plan();
  return { changes, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
