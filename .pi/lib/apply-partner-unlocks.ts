import { isGameType, newGameType } from "./editor-types.ts";
import { readFile } from "node:fs/promises";
import { posix, join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { parseCompatibleEs3, readEs3Int32, type Es3PropertyRanges } from "./es3";
import { configDir, PROJECT_NAME, roomRegistrations } from "./native-project";
import { visitRecords } from "./native-references";
import { editorTransliterates, loadPinyinTable, toPinYin } from "./pinyin";
import { object } from "./room-design";

type Pair = [module: string, ending: string];
type Row = Record<string, unknown>;
type EndingRoute = {
  file: string;
  previous: Buffer;
  text: string;
  doc: ReturnType<typeof es3Document>;
  action: Row;
  sequence: unknown[] | undefined;
};
const clearType = "GamePlayEvent.ModuleClearOption";
const unlockType = "GamePlayEvent.UnlockPartnerOption";
const singleUnlock = "GamePlayEvent.UnlockLibraryPartnerOption";

export function isPartnerUnlockField(field: unknown): field is string {
  return typeof field === "string" && /^partner\.(0|[1-9]\d{0,9})\.(defaultUnlock|endings)$/.test(field);
}

function typeOf(value: unknown) {
  const type = object(value)?.__type;
  return typeof type === "string" ? type.split(",")[0] : "";
}

function pairs(value: unknown): Pair[] {
  if (!Array.isArray(value) || !value.every(pair => Array.isArray(pair) && pair.length === 2 &&
      pair.every(key => typeof key === "string" && key.length && key.isWellFormed() && !/[\x00-\x1f]/.test(key))))
    throw new Error("INVALID_PARTNER_ENDINGS: Provide pairs of module and ending keys.");
  if (new Set(value.map(pair => JSON.stringify(pair))).size !== value.length)
    throw new Error("INVALID_PARTNER_ENDINGS: The same ending was selected more than once.");
  return value;
}

function decode(value: string) {
  try {
    return pairs(JSON.parse(value));
  } catch {
    throw new Error("INVALID_PARTNER_ENDINGS: Provide unique pairs of module and ending keys.");
  }
}

function replace(source: string, start: number, end: number, value: string) {
  return source.slice(0, start) + value + source.slice(end);
}

function unlocks(action: unknown, id: number) {
  const row = object(action);
  return (typeOf(row) === unlockType && Array.isArray(row?.Ids) && row.Ids.includes(id)) ||
    (typeOf(row) === singleUnlock && row?.Id === id);
}

function containingSequences(value: unknown, parents = new WeakMap<object, unknown[]>()) {
  if (!value || typeof value !== "object") return parents;
  for (const child of Object.values(value)) {
    if (!child || typeof child !== "object") continue;
    if (Array.isArray(value)) parents.set(child, value);
    containingSequences(child, parents);
  }
  return parents;
}

async function editRoute(root: string, paths: Set<string>, drafts: Map<string, Write>, pair: Pair, id: number, add: boolean,
  managedDir?: string) {
  const [moduleKey, endingKey] = pair;
  const modules = `${configDir}/GameModules/`;
  const owners: { directory: string; rooms: ReturnType<typeof roomRegistrations> }[] = [];
  for (const file of paths) {
    if (!file.startsWith(modules) || !file.endsWith("/ModuleForm.txt")) continue;
    const form = parseCompatibleEs3(await readFile(join(root, file), "utf8"));
    const module = object(object(form?.Module)?.value);
    if (module?.ModuleKey !== moduleKey) continue;
    const registered = object(object(form?.ModuleRecord)?.value)?.EndingConfig;
    if (Array.isArray(registered) && registered.some(row => object(row)?.Key === endingKey))
      owners.push({ directory: posix.dirname(file), rooms: roomRegistrations(module) });
  }
  if (owners.length !== 1)
    throw new Error(`PARTNER_ENDING_NOT_OWNED: Cannot locate one project ending for ${JSON.stringify(pair)}.`);
  const [{ directory, rooms }] = owners;
  const matches: EndingRoute[] = [];
  const pinyin = await loadPinyinTable(managedDir);
  for (const [key, roomOwners] of rooms) {
    if (!roomOwners.has(moduleKey) && !roomOwners.has("")) continue;
    const stem = editorTransliterates(key) ? (pinyin.ok ? toPinYin(pinyin.first, key) : undefined) : key;
    const path = `${directory}/Room/${stem}.txt`;
    if (!stem || !paths.has(path)) continue;
    const file = join(root, path);
    const prior = drafts.get(file);
    const previous = prior?.previous ?? await readFile(file);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(prior?.bytes ?? previous);
    const doc = es3Document(text, true);
    const parents = containingSequences(doc.data);
    visitRecords(doc.data, "", (action) => {
      if (typeOf(action) === clearType && action.EndingKey === endingKey)
        matches.push({ file, previous, text, doc, action, sequence: parents.get(action) });
    });
  }
  if (matches.length !== 1)
    throw new Error(`PARTNER_ENDING_ROUTE_AMBIGUOUS: Expected one settlement action for ${JSON.stringify(pair)}, found ${matches.length}.`);
  const { file, previous, text, doc, action, sequence } = matches[0];
  const position = sequence?.indexOf(action) ?? -1;
  if (sequence && sequence.filter(row => typeOf(row) === clearType).length !== 1)
    throw new Error(`PARTNER_ENDING_ROUTE_AMBIGUOUS: The action list for ${JSON.stringify(pair)} contains multiple settlements.`);
  if (action.Opts != null && !Array.isArray(action.Opts))
    throw new Error(`PARTNER_ENDING_ROUTE_INVALID: Invalid settlement effects for ${JSON.stringify(pair)}.`);
  const beforeClear = sequence?.slice(0, position) ?? [];
  const opts = Array.isArray(action.Opts) ? action.Opts : [];
  const effects = [...beforeClear, ...opts];
  const direct = new Set(effects);
  let conditionalUnlock = false;
  visitRecords({ effects }, "", row => {
    if (!direct.has(row) && unlocks(row, id)) conditionalUnlock = true;
  });
  if (conditionalUnlock)
    throw new Error(`PARTNER_ENDING_ROUTE_AMBIGUOUS: The action list for ${JSON.stringify(pair)} has a nested unlock for ${id}.`);

  function withoutPartner(items: unknown[]) {
    return items.flatMap(item => {
      if (!unlocks(item, id)) return [item];
      const row = object(item)!;
      if (!Array.isArray(row.Ids)) return [];
      const remaining = row.Ids.filter(value => value !== id);
      return remaining.length ? [doc.revise(row, { Ids: doc.reviseArray(row.Ids, remaining) })] : [];
    });
  }

  let nextBefore = beforeClear;
  let nextOpts = opts;
  if (add && !effects.some(item => unlocks(item, id))) {
    const sibling = opts.findLast(item => typeOf(item) === unlockType);
    nextOpts = [...opts, { __type: newGameType(unlockType, object(sibling)?.__type, action.__type), Ids: [id] }];
  } else if (!add) {
    if (beforeClear.some(item => unlocks(item, id))) nextBefore = withoutPartner(beforeClear);
    if (opts.some(item => unlocks(item, id))) nextOpts = withoutPartner(opts);
  }
  if (nextBefore === beforeClear && nextOpts === opts) return;
  const nextAction = nextOpts === opts ? action : doc.revise(action, { Opts: doc.reviseArray(opts, nextOpts) });
  const replaceSequence = nextBefore !== beforeClear && sequence;
  const old = replaceSequence || action;
  const next = replaceSequence ? doc.reviseArray(replaceSequence, [...nextBefore, nextAction, ...replaceSequence.slice(position + 1)]) : nextAction;
  const span = doc.ranges.get(old);
  if (!span) throw new Error("PARTNER_ENDING_ROUTE_INVALID: Cannot locate the settlement action for writing.");
  const bytes = Buffer.from(replace(text, span[0], span[1], doc.encode(next)));
  drafts.set(file, { file, previous, bytes });
}

export async function planPartnerUnlocks(parent: string, paths: Set<string>, changes: ProfileFieldChange[], managedDir?: string) {
  const root = join(parent, PROJECT_NAME);
  const writes = new Map<string, Write>();
  const receipts: { field: string; after: string }[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("INVALID_PARTNER_UNLOCKS: Provide at least one unlock field change.");
  for (const change of changes) {
    if (!isPartnerUnlockField(change?.field) || seen.has(change.field) || typeof change.newValue !== "string" ||
        typeof change.expectedValue !== "string" || change.newValue.length > 32767)
      throw new Error("INVALID_PARTNER_UNLOCKS: Provide unique partner unlock fields and text values.");
    seen.add(change.field);
    const [, index, field] = change.field.split(".");
    const rel = `${configDir}/Game/PartnerData/${index}.txt`;
    if (Number(index) > 2147483647 || !paths.has(rel)) throw new Error(`PARTNER_RECORD_NOT_FOUND: ${index}.`);
    const file = join(root, rel);
    const draft = writes.get(file);
    const previous = draft?.previous ?? await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(draft?.bytes ?? previous);
    const fields: Es3PropertyRanges = new WeakMap();
    const doc = es3Document(source, true);
    const record = object(object(parseCompatibleEs3(source, undefined, undefined, fields)?.Data)?.value);
    const token = record && fields.get(record)?.get("PartnerId");
    const id = readEs3Int32(token ? source.slice(token[0], token[1]) : "");
    if (!record || !isGameType(record.__type, "PartnerData") || !id.ok || id.value !== Number(index))
      throw new Error(`INVALID_PARTNER_RECORD: The ES3 PartnerId or record type does not match ${index}.`);

    const property = field === "defaultUnlock" ? "DefaultUnLock" : "EndingKeys";
    const span = fields.get(record)?.get(property);
    const value = record[property];
    let after: string;
    let patch: string;
    if (field === "defaultUnlock") {
      if ((value !== undefined && typeof value !== "boolean") || !["true", "false"].includes(change.newValue))
        throw new Error("INVALID_PARTNER_DEFAULT_UNLOCK: Use true or false.");
      if (String(value ?? false) !== change.expectedValue) throw new Error(`PARTNER_FIELD_CONFLICT: ${change.field}.`);
      after = change.newValue;
      patch = after;
    } else {
      if (value !== undefined && !Array.isArray(value)) throw new Error("INVALID_PARTNER_ENDINGS: The record has no valid ending list.");
      const rows = Array.isArray(value) ? value : [];
      const current = pairs(rows.map(row => [object(row)?.ModuleKey, object(row)?.EndingKey]));
      const expected = new Set(decode(change.expectedValue).map(pair => JSON.stringify(pair)));
      const currentIds = current.map(pair => JSON.stringify(pair));
      if (current.length !== expected.size || currentIds.some(key => !expected.has(key)))
        throw new Error(`PARTNER_FIELD_CONFLICT: ${change.field}.`);
      const selected = decode(change.newValue);
      const selectedIds = new Set(selected.map(pair => JSON.stringify(pair)));
      const added = selected.filter(pair => !currentIds.includes(JSON.stringify(pair)));
      const ordered = current.filter((_, i) => selectedIds.has(currentIds[i])).concat(added);
      for (const pair of current.filter((_, i) => !selectedIds.has(currentIds[i])))
        await editRoute(root, paths, writes, pair, id.value, false, managedDir);
      for (const pair of added) await editRoute(root, paths, writes, pair, id.value, true, managedDir);
      after = JSON.stringify(ordered);
      const originalRows = object(doc.data.Data)?.value as Row | undefined;
      const kept = Array.isArray(originalRows?.EndingKeys) ? originalRows.EndingKeys.filter((_, i) => selectedIds.has(currentIds[i])) : [];
      patch = doc.encode([...kept, ...added.map(([ModuleKey, EndingKey]) => ({ ModuleKey, EndingKey }))]);
    }
    let next = source;
    if (span) next = replace(source, span[0], span[1], patch);
    else {
      const profile = object(object(doc.data.Data)?.value);
      const bounds = profile && doc.ranges.get(profile);
      if (!bounds) throw new Error("INVALID_PARTNER_RECORD: Cannot locate the profile for writing.");
      next = replace(source, bounds[1] - 1, bounds[1] - 1, `,\n"${property}": ${patch}\n`);
    }
    writes.set(file, { file, previous, bytes: Buffer.from(next) });
    receipts.push({ field: change.field, after });
  }
  return { changes: receipts, writes: [...writes.values()], overrides: [], workbookChecks: [] };
}
