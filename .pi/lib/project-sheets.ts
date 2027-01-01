import { profileBook } from "./profile-sheets.ts";
import { gameTypeName, newGameType } from "./editor-types.ts";
import { collectRoomText, mapRoute, transferMapView } from "./room-text-fields.ts";
import { roomEventReader } from "./story-event-text.ts";
import {
  openSheet,
  checkSheetChanges,
  sheetTextChanges,
} from "./sheet-document.ts";
import { projectSheets } from "./project-fields.ts";

export const roomTitles = {
  ExploreRoomConfig: "探索房",
  BattleRoomConfig: "战斗房",
  TextRoomConfig: "文字房",
  MeshRoomConfig: "规则地图房",
  VisualRoomConfig: "视角房",
  MapRoomConfig: "区域地图",
  TransferMapConfig: "传送地图",
};
function visitSheetRows(row, path, visit) {
  if (!row || typeof row !== "object") return;
  if (Array.isArray(row))
    return row.forEach((child, i) =>
      visitSheetRows(child, path + "[" + i + "]", visit),
    );
  visit(row, path);
  for (const [k, v] of Object.entries(row))
    visitSheetRows(v, path + "." + k, visit);
}
// Keep ES3 tokens and identities on the original objects. Expose only the
// relevant properties of nested components to the form.
function sheetView(row, keys, optional = []) {
  const view = {};
  for (const k of new Set([...keys, ...optional]))
    if (Object.hasOwn(row, k) || optional.includes(k))
      Object.defineProperty(view, k, {
        enumerable: true,
        get: () => row[k],
        set: (v) => {
          row[k] = v;
        },
      });
  return view;
}
// Resolve against the live steps, even when a list was edited after opening.
export function mapDestination(row, blank = false) {
  const route = blank ? { target: row.EnterRoomOpt } : mapRoute(row, visitSheetRows, true);
  if (!route) return;
  const { target, action, entry } = route;
  const link = {
    get RoomKey() { return target.RoomKey; },
    set RoomKey(value) {
      target.RoomKey = value;
      if (action) action.RoomKey = value;
      if (entry) entry.RoomKey = value;
    },
  };
  if (target.Target_Node || entry)
    Object.defineProperty(link, "TargetNodeKey", {
      enumerable: true,
      get: () => target.Target_Node?.TargetNodeKey,
      set(value) {
        (target.Target_Node ??= { ...entry?.Target_Node }).TargetNodeKey = value;
        if (entry?.Target_Node) entry.Target_Node.TargetNodeKey = value;
      },
    });
  return { link, entry, action };
}

export function bindMapDestination(row, node) {
  const direct = row.EnterRoomOpt;
  const travel = row.OptionsDatas?.some(g => g.EType === 3 && g.Options?.length);
  // A selection event doesn't own travel. Keep a new, empty destination editable.
  const blank = !travel && !row.BindMapKey && direct?.RoomKey === "" && direct.Target_Role?.IsHero;
  const route = mapDestination(row, blank);
  const mode = route?.entry ? "event" : route ? "direct" :
    direct?.RoomKey ? "complex" : travel ? "travel" : "none";
  const previous = node.destinationMode;
  Object.defineProperty(node, "destinationMode", { value: mode, configurable: true });
  delete node.EnterRoomOpt;
  delete node.Branch;
  delete node.destination;
  delete node.spawn;
  if (route) {
    Object.defineProperty(node, "EnterRoomOpt", { value: route.link, enumerable: !route.entry, configurable: true });
    if (route.action)
      Object.defineProperty(node, "Branch", { value: sheetView(route.action, ["Index"]), configurable: true });
  } else if (direct?.RoomKey) {
    node.destination = direct.RoomKey;
    node.spawn = direct.Target_Node?.TargetNodeKey;
  }
  return previous !== undefined && previous !== mode;
}
function roomView(root, v, refs) {
  const type = gameTypeName(v.__type),
    view = sheetView(v, Object.keys(v)),
    nodes = [];
  const transforms = new Map(), events = roomEventReader();
  const transferMap = transferMapView(root, transforms);
  const fields = collectRoomText(root, "", "", (x, path, visit) =>
    visitSheetRows(x, path, (row, p) => {
      if (refs.isCopy(row)) return;
      visit(row, p);
      events.story(row, p);
      if (
        !p.startsWith(".Design.value.") ||
        !["MapRoomConfig", "TransferMapConfig"].includes(type) ||
        !(gameTypeName(row.__type) === "MOD_Data_MapNode" ||
          (type === "TransferMapConfig" && gameTypeName(row.__type) === "MOD_Data_TransferMapNode"))
      )
        return;
      const node = sheetView(row, [
        "Key",
        "NodeName",
        "IsStartNode",
        "Consume",
        "IsRepeatConsume",
        "IsRepeatedly",
        "UseCustomPoint",
        "TarUIPos",
        "NextMapKey",
        "DisplayChecks",
        "TriggerChecks",
        "NodeType",
        "AddExtraTips",
        "IsRoot",
        "BindMapKey",
        "NodeReference",
        "ExtraDesList",
      ], ["OptionsDatas"]);
      node.location = p.slice(1);
      Object.defineProperty(node, "_ES3Ref", { value: row._ES3Ref });
      if (transforms.has(row)) node.Position = transforms.get(row);
      bindMapDestination(row, node);
      nodes.push(node);
    }),
  );
  view.Nodes = nodes;
  // MOD_Data_Room saves this projection in ModuleForm. It isn't another form.
  if (transferMap) Object.defineProperty(view, "transferMap", { value: transferMap });
  view.EventLines = events.remaining(fields);
  view.Lines = [...fields.values()]
    .filter(
      (f) =>
        !["room-name", "map-point-name"].includes(f.kind) && !f.newOverrideOn,
    )
    .map(({ kind, slot, location, speaker }) => ({
      kind,
      slot,
      location,
      ...(speaker
        ? { speakerName: speaker.IsHero ? "主角" : speaker.TargetNpcKey }
        : {}),
    }));
  return view;
}
export function projectDefinition(id, rules = profileBook(id)) {
  const spec = projectSheets[id];
  function project(root, sourceMode, refs) {
    if (id === "room" && root.SceneTemplate?.value && !root.Room)
      return {
        __type: "SceneTemplate",
        TemplateName: root.Data?.value?.TemplateName,
        Lines: [],
        Nodes: [],
      };
    const wrapper = root?.[spec.root ?? "Data"],
      v = wrapper?.value,
      tag = v?.__type ?? wrapper?.__type;
    const type = gameTypeName(tag);
    // The path glob also sees unsupported room types. Keep their raw editor usable.
    if (
      id === "room" &&
      sourceMode &&
      type?.endsWith("RoomConfig") &&
      !Object.hasOwn(roomTitles, type)
    )
      return { Lines: [], Nodes: [] };
    if (
      !v ||
      typeof v !== "object" ||
      (id === "room"
        ? !Object.hasOwn(roomTitles, type)
        : id === "voice_list"
          ? !Array.isArray(v) || !tag?.includes("[[VoiceDubbingForm,")
          : !(spec.variants
              ? Object.hasOwn(spec.variants, type)
              : type === spec.type))
    )
      throw Error("此文件不属于" + spec.title + "，请查看源码。");
    if (
      spec.key &&
      (spec.stringKey
        ? typeof v[spec.key] !== "string" || !v[spec.key]
        : !Number.isInteger(v[spec.key]))
    )
      throw Error("请核对" + spec.title + "的标识。");
    if (id === "voice_list") return { Modules: v };
    if (id === "room") return roomView(root, v, refs);
    if (id === "module") {
      const view = sheetView(v, Object.keys(v), ["IntroduceConfig", "MeshMap", "Shop"]);
      return Object.defineProperty(view, "Records", {
        enumerable: true,
        get: () => root.ModuleRecord?.value,
        set(record) {
          const sheet = (root.ModuleRecord ??= {
            __type: newGameType("BaseSheetData", wrapper.__type, tag),
          });
          record.__type ??= newGameType("RecordSignConfig", sheet.__type, tag);
          record.ModuleKey ??= v.ModuleKey;
          sheet.value = record;
        },
      });
    }
    if (id === "registry")
      return sheetView(
        v,
        Object.keys(v.ResourceMap ?? {}).length
          ? ["ResourceMap"]
          : Object.keys(v).filter((k) => k !== "ResourceMap"),
      );
    return v;
  }
  const check = (data, before) => checkSheetChanges(data, before, rules);
  return {
    id,
    check,
    open(source, sourceMode = false) {
      let scene;
      const model = openSheet(
        source,
        () => {},
        check,
        (root, refs) => {
          if (id === "room") scene = root;
          return project(root, sourceMode, refs);
        },
        id === "room",
      );
      if (scene) model.scene = scene;
      return model;
    },
    textChanges: (a, b) =>
      sheetTextChanges(
        id,
        a.Data.value,
        b.Data.value,
        spec.table ? rules : undefined,
      ),
  };
}
