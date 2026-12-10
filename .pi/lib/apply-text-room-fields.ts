import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type FieldKind = "button" | "dialogue" | "narration";
const textRoom = "TextRoomConfig,Assembly-CSharp";
const fieldPattern = /^textroom\/([^/]+)\/([^/]+)\/Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+$/u;

export function isTextRoomField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("textroom/");
}

export function textRoomFields(data: Row, module: string, room: string) {
  if (object(object(data.Room)?.value)?.__type !== textRoom)
    throw new Error("TEXT_ROOM_REQUIRED: This file does not define a text room.");
  const fields = new Map<string, { text: string; kind: FieldKind; location: string; slot: Row; speaker?: Row }>();
  function add(location: string, value: unknown, kind: FieldKind, speaker?: Row) {
    const slot = object(value);
    if (!slot || typeof slot.InputText !== "string" || slot.SheetKey || slot.Characteristic) return;
    const field = `textroom/${module}/${room}/${location.slice(1)}`;
    fields.set(field, { text: slot.InputText, kind, location: location.slice(1), slot, speaker });
  }
  visitRecords(data, "", (row, path) => {
    if (!path.startsWith(".Design.value.") || path.includes(".OptLines[")) return;
    switch (row.__type) {
      case "GamePlayTag.TouchTriggerConfig,Assembly-CSharp":
        add(path + ".Localization_ButtonName", row.Localization_ButtonName, "button");
        break;
      case "GamePlayEvent.ShowNarratorOption,Assembly-CSharp":
        add(path + ".Localization_Des", row.Localization_Des, "narration");
        break;
      case "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp":
        if (!Array.isArray(row.Dialogs)) break;
        for (const [index, value] of row.Dialogs.entries()) {
          const line = object(object(value)?.Data);
          if (line) add(`${path}.Dialogs[${index}].Data.Localization_DesKey`, line.Localization_DesKey,
            line.IsNarrator === true ? "narration" : "dialogue", object(line.Target_Role));
        }
    }
  });
  return fields;
}

export async function planTextRoomFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[]) {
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
    const fields = textRoomFields(document.data, room.module, room.room);
    const patches = [];
    for (const change of room.changes) {
      const field = fields.get(change.field);
      const span = field && document.ranges.get(field.slot);
      if (!field || !span) throw new Error(`TEXT_ROOM_FIELD_NOT_FOUND: ${change.field}.`);
      if (field.text !== change.expectedValue)
        throw new Error(`TEXT_ROOM_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(field.text)}.`);
      receipts.push({ field: change.field, after: change.newValue });
      if (field.text === change.newValue) continue;

      const workbook = `${configDir}/GameModules/Localization_TextRoom_${room.module}.xlsx`;
      const key = await localization.add(workbook, change.field, field.text, change.newValue, field.slot.TarKey);
      const updated = document.revise(field.slot, { InputText: change.newValue, TarKey: key });
      patches.push({ span, patch: document.encode(updated) });
    }
    if (!patches.length) continue;
    const next = patches.sort((a, b) => b.span[0] - a.span[0]).reduce((text, { span, patch }) =>
      text.slice(0, span[0]) + patch + text.slice(span[1]), source);
    const decoded = textRoomFields(es3Document(next).data, room.module, room.room);
    if (room.changes.some(change => decoded.get(change.field)?.text !== change.newValue))
      throw new Error("TEXT_ROOM_FIELDS_INVALID: Saved room text could not be read back.");
    writes.push({ file, bytes: Buffer.from(next), previous });
  }

  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
