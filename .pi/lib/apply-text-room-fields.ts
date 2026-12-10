import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { readEndingWorkbook } from "./ending-xlsx";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { profileLocalizationWorkbook } from "./profile-localization-workbook";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type FieldKind = "button" | "dialogue" | "narration";
type Translation = Map<string, string>;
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
  const workbookChecks: { file: string; rows: string[][] }[] = [];
  const additions = new Map<string, Map<string, Translation>>();
  const receipts: { field: string; after: string }[] = [];
  let translations: Awaited<ReturnType<typeof loadLocalizationIndex>> | undefined;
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

      const key = change.newValue ? "dp_text_room_" + createHash("sha256")
        .update(JSON.stringify([change.field, change.newValue])).digest("hex").slice(0, 32) : "";
      if (key) {
        translations ??= await loadLocalizationIndex(root, configDir, paths);
        if (translations.unreadable.length)
          throw new Error(`TEXT_ROOM_LOCALIZATION_UNREADABLE: ${translations.unreadable.join(", ")}.`);
        const oldKey = typeof field.slot.TarKey === "string" && field.slot.TarKey || inputTextKey(field.text);
        const old = translations.rowIndex.get(translationIdentity(oldKey, ""));
        const values = new Map(old?.values ?? []);
        values.delete("Characteristic");
        values.set("Chinese", change.newValue);
        const saved = translations.rowIndex.get(translationIdentity(key, ""));
        if (old?.ambiguous || saved?.ambiguous || (saved && [...values].some(([lang, value]) => (saved.values.get(lang) ?? "") !== value)))
          throw new Error(`TEXT_ROOM_LOCALIZATION_CONFLICT: ${change.field}.`);
        if (!saved) {
          const workbook = `${configDir}/GameModules/Localization_TextRoom_${room.module}.xlsx`;
          if (!additions.has(workbook)) additions.set(workbook, new Map());
          additions.get(workbook)!.set(key, values);
        }
      }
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

  for (const [path, rowsToAdd] of additions) {
    const cache = posix.basename(path, ".xlsx") + "_OnlyLoad.txt";
    if (paths.has(posix.join(configDir, cache)) || paths.has(posix.join(posix.dirname(path), cache)))
      throw new Error("TEXT_ROOM_LOCALIZATION_UNSUPPORTED: The text-room workbook has an active localization cache.");
    const file = join(root, path);
    const previous = paths.has(path) ? await readFile(file) : undefined;
    const rows = previous ? await readEndingWorkbook(file) : [["Key", "Chinese"]];
    if (previous && (rows[0]?.[0] !== "Key" || rows[0][1] !== "Chinese" || !profileLocalizationWorkbook(rows).equals(previous)))
      throw new Error("TEXT_ROOM_LOCALIZATION_UNSUPPORTED: The text-room workbook contains external changes.");
    const [oldHeader, ...oldRows] = rows;
    const header = [...new Set([...oldHeader, ...Array.from(rowsToAdd.values()).flatMap(values => [...values.keys()])])];
    const next = [header, ...oldRows.map(row => header.map((_, i) => row[i] ?? "")),
      ...Array.from(rowsToAdd, ([key, values]) => [key, ...header.slice(1).map(lang => values.get(lang) ?? "")])];
    writes.push({ file, bytes: profileLocalizationWorkbook(next), previous });
    workbookChecks.push({ file: path, rows: next });
  }
  return { changes: receipts, writes, overrides: [], workbookChecks };
}
