import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { collectRoomText, npcOverride } from "./room-text-fields";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { sceneReferences } from "./es3-objects.ts";
import { planTransferMap, transferRegistration } from "./transfer-map";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { generatedDialogues, rewriteGeneratedDialogue, type TextParserConfigData } from "./native-text-parser";

type Row = Record<string, unknown>;

const fieldPattern = /^textroom\/([^/]+)\/([^/]+)\/(?:Room\.value\.Localization_RoomName|Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+)$/u;

export function isTextRoomField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("textroom/");
}

export function textRoomFields(data: Row, module: string, room: string, parser?: TextParserConfigData) {
  const refs = sceneReferences(data);
  return collectRoomText(data, module, room, (root, path, visit) =>
    visitRecords(root, path, (row, location) => { if (!refs.isCopy(row)) visit(row, location); }),
    parser ? row => generatedDialogues(row, parser) : undefined);
}

export async function planTextRoomFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], parser?: TextParserConfigData) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("TEXT_ROOM_FIELDS_INVALID: Provide between 1 and 32 text changes.");
  const root = join(parent, PROJECT_NAME);
  const rooms = new Map<string, { module: string; room: string; changes: ProfileFieldChange[] }>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, module, room] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!module || !isSafeSegment(module) || !isSafeSegment(room) || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("TEXT_ROOM_FIELDS_INVALID: Use unique text-room bindings and valid text.");
    seen.add(change.field);
    const path = `${configDir}/GameModules/${module}/Room/${room}.txt`;
    if (!paths.has(path)) throw new Error(`TEXT_ROOM_NOT_FOUND: ${path}.`);
    if (!rooms.has(path)) rooms.set(path, { module, room, changes: [] });
    rooms.get(path)!.changes.push(change);
  }

  const writes: Write[] = [];
  const localization = localizedPageWorkbooks(root, paths, "text-room");
  const receipts: { field: string; after: string }[] = [];
  for (const [path, room] of rooms) {
    const file = join(root, path);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true);
    const fields = textRoomFields(document.data, room.module, room.room, parser);
    const patches: { span: [number, number]; patch: string }[] = [];
    const generated = new Map<Row, Map<number, string>>();
    for (const change of room.changes) {
      const field = fields.get(change.field);
      if (!field) {
        if (isGeneratedRoomTextField(change.field))
          throw new Error(`TEXT_ROOM_COMMAND_MISMATCH: Cannot match Content, List, and OptLines for ${change.field}.`);
        throw new Error(`TEXT_ROOM_FIELD_NOT_FOUND: ${change.field}.`);
      }
      if (field.text !== change.expectedValue)
        throw new Error(`TEXT_ROOM_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(field.text)}.`);
      receipts.push({ field: change.field, after: change.newValue });
      if (field.text === change.newValue) continue;

      if (field.generated) {
        const { record, option, index } = field.generated;
        const span = document.fields?.get(record)?.get("Text");
        if (!span) throw new Error(`TEXT_ROOM_COMMAND_MISMATCH: Cannot match Content, List, and OptLines for ${change.field}.`);
        patches.push({ span: [span[0], span[1]], patch: document.encode(change.newValue) });
        const edits = generated.get(option) ?? new Map<number, string>();
        edits.set(index, change.newValue);
        generated.set(option, edits);
      }

      const workbook = `${configDir}/GameModules/Localization_TextRoom_${room.module}.xlsx`;
      const key = await localization.add(workbook, change.field, field.text, change.newValue, field.slot.TarKey);
      const updated = document.revise(field.slot, { InputText: change.newValue, TarKey: key });
      const patch = document.encode(updated);
      const properties = field.newOverrideOn && document.fields?.get(field.newOverrideOn);
      const span = document.ranges.get(field.slot) ?? properties?.get(npcOverride);
      if (span) patches.push({ span: [span[0], span[1]], patch });
      else {
        const lastProperty = properties && [...properties.values()].at(-1);
        if (!lastProperty) throw new Error(`TEXT_ROOM_FIELD_NOT_FOUND: ${change.field}.`);
        const end = lastProperty[1];
        patches.push({ span: [end, end], patch: `, "${npcOverride}": ${patch}` });
      }
    }
    for (const [option, edits] of generated) {
      const span = document.fields?.get(option)?.get("Content");
      const changed = span && parser && typeof option.Content === "string" ? rewriteGeneratedDialogue(option.Content, edits, parser) : undefined;
      if (!span || changed === undefined)
        throw new Error("TEXT_ROOM_COMMAND_CHANGED: The edit changes the command structure or cannot be stored verbatim.");
      patches.push({ span: [span[0], span[1]], patch: document.encode(changed) });
    }
    if (!patches.length) continue;
    const next = document.syncCopies(patches.sort((a, b) => b.span[0] - a.span[0]).reduce((text, { span, patch }) =>
      text.slice(0, span[0]) + patch + text.slice(span[1]), source));
    const saved = es3Document(next).data;
    const decoded = textRoomFields(saved, room.module, room.room, parser);
    if (room.changes.some(change => decoded.get(change.field)?.text !== change.newValue))
      throw new Error("TEXT_ROOM_FIELDS_INVALID: Saved room text could not be read back.");
    const transfer = transferRegistration(path, document.data, saved);
    if (transfer && paths.has(transfer.file)) await planTransferMap(writes, root, transfer);
    writes.push({ file, bytes: Buffer.from(next), previous });
  }

  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}

export function isGeneratedRoomTextField(field: string) {
  return isTextRoomField(field) && /\.List\[\d+\]\.Text$/u.test(field);
}
