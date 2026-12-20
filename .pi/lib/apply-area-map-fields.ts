import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType, newGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { readAssetConfig } from "./editor-assets";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { editorTransliterates, loadPinyinTable, toPinYin } from "./pinyin";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;
type Gate = "DisplayChecks" | "TriggerChecks";
const switchType = "GamePlayEvent.Transfer.SwitchRoomIndexOption";
const enter = 3; // EMapTrigger.Enter
const fieldPattern = /^map\/([^/]+)\/([^/]+)\/(\d{1,20})\/(x|y|target|description|(?:DisplayChecks|TriggerChecks)\/(?:0|[1-9]\d*))$/u;
const rows = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const payload = (data: Row | undefined, name: string) => object(object(data?.[name])?.value);
const isIndex = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;

export function isAreaMapField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("map/");
}

function gateText(row: Row) {
  if (isGameType(row.__type, "ClueCheck") && typeof row.ClueKey === "string" && (row.Type === 0 || row.Type === 1))
    return { kind: "clue", key: "ClueKey", state: "Type", value: JSON.stringify([row.ClueKey, row.Type]) };
  if (isGameType(row.__type, "RecordCheck") && row.Type === 1 && !row.UseCustomWorldKey && typeof row.WorldKey === "string" && (row.State === 0 || row.State === 1))
    return { kind: "record", key: "WorldKey", state: "State", value: JSON.stringify([row.WorldKey, row.State]) };
}

function route(point: Row) {
  const target = object(point.EnterRoomOpt);
  const node = object(target?.Target_Node);
  const role = object(target?.Target_Role);
  if (!target || typeof target.RoomKey !== "string" || !target.RoomKey || (role?.IsHero !== true && role?.IsUseTriggerElement !== true) ||
      node?.IsHero || node?.IsUseTriggerElement || node?.TargetNodeKey || node?.TargetNpcKey)
    return undefined;
  if (point.OptionsDatas != null && !Array.isArray(point.OptionsDatas)) return undefined;
  const groups = rows(point.OptionsDatas);
  const actions: Row[] = [];
  visitRecords({ groups: groups.filter(group => object(group)?.EType === enter) }, "", row => {
    if (isGameType(row.__type, switchType)) actions.push(row);
  });
  if (!actions.length) return { target, value: JSON.stringify([target.RoomKey, null]) };
  if (actions.length !== 1) return undefined;
  const [action] = actions;
  const group = groups.map(object).find(row => row?.EType === enter && rows(row.Options).includes(action));
  if (!group || !Array.isArray(group.Checks) || group.Checks.length || action.RoomKey !== target.RoomKey || action.UseHeroRoom || !isIndex(action.Index))
    return undefined;
  return { target, group, action, value: JSON.stringify([target.RoomKey, action.Index]) };
}

function pointDescription(point: Row) {
  const slot = object(point.AddExtraTips);
  if (slot && !slot.SheetKey && !slot.Characteristic && (slot.InputText == null || typeof slot.InputText === "string")) return slot;
}

function pointFields(point: Row, prefix: string) {
  const fields: { field: string; kind: string; value: string }[] = [];
  const position = object(point.TarUIPos);
  if (point.UseCustomPoint === true && position) {
    for (const axis of ["x", "y"])
      if (typeof position[axis] === "number" && Number.isFinite(position[axis]))
        fields.push({ field: `${prefix}/${axis}`, kind: axis, value: String(position[axis]) });
  }
  const destination = route(point);
  if (destination) fields.push({ field: `${prefix}/target`, kind: "target", value: destination.value });
  const description = pointDescription(point);
  if (description) fields.push({ field: `${prefix}/description`, kind: "description", value: String(description.InputText ?? "") });
  for (const gate of ["DisplayChecks", "TriggerChecks"])
    for (const [index, value] of rows(point[gate]).entries()) {
      const row = object(value), slot = row && gateText(row);
      if (slot) fields.push({ field: `${prefix}/${gate}/${index}`, kind: slot.kind, value: slot.value });
    }
  return fields;
}

export function areaMapPoints(data: Row, directory: string, filename: string) {
  const room = payload(data, "Room");
  if (!room || !isGameType(room.__type, "MapRoomConfig") || typeof room.RoomKey !== "string")
    throw new Error("AREA_MAP_REQUIRED: This file does not define an area-map room.");
  const found: Row[] = [];
  visitRecords(data, "", (row, location) => {
    if (location.startsWith(".Design.value.") && isGameType(row.__type, "MOD_Data_MapNode")) found.push(row);
  });
  const refCounts = new Map<unknown, number>();
  for (const point of found) refCounts.set(point._ES3Ref, (refCounts.get(point._ES3Ref) ?? 0) + 1);
  const points = found.map(point => {
    const ref = typeof point._ES3Ref === "string" && /^\d{1,20}$/.test(point._ES3Ref) && refCounts.get(point._ES3Ref) === 1 ? point._ES3Ref : undefined;
    return {
      point, ref, key: point.Key, name: object(point.NodeName)?.InputText,
      coordinates: point.UseCustomPoint === true ? point.TarUIPos : undefined,
      destination: object(point.EnterRoomOpt)?.RoomKey,
      displayChecks: rows(point.DisplayChecks), triggerChecks: rows(point.TriggerChecks),
      fields: ref ? pointFields(point, `map/${directory}/${filename}/${ref}`) : [],
    };
  });
  return { roomKey: room.RoomKey, background: object(object(room.MapBgTrigger)?.DefaultMapBg), points };
}

export async function areaMapContext(config: string, directory: string, mapKey: string, managedDir?: string, allowed?: Set<string>) {
  const relative = `${configDir}/GameModules/${directory}`;
  const moduleDir = join(config, "GameModules", directory);
  const formPath = join(moduleDir, "ModuleForm.txt");
  const form = !allowed || allowed.has(`${relative}/ModuleForm.txt`) ? await readAssetConfig(formPath) : undefined;
  const module = payload(form, "Module"), moduleKey = module?.ModuleKey;
  const stages = rows(module?.Stages).map(stage => rows(object(stage)?.Rooms).flatMap(entry => {
    const row = object(entry);
    return row && typeof row.DataKey === "string" && (!row.ModuleKey || row.ModuleKey === moduleKey) ? [row.DataKey] : [];
  })).filter(rooms => rooms.includes(mapKey));
  const records = payload(form, "ModuleRecord");
  const clues = rows(records?.ChaptClueConfigs).map(row => object(row)?.ClueKey).filter((key): key is string => typeof key === "string" && !!key);
  const worldRecords = rows(records?.ChaptRecordConfigs).map(row => object(row)?.RecordKey).filter((key): key is string => typeof key === "string" && !!key);
  const pinyin = await loadPinyinTable(managedDir);
  async function target(key: string) {
    if (!stages.length || !isSafeSegment(key) || !stages.every(rooms => rooms.includes(key))) return undefined;
    const stem = editorTransliterates(key) ? (pinyin.ok ? toPinYin(pinyin.first, key) : undefined) : key;
    if (!stem || (allowed && !allowed.has(`${relative}/Room/${stem}.txt`))) return undefined;
    const data = await readAssetConfig(join(moduleDir, "Room", `${stem}.txt`));
    if (payload(data, "Room")?.RoomKey !== key) return undefined;
    const design = payload(data, "Design");
    const root = rows(design?.components).map(object).find(row => isGameType(row?.__type, "MapRoomDesignRoot"));
    const branches = new Set<number>();
    for (const [index, value] of rows(root?.Branchs).entries()) if (object(value)?._ES3Ref) branches.add(index);
    for (const value of rows(root?.BranchDatas)) {
      const row = object(value);
      if (isIndex(row?.Index) && object(row?.Node)?._ES3Ref) branches.add(row.Index);
    }
    return { roomKey: key, filename: `${stem}.txt`, branches: [...branches].sort((a, b) => a - b) };
  }
  return { clues, records: worldRecords, roomKeys: [...new Set(stages[0] ?? [])], target };
}

function pair(value: string): unknown[] {
  try {
    const result = JSON.parse(value);
    if (Array.isArray(result) && result.length === 2) return result;
  } catch { /* rejected below */ }
  throw new Error("AREA_MAP_VALUE_INVALID: Select a value from the map field choices.");
}

function changeRoute(document: Document, point: Row, current: NonNullable<ReturnType<typeof route>>, key: string, branch: number | null) {
  const patch: Row = { EnterRoomOpt: document.revise(current.target, { RoomKey: key }) };
  const groups = rows(point.OptionsDatas);
  if (current.group && current.action) {
    const oldActions = rows(current.group.Options);
    const next = branch === null ? oldActions.filter(row => row !== current.action)
      : oldActions.map(row => row === current.action ? document.revise(current.action!, { RoomKey: key, Index: branch }) : row);
    const updated = document.revise(current.group, { Options: document.reviseArray(oldActions, next) });
    patch.OptionsDatas = document.reviseArray(groups, groups.flatMap(group => group !== current.group ? [group] : next.length ? [updated] : []));
  } else if (branch !== null) {
    const action = { __type: newGameType(switchType, point.__type, current.target.__type),
      UseHeroRoom: false, RoomKey: key, Index: branch, CloseOpenRoomTrigger: false };
    patch.OptionsDatas = document.reviseArray(groups, [{ EType: enter, Checks: [], Options: [action] }, ...groups]);
  }
  return document.revise(point, patch);
}

export async function planAreaMapFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], managedDir?: string) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("AREA_MAP_FIELDS_INVALID: Provide between 1 and 32 map edits.");
  const root = join(parent, PROJECT_NAME);
  const writes = new Map<string, Write>();
  const localization = localizedPageWorkbooks(root, paths, "text-room");
  const seen = new Set<string>();
  const receipts: { field: string; after: string }[] = [];
  for (const change of changes) {
    const [, directory, stem, ref, slot] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!directory || !isSafeSegment(directory) || !isSafeSegment(stem) || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" || change.newValue.length > (slot === "description" ? 32767 : 1024) ||
        (slot === "description" && /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue)))
      throw new Error("AREA_MAP_FIELDS_INVALID: Use unique map fields and supported values.");
    seen.add(change.field);
    const path = `${configDir}/GameModules/${directory}/Room/${stem}.txt`;
    if (!paths.has(path)) throw new Error(`AREA_MAP_NOT_FOUND: ${path}.`);
    const file = join(root, path);
    const draft = writes.get(file), previous = draft?.previous ?? await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(draft?.bytes ?? previous);
    const document = es3Document(source, true);
    const map = areaMapPoints(document.data, directory, stem);
    const entry = map.points.find(item => item.ref === ref);
    const displayed = entry?.fields.find(item => item.field === change.field);
    const span = entry && document.ranges.get(entry.point);
    if (!entry || !span || !displayed) throw new Error(`AREA_MAP_FIELD_NOT_FOUND: ${change.field}.`);
    if (displayed.value !== change.expectedValue)
      throw new Error(`AREA_MAP_FIELD_CONFLICT: ${change.field} is now ${displayed.value}.`);
    const point = entry.point;
    let next: Row;
    if (slot === "x" || slot === "y") {
      const value = Number(change.newValue);
      if (!change.newValue.trim() || !Number.isFinite(Math.fround(value)) || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(change.newValue))
        throw new Error("AREA_MAP_VALUE_INVALID: Use a finite coordinate.");
      next = document.revise(point, { TarUIPos: document.revise(object(point.TarUIPos)!, { [slot]: value }) });
    } else if (slot === "description") {
      if (change.newValue === displayed.value) {
        receipts.push({ field: change.field, after: displayed.value });
        continue;
      }
      const current = pointDescription(point)!;
      const workbook = `${configDir}/GameModules/Localization_TextRoom_${directory}.xlsx`;
      const TarKey = await localization.add(workbook, change.field, displayed.value, change.newValue, current.TarKey);
      next = document.revise(point, { AddExtraTips: document.revise(current, { InputText: change.newValue, TarKey }) });
    } else {
      const [key, index] = pair(change.newValue);
      if (typeof key !== "string" || !key) throw new Error("AREA_MAP_VALUE_INVALID: Choose a key.");
      const context = await areaMapContext(join(root, configDir), directory, map.roomKey, managedDir, paths);
      if (slot === "target") {
        const target = await context.target(key);
        if (!target || (index !== null && (!isIndex(index) || !target.branches.includes(index))))
          throw new Error(`AREA_MAP_TARGET_INVALID: ${JSON.stringify([key, index])} is not a loaded room and branch for ${map.roomKey}.`);
        next = changeRoute(document, point, route(point)!, key, index as number | null);
      } else {
        const [gate, position] = slot.split("/") as [Gate, string];
        const checks = rows(point[gate]), row = object(checks[Number(position)])!, condition = gateText(row)!;
        const known = condition.kind === "clue" ? context.clues : context.records;
        if (!known.includes(key) || (index !== 0 && index !== 1))
          throw new Error(`AREA_MAP_CONDITION_INVALID: ${JSON.stringify([key, index])} is not a declared ${condition.kind} and existence state.`);
        const changed = document.revise(row, { [condition.key]: key, [condition.state]: index });
        next = document.revise(point, { [gate]: document.reviseArray(checks, checks.map((value, i) => i === Number(position) ? changed : value)) });
      }
    }
    const body = source.slice(0, span[0]) + document.encode(next) + source.slice(span[1]);
    const updated = areaMapPoints(es3Document(body).data, directory, stem).points.find(item => item.ref === ref);
    const value = updated?.fields.find(item => item.field === change.field)?.value;
    if (value === undefined || (slot === "description" && value !== change.newValue))
      throw new Error("AREA_MAP_FIELDS_INVALID: The updated map field could not be read back.");
    writes.set(file, { file, previous, bytes: Buffer.from(body) });
    receipts.push({ field: change.field, after: value });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes.values(), ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
