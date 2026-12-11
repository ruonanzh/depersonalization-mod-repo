import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { generatedDialogues, rewriteGeneratedDialogue, type GeneratedDialogue, type TextParserConfigData } from "./native-text-parser";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type FieldKind = "room-name" | "menu-title" | "button" | "button-hint" | "dialogue" | "narration"
  | "option-title" | "option" | "option-hint" | "npc-name" | "map-point-name";
type RoomTextField = { text: string; kind: FieldKind; location: string; slot: Row; speaker?: Row; newOverrideOn?: Row;
  generated?: GeneratedDialogue & { option: Row } };
const textRoom = "TextRoomConfig,Assembly-CSharp";
const explorationRoom = "ExploreRoomConfig,Assembly-CSharp";
const areaMapRoom = "MapRoomConfig,Assembly-CSharp";
const npcOverride = "Localization_OverrideName";
const fieldPattern = /^textroom\/([^/]+)\/([^/]+)\/(?:Room\.value\.Localization_RoomName|Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+)$/u;

export function isTextRoomField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("textroom/");
}

export function textRoomFields(data: Row, module: string, room: string, parser?: TextParserConfigData) {
  const config = object(object(data.Room)?.value);
  const roomType = config?.__type;
  if (roomType !== textRoom && roomType !== explorationRoom && roomType !== areaMapRoom)
    throw new Error("TEXT_ROOM_REQUIRED: This file must define a text, exploration, or area-map room.");
  const fields = new Map<string, RoomTextField>();
  function add(location: string, value: unknown, kind: FieldKind, details?: Pick<RoomTextField, "speaker" | "newOverrideOn" | "generated">) {
    const slot = object(value);
    if (!slot || (typeof slot.InputText !== "string" && slot.InputText !== null) || slot.SheetKey || slot.Characteristic) return;
    const field = `textroom/${module}/${room}/${location.slice(1)}`;
    fields.set(field, { text: slot.InputText ?? "", kind, location: location.slice(1), slot, ...details });
  }
  function addOptions(row: Row, path: string, property: "Options" | "NOptions" | "Opts") {
    const options = row[property];
    if (!Array.isArray(options)) return;
    for (const [index, value] of options.entries()) {
      const option = object(value);
      if (!option) continue;
      const prefix = `${path}.${property}[${index}]`;
      add(prefix + ".Localization_Description", option.Localization_Description, "option");
      add(prefix + ".Localization_OptionTip", option.Localization_OptionTip, "option-hint");
    }
  }
  function addGenerated(option: Row, path: string) {
    if (!parser) return;
    for (const line of generatedDialogues(option, parser))
      add(`${path}.List[${line.index}].Text`, line.slot, line.kind, { speaker: line.speaker, generated: { ...line, option } });
  }
  const editorOnly: string[] = [];
  add(".Room.value.Localization_RoomName", config?.Localization_RoomName, "room-name");
  visitRecords(data, "", (row, path) => {
    if (!path.startsWith(".Design.value.") || path.includes(".OptLines[") || path.includes(".List[") ||
        editorOnly.some(prefix => path === prefix || path.startsWith(`${prefix}.`))) return;
    if (roomType === areaMapRoom) {
      if (row.__type === "MOD_Data_MapNode,Assembly-CSharp") add(path + ".NodeName", row.NodeName, "map-point-name");
      return;
    }
    switch (row.__type) {
      case "GamePlayEvent.OptionsToCommandLine,Assembly-CSharp": {
        // Run executes TextParser; Options is only used by the editor's conversion button.
        editorOnly.push(`${path}.Options`);
        const live = object(row.TextParser);
        if (live && live.__type == null) addGenerated(live, `${path}.TextParser`);
        break;
      }
      case "GamePlayEvent.TextParserOption,Assembly-CSharp":
        addGenerated(row, path);
        break;
      case "GamePlayTag.TouchTriggerConfig,Assembly-CSharp":
        add(path + ".Localization_ButtonName", row.Localization_ButtonName, "button");
        add(path + ".Localization_ButtonDes", row.Localization_ButtonDes, "button-hint");
        break;
      case "MOD_Data_BaseUnit,Assembly-CSharp":
      case "MOD_Data_Node,Assembly-CSharp":
      case "MOD_Data_Door,Assembly-CSharp":
        add(path + ".NodeName", row.NodeName, "menu-title");
        break;
      case "MOD_Data_Npc,Assembly-CSharp":
        add(path + ".NodeName", row.NodeName, "menu-title");
        if (row[npcOverride] == null) {
          add(`${path}.${npcOverride}`, { TarKey: "", SheetKey: "", InputText: null, Characteristic: null },
            "npc-name", { newOverrideOn: row });
        } else add(`${path}.${npcOverride}`, row[npcOverride], "npc-name");
        break;
      case "GamePlayEvent.ShowEventSelectOption,Assembly-CSharp":
        add(path + ".Localization_Name", row.Localization_Name, "option-title");
        addOptions(row, path, "Opts");
        break;
      case "GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp":
        addOptions(row, path, row.NOptions == null ? "Options" : "NOptions");
        break;
      case "GamePlayEvent.ShowContent,Assembly-CSharp":
        if (Array.isArray(row.Localization_ShowDesList)) {
          for (const [index, value] of row.Localization_ShowDesList.entries())
            add(`${path}.Localization_ShowDesList[${index}]`, value, "narration");
        }
        addOptions(row, path, "Options");
        break;
      case "GamePlayEvent.ShowNarratorOption,Assembly-CSharp":
        add(path + ".Localization_Des", row.Localization_Des, "narration");
        break;
      case "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp":
        if (!Array.isArray(row.Dialogs)) break;
        for (const [index, value] of row.Dialogs.entries()) {
          const line = object(object(value)?.Data);
          if (!line) continue;
          add(`${path}.Dialogs[${index}].Data.Localization_DesKey`, line.Localization_DesKey,
            line.IsNarrator === true ? "narration" : "dialogue", { speaker: object(line.Target_Role) });
        }
    }
  });
  return fields;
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
    const next = patches.sort((a, b) => b.span[0] - a.span[0]).reduce((text, { span, patch }) =>
      text.slice(0, span[0]) + patch + text.slice(span[1]), source);
    const decoded = textRoomFields(es3Document(next).data, room.module, room.room, parser);
    if (room.changes.some(change => decoded.get(change.field)?.text !== change.newValue))
      throw new Error("TEXT_ROOM_FIELDS_INVALID: Saved room text could not be read back.");
    writes.push({ file, bytes: Buffer.from(next), previous });
  }

  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}

export function isGeneratedRoomTextField(field: string) {
  return isTextRoomField(field) && /\.List\[\d+\]\.Text$/u.test(field);
}
