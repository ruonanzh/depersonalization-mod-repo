import { gameTypeName, isGameType } from "./editor-types.ts";
import { object } from "./room-design.ts";
import type { GeneratedDialogue } from "./native-text-parser";
type Row = Record<string, unknown>;
type FieldKind =
  | "room-name"
  | "menu-title"
  | "button"
  | "button-hint"
  | "dialogue"
  | "narration"
  | "option-title"
  | "option"
  | "option-hint"
  | "npc-name"
  | "map-point-name";
type RoomTextField = {
  text: string;
  kind: FieldKind;
  location: string;
  slot: Row;
  speaker?: Row;
  newOverrideOn?: Row;
  generated?: GeneratedDialogue & { option: Row };
};
const areaMapRoom = "MapRoomConfig";
export const roomTextTypes = new Set([
  "TextRoomConfig", "ExploreRoomConfig", "BattleRoomConfig", "VisualRoomConfig",
  "MeshRoomConfig", areaMapRoom, "TransferMapConfig",
]);
export const npcOverride = "Localization_OverrideName";

export function collectRoomText(
  data: Row,
  module: string,
  room: string,
  visitRecords: (
    data: Row,
    path: string,
    visit: (row: Row, path: string) => void,
  ) => void,
  generate?: (row: Row) => GeneratedDialogue[],
) {
  const config = object(object(data.Room)?.value);
  const roomType = gameTypeName(config?.__type);
  if (!roomTextTypes.has(roomType ?? ""))
    throw new Error(
      "TEXT_ROOM_REQUIRED: This file must define a text, exploration, or area-map room.",
    );
  const fields = new Map<string, RoomTextField>();
  function add(
    location: string,
    value: unknown,
    kind: FieldKind,
    details?: Pick<RoomTextField, "speaker" | "newOverrideOn" | "generated">,
  ) {
    const slot = object(value);
    if (
      !slot ||
      (typeof slot.InputText !== "string" && slot.InputText !== null) ||
      slot.SheetKey ||
      slot.Characteristic
    )
      return;
    const field = `textroom/${module}/${room}/${location.slice(1)}`;
    fields.set(field, {
      text: slot.InputText ?? "",
      kind,
      location: location.slice(1),
      slot,
      ...details,
    });
  }
  function addOptions(
    row: Row,
    path: string,
    property: "Options" | "NOptions" | "Opts",
  ) {
    const options = row[property];
    if (!Array.isArray(options)) return;
    for (const [index, value] of options.entries()) {
      const option = object(value);
      if (!option) continue;
      const prefix = `${path}.${property}[${index}]`;
      add(
        prefix + ".Localization_Description",
        option.Localization_Description,
        "option",
      );
      add(
        prefix + ".Localization_OptionTip",
        option.Localization_OptionTip,
        "option-hint",
      );
    }
  }
  function addGenerated(option: Row, path: string) {
    if (!generate) return;
    for (const line of generate(option))
      add(`${path}.List[${line.index}].Text`, line.slot, line.kind, {
        speaker: line.speaker,
        generated: { ...line, option },
      });
  }
  const editorOnly: string[] = [];
  add(
    ".Room.value.Localization_RoomName",
    config?.Localization_RoomName,
    "room-name",
  );
  visitRecords(data, "", (row, path) => {
    if (
      !path.startsWith(".Design.value.") ||
      (roomType === "VisualRoomConfig" && path.includes(".NodeList[")) ||
      path.includes(".OptLines[") ||
      path.includes(".List[") ||
      editorOnly.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}.`),
      )
    )
      return;
    if (roomType === areaMapRoom || roomType === "TransferMapConfig") {
      if (
        gameTypeName(row.__type) ===
        (roomType === areaMapRoom
          ? "MOD_Data_MapNode"
          : "MOD_Data_TransferMapNode")
      )
        add(path + ".NodeName", row.NodeName, "map-point-name");
      return;
    }
    switch (gameTypeName(row.__type)) {
      case "GamePlayEvent.OptionsToCommandLine": {
        // Run executes TextParser; Options is only used by the editor's conversion button.
        editorOnly.push(`${path}.Options`);
        const live = object(row.TextParser);
        if (live && live.__type == null)
          addGenerated(live, `${path}.TextParser`);
        break;
      }
      case "GamePlayEvent.TextParserOption":
        addGenerated(row, path);
        break;
      case "GamePlayTag.TouchTriggerConfig":
        add(
          path + ".Localization_ButtonName",
          row.Localization_ButtonName,
          "button",
        );
        add(
          path + ".Localization_ButtonDes",
          row.Localization_ButtonDes,
          "button-hint",
        );
        break;
      case "MOD_Data_BaseUnit":
      case "MOD_Data_Node":
      case "MOD_Data_Door":
        add(path + ".NodeName", row.NodeName, "menu-title");
        break;
      case "MOD_Data_Npc":
        add(path + ".NodeName", row.NodeName, "menu-title");
        if (row[npcOverride] == null) {
          add(
            `${path}.${npcOverride}`,
            { TarKey: "", SheetKey: "", InputText: null, Characteristic: null },
            "npc-name",
            { newOverrideOn: row },
          );
        } else add(`${path}.${npcOverride}`, row[npcOverride], "npc-name");
        break;
      case "GamePlayEvent.ShowEventSelectOption":
        add(path + ".Localization_Name", row.Localization_Name, "option-title");
        addOptions(row, path, "Opts");
        break;
      case "GamePlayEvent.ShowSelectPanelOption":
        addOptions(row, path, row.NOptions == null ? "Options" : "NOptions");
        break;
      case "GamePlayEvent.ShowContent":
        if (Array.isArray(row.Localization_ShowDesList)) {
          for (const [index, value] of row.Localization_ShowDesList.entries())
            add(
              `${path}.Localization_ShowDesList[${index}]`,
              value,
              "narration",
            );
        }
        addOptions(row, path, "Options");
        break;
      case "GamePlayEvent.ShowNarratorOption":
        add(path + ".Localization_Des", row.Localization_Des, "narration");
        break;
      case "GamePlayEvent.TimeLine.NpcEachDialogOption":
        if (!Array.isArray(row.Dialogs)) break;
        for (const [index, value] of row.Dialogs.entries()) {
          const line = object(object(value)?.Data);
          if (!line) continue;
          add(
            `${path}.Dialogs[${index}].Data.Localization_DesKey`,
            line.Localization_DesKey,
            line.IsNarrator === true ? "narration" : "dialogue",
            { speaker: object(line.Target_Role) },
          );
        }
    }
  });
  return fields;
}

const switchType = "GamePlayEvent.Transfer.SwitchRoomIndexOption";
const enter = 3;
const rows = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

// BaseMapNodeData.Install and TransferMapNodeData.Install read scene components,
// never the serialized copies held by events. The last node with a key wins.
export function transferMapView(root: Row, positions?: Map<Row, Row>) {
  const room = object(object(root.Room)?.value);
  const transfer = isGameType(room?.__type, "TransferMapConfig");
  // Area maps share the transform bindings but never register in ModuleForm.
  if (!room || (!transfer && (!positions || !isGameType(room.__type, areaMapRoom)))) return;
  const nodes = new Map<unknown, Row>();
  function collect(value: unknown) {
    const go = object(value);
    const components = rows(go?.components).map(object);
    const transform = components.find(c => typeof c?.__type === "string" &&
      ["Transform", "UnityEngine.Transform"].includes(c.__type.split(",")[0]));
    const pos = object(transform?.localPosition);
    for (const row of components) {
      if (!row || !isGameType(row.__type, transfer ? "MOD_Data_TransferMapNode" : "MOD_Data_MapNode")) continue;
      if (pos) positions?.set(row, pos);
      if (!transfer) continue;
      nodes.set(row.Key, {
        NodeKey: row.Key, Name: row.NodeName, BindArea: row.BindMapKey,
        EnterRoomOpt: row.EnterRoomOpt, ExtraDesList: row.ExtraDesList,
        Pos: pos, NodeReference: row.NodeReference,
      });
    }
    rows(go?.children).forEach(collect);
  }
  collect(object(root.Design)?.value);
  if (!transfer) return;
  return {
    MapDataKey: room.RoomKey, Name: room.Localization_RoomName,
    ParentMapKey: room.ParentKey, IsRoot: room.IsRoot, NodeList: [...nodes.values()],
  };
}
const isIndex = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 2147483647;
function directDestination(input: unknown, allowSpawn = false) {
  const target = object(input);
  const node = object(target?.Target_Node);
  const role = object(target?.Target_Role);
  if (
    !target ||
    typeof target.RoomKey !== "string" ||
    !target.RoomKey ||
    (role?.IsHero !== true && role?.IsUseTriggerElement !== true) ||
    node?.IsHero ||
    node?.IsUseTriggerElement ||
    (!allowSpawn && node?.TargetNodeKey) ||
    node?.TargetNpcKey
  )
    return undefined;
  return target;
}
export function mapRoute(
  point: Row,
  visitRecords: (
    data: Row,
    path: string,
    visit: (row: Row, path: string) => void,
  ) => void,
  includeEntry = false,
) {
  if (!includeEntry && !directDestination(point.EnterRoomOpt)) return undefined;
  if (point.OptionsDatas != null && !Array.isArray(point.OptionsDatas))
    return undefined;
  const groups = rows(point.OptionsDatas);
  const actions: Row[] = [],
    entries: Row[] = [];
  visitRecords(
    { groups: groups.filter((group) => object(group)?.EType === enter) },
    "",
    (row) => {
      if (isGameType(row.__type, switchType)) actions.push(row);
      if (isGameType(row.__type, "GamePlayEvent.Transfer.EnterRoomOption"))
        entries.push(row);
    },
  );
  const [entry] = entries;
  const target = directDestination(
    includeEntry && !object(point.EnterRoomOpt)?.RoomKey
      ? entry
      : point.EnterRoomOpt,
    includeEntry,
  );
  if (!target) return undefined;
  if (entry && includeEntry) {
    const group = groups
      .map(object)
      .find((g) => g?.EType === enter && rows(g.Options).includes(entry));
    if (
      entries.length !== 1 ||
      !group ||
      !Array.isArray(group.Checks) ||
      group.Checks.length ||
      entry.RoomKey !== target.RoomKey ||
      !directDestination(entry, true) ||
      (object(entry.Target_Node)?.TargetNodeKey || "") !==
        (object(target.Target_Node)?.TargetNodeKey || "")
    )
      return undefined;
  }
  if (!actions.length)
    return { target, entry, value: JSON.stringify([target.RoomKey, null]) };
  if (actions.length !== 1) return undefined;
  const [action] = actions;
  const group = groups
    .map(object)
    .find((row) => row?.EType === enter && rows(row.Options).includes(action));
  if (
    !group ||
    !Array.isArray(group.Checks) ||
    group.Checks.length ||
    action.RoomKey !== target.RoomKey ||
    action.UseHeroRoom ||
    !isIndex(action.Index)
  )
    return undefined;
  return {
    target,
    entry,
    group,
    action,
    value: JSON.stringify([target.RoomKey, action.Index]),
  };
}
