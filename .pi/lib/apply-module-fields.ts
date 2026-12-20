import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isGameType, newGameType } from "./editor-types";
import type { ProfileFieldChange } from "./apply-profile-fields";
import { defaultCover, type Write } from "./copy-room";
import { resolveFieldTexture } from "./editor-assets";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { pngInfo } from "./mod-asset-image";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type Document = ReturnType<typeof es3Document>;
type Source = { file: string; previous: Buffer; text: string; document: Document };
type Settlement = { room: string; file: string; location: string; key: string; inline: boolean; action: Row };
type Field = { field: string; text: string; slot: Row; legacy?: Settlement };
const fieldPattern = /^module\/([^/]+)\/(?:name|description|cover|ending\/[^/]+\/(?:name|body\/(?:0|[1-9]\d*)))$/u;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(object).filter((row): row is Row => row !== undefined) : [];
const text = (value: unknown): string => typeof value === "string" ? value : "";
const rawText = (value: unknown) => text(object(value)?.InputText);

export function isModuleField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("module/");
}

export async function resolveModuleCover(project: string, type: number, key: string, gameAssets?: string) {
  const texture = await resolveFieldTexture(project, join(project, configDir), type, key, gameAssets);
  if (texture?.source === "game") return texture;
  if (!texture?.previewFile) return undefined;
  try { pngInfo(await readFile(texture.previewFile)); }
  catch { return undefined; }
  return texture;
}

export function settlementActions(data: Row, file: string): Settlement[] {
  const room = text(object(object(data.Room)?.value)?.RoomKey);
  if (!room) return [];
  const actions: Settlement[] = [];
  visitRecords(data, "", (action, path) => {
    if (!isGameType(action.__type, "GamePlayEvent.ModuleClearOption")) return;
    const key = text(action.EndingKey);
    const effectiveKey = key || rawText(action.Localization_Name);
    if (effectiveKey && effectiveKey.isWellFormed())
      actions.push({ room, file, location: path.slice(1), key: effectiveKey, inline: !key, action });
  });
  return actions;
}

function inlineBody(action: Row) {
  const current = object(action.ClearText);
  const description = object(action.Localization_Des);
  return rawText(description) && (current?.Datas === undefined || (Array.isArray(current.Datas) && current.Datas.length === 0))
    ? { Datas: [description] } : current ?? { Datas: [] };
}

export function moduleDefinitions(form: Row, directory: string, settlements: Settlement[]) {
  const module = object(object(form.Module)?.value);
  if (!module || typeof module.ModuleKey !== "string" || !module.ModuleKey)
    throw new Error("MODULE_FIELDS_INVALID: The module form has no Module.value.ModuleKey.");
  const fields = new Map<string, Field>();
  const prefix = `module/${directory}`;
  function bind(field: string, value: unknown, legacy?: Settlement) {
    const slot = object(value);
    if (!slot || slot.SheetKey || slot.Characteristic || (slot.InputText != null && typeof slot.InputText !== "string")) return undefined;
    const current = text(slot.InputText);
    fields.set(field, { field, text: current, slot, legacy });
    return { field, text: current };
  }
  const intro = object(module.IntroduceConfig);
  const coverReference = object(intro?.ModuleCoverReference);
  const referenceType = coverReference?.ReferenceType;
  const cover = {
    field: intro && (intro.ModuleCoverReference == null || coverReference) &&
      (coverReference?.Key == null || typeof coverReference.Key === "string") ? `${prefix}/cover` : null,
    type: typeof referenceType === "number" && Number.isInteger(referenceType) && referenceType > 0
      ? referenceType : defaultCover.ReferenceType,
    key: text(coverReference?.Key),
  };
  const introduction = {
    name: rawText(intro?.Localization_Name), description: rawText(intro?.Localization_Des),
    fields: [bind(`${prefix}/name`, intro?.Localization_Name), bind(`${prefix}/description`, intro?.Localization_Des)].filter(Boolean),
  };
  const record = object(object(form.ModuleRecord)?.value);
  const configured = rows(record?.EndingConfig);
  const occurrences = new Map<string, Settlement[]>();
  for (const action of settlements) {
    if (!occurrences.has(action.key)) occurrences.set(action.key, []);
    occurrences.get(action.key)!.push(action);
  }
  const counts = new Map<string, number>();
  for (const ending of configured) {
    const key = text(ending.Key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  function ending(key: string, name: unknown, clearText: unknown, canEdit: boolean, legacy?: Settlement) {
    const base = `${prefix}/ending/${key.isWellFormed() ? encodeURIComponent(key) : ""}`;
    const paragraphs = object(clearText)?.Datas;
    const details = Array.isArray(paragraphs) ? paragraphs.map((line, index) => ({
      index, text: rawText(line), field: canEdit ? bind(`${base}/body/${index}`, line, legacy)?.field : undefined,
    })) : [];
    return { key, name: rawText(name), titleField: canEdit ? bind(`${base}/name`, name, legacy)?.field : undefined,
      paragraphs: details, legacy: !!legacy, locations: (occurrences.get(key) ?? []).map(({ room, file, location, inline }) => ({ room, file, location, inline })) };
  }
  const endings = configured.map(row => {
    const key = text(row.Key);
    return ending(key, row.Name, row.ClearText, !!key && key.isWellFormed() && counts.get(key) === 1 &&
      !(occurrences.get(key) ?? []).some(action => action.inline));
  });
  for (const [key, actions] of occurrences) {
    if (counts.has(key)) continue;
    const inline = actions.find(action => action.inline);
    if (!inline) continue;
    endings.push(ending(key, inline.action.Localization_Name, inlineBody(inline.action), actions.length === 1, inline));
  }
  return { moduleKey: module.ModuleKey, introduction, cover, endings, fields, stages: rows(module.Stages).map((stage, index) => ({ index,
    rooms: rows(stage.Rooms).map(room => ({ room: room.DataKey, module: room.ModuleKey,
      startsHere: room.IsBornRoom === true, branch: room.ActiveBranchId ?? 0 })),
  })) };
}

function replaceDocument(source: string, document: Document, old: Row, next: Row, location: string) {
  const span = document.ranges.get(old);
  if (!span) throw new Error(`MODULE_FIELD_NOT_FOUND: Cannot locate ${location} in the source record.`);
  return source.slice(0, span[0]) + document.encode(next) + source.slice(span[1]);
}

async function openSource(root: string, path: string, writes: Map<string, Write>): Promise<Source> {
  const file = join(root, path), prior = writes.get(file), previous = prior?.previous ?? await readFile(file);
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(prior?.bytes ?? previous);
  return { file, previous, text, document: es3Document(text, true) };
}

function appendEnding(form: Source, room: Source, legacy: Settlement, moduleKey: string) {
  const { document } = form;
  const raw = room.document.encode({ Key: legacy.key, Name: legacy.action.Localization_Name, ClearText: inlineBody(legacy.action) });
  const ending = document.readFragment(raw);
  const wrapper = object(document.data.ModuleRecord);
  const record = object(wrapper?.value);
  if (wrapper && record) {
    if (record.EndingConfig != null && !Array.isArray(record.EndingConfig))
      throw new Error("MODULE_FIELDS_INVALID: The stored ending list cannot be extended.");
    const endings = Array.isArray(record.EndingConfig) ? record.EndingConfig : [];
    const updated = document.revise(record, { EndingConfig: document.reviseArray(endings, [...endings, ending]) });
    return replaceDocument(form.text, document, record, updated, "ModuleRecord.value.EndingConfig");
  }
  const module = object(document.data.Module);
  const configType = object(module?.value)?.__type;
  const value = { __type: newGameType("RecordSignConfig", wrapper?.__type, configType, module?.__type, legacy.action.__type),
    ModuleKey: moduleKey, EndingConfig: [ending] };
  const registered = wrapper ? document.revise(wrapper, { value })
    : { __type: newGameType("BaseSheetData", module?.__type, configType, legacy.action.__type), value };
  const encoded = document.encode(registered);
  const span = document.fields?.get(document.data)?.get("ModuleRecord");
  if (span) return form.text.slice(0, span[0]) + encoded + form.text.slice(span[1]);
  // The ES3 parser captures property values, but the root object has no span.
  const end = form.text.trimEnd().length - 1;
  if (form.text[end] !== "}") throw new Error("MODULE_FIELDS_INVALID: Cannot locate the end of the module form.");
  return form.text.slice(0, end) + `,\n"ModuleRecord": ${encoded}\n` + form.text.slice(end);
}

export async function planModuleFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], gameAssets?: string) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("MODULE_FIELDS_INVALID: Provide between 1 and 32 module edits.");
  const root = join(parent, PROJECT_NAME);
  const localization = localizedPageWorkbooks(root, paths, "module");
  const writes = new Map<string, Write>();
  const seen = new Set<string>();
  const receipts: { field: string; after: string }[] = [];
  for (const change of changes) {
    const [, directory] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!directory || !isSafeSegment(directory) || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("MODULE_FIELDS_INVALID: Use unique module fields and valid text.");
    seen.add(change.field);
    const module = `${configDir}/GameModules/${directory}`;
    const path = `${module}/ModuleForm.txt`;
    if (!paths.has(path)) throw new Error(`MODULE_FORM_NOT_FOUND: ${path}.`);
    const form = await openSource(root, path, writes);
    const roomSources = new Map<string, Source>();
    const actions: Settlement[] = [];
    if (change.field.startsWith(`module/${directory}/ending/`)) {
      for (const candidate of paths) {
        if (!candidate.startsWith(`${module}/Room/`) || !candidate.endsWith(".txt")) continue;
        const room = await openSource(root, candidate, writes);
        roomSources.set(candidate, room);
        actions.push(...settlementActions(room.document.data, candidate));
      }
    }
    const moduleData = moduleDefinitions(form.document.data, directory, actions);
    if (moduleData.cover.field === change.field) {
      const { key, type } = moduleData.cover;
      if (key !== change.expectedValue)
        throw new Error(`MODULE_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(key)}.`);
      receipts.push({ field: change.field, after: change.newValue });
      if (key === change.newValue) continue;
      if (!change.newValue || !await resolveModuleCover(root, type, change.newValue, gameAssets))
        throw new Error(`MODULE_COVER_NOT_FOUND: ${change.field} cannot resolve ${JSON.stringify(change.newValue)}. Use find_game_asset with kind=image to check the cover key and source.`);
      const intro = object(object(object(form.document.data.Module)?.value)?.IntroduceConfig)!;
      const reference = object(intro.ModuleCoverReference);
      const update = { ReferenceType: type, Key: change.newValue };
      const owner = reference ?? intro;
      const next = form.document.revise(owner, reference ? update : { ModuleCoverReference: update });
      const output = replaceDocument(form.text, form.document, owner, next, change.field);
      const saved = moduleDefinitions(es3Document(output).data, directory, []).cover;
      if (saved.type !== type || saved.key !== change.newValue)
        throw new Error(`MODULE_FIELD_INVALID: Cannot read back ${change.field}.`);
      writes.set(form.file, { file: form.file, previous: form.previous, bytes: Buffer.from(output) });
      continue;
    }
    let field = moduleData.fields.get(change.field);
    if (!field) throw new Error(`MODULE_FIELD_NOT_FOUND: ${change.field}.`);
    if (field.text !== change.expectedValue)
      throw new Error(`MODULE_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(field.text)}.`);
    receipts.push({ field: change.field, after: change.newValue });
    if (field.text === change.newValue) continue;
    if (field.legacy) {
      const legacy = field.legacy, room = roomSources.get(legacy.file)!;
      const nextRoom = room.document.revise(legacy.action, { EndingKey: legacy.key });
      const roomText = replaceDocument(room.text, room.document, legacy.action, nextRoom, legacy.location);
      writes.set(room.file, { file: room.file, previous: room.previous, bytes: Buffer.from(roomText) });
      form.text = appendEnding(form, room, legacy, moduleData.moduleKey);
      form.document = es3Document(form.text, true);
      field = moduleDefinitions(form.document.data, directory, []).fields.get(change.field);
      if (!field) throw new Error(`MODULE_FIELD_NOT_FOUND: Cannot read registered ending field ${change.field}.`);
    }
    const workbook = `${configDir}/GameModules/Localization_Module_${directory}.xlsx`;
    const key = await localization.add(workbook, change.field, field.text, change.newValue, field.slot.TarKey);
    const updated = form.document.revise(field.slot, { InputText: change.newValue, TarKey: key });
    const output = replaceDocument(form.text, form.document, field.slot, updated, change.field);
    const confirmed = moduleDefinitions(es3Document(output).data, directory, []).fields.get(change.field);
    if (confirmed?.text !== change.newValue) throw new Error(`MODULE_FIELD_INVALID: Cannot read back ${change.field}.`);
    writes.set(form.file, { file: form.file, previous: form.previous, bytes: Buffer.from(output) });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes.values(), ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
