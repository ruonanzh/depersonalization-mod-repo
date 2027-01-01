import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";
import { newSceneRef, sceneObjects } from "./scene-objects.mjs";
import { findSceneTransform, positionInParent, sceneRef, designBranches } from "./room-layout.ts";
import { transferBranches } from "./transfer-map-layout.mjs";

export function addAreaBranch(data) {
  const root = data.Design?.value;
  const design = root?.components?.find(c => gameTypeName(c.__type) === "MapRoomDesignRoot");
  if (!design) return;
  const index = Math.max(0, ...transferBranches(data).map(b => b.BranchId)) + 1;
  const goID = newSceneRef(), transformID = newSceneRef();
  const children = root.children ??= [];
  children.push({
    _ES3Ref: goID, transformID, layer: 0, tag: "Untagged", name: "Branch" + String(index + 1).padStart(2,"0"),
    hideFlags: 0, active: true, children: [], components: [{
      __type:"Transform", _ES3Ref:transformID, goID,
      parent: { _ES3Ref: root.transformID ?? findSceneTransform(root.components)?._ES3Ref },
      localPosition:{x:0,y:0,z:0}, localRotation:{x:0,y:0,z:0,w:1}, localScale:{x:1,y:1,z:1},
      siblingIndex:children.length,
    }],
  });
  (design.BranchDatas ??= []).push({
    Index:index, CanLoopActive:false, IsJoinCheck:false, Checks:[], Node:{_ES3Ref:transformID},
  });
  return index;
}

// The scene draft owns ES3 identities, embedded links and the room's NodeKeys.
// Send copies as additions so the new place can have its own gameplay key.
export function transferPlaceOperation(data, branch, { op, object, name, roomKey, position, common }) {
  if (op === "remove") return { op, nodeRef: sceneRef(object.node) };
  const root = data.Design.value;
  const area = gameTypeName(data.Room.value.__type) === "MapRoomConfig";
  const type = area ? "MOD_Data_MapNode" : "MOD_Data_TransferMapNode";
  const design = root.components.find(c => c.__type?.startsWith("MapRoomDesignRoot,"));
  let parent = common === undefined ? object?.parent : undefined;
  if (!parent) {
    const branches = designBranches(design, branch, new Map());
    const objects = sceneObjects(data, branch);
    const commonRef = design?.Common?._ES3Ref;
    parent = common && commonRef
      ? objects.find(o => o.section === "Design" && o.transform?._ES3Ref === commonRef)
      : branches.size
        ? objects.find(o => o.section === "Design" && branches.get(o.transform?._ES3Ref)?.selected)
        : objects[0];
  }
  if (!parent) return;
  const original = object?.parts.find(c => gameTypeName(c.__type) === type);
  const title = name?.trim() || (original ? (original.NodeName?.InputText || original.Key) + " 副本" : "新地点");
  const used = new Set(data.Room.value.NodeKeys);
  function reserve(node) {
    for (const part of node.components ?? []) if (part.Key) used.add(part.Key);
    for (const child of node.children ?? []) reserve(child);
  }
  reserve(root);
  let key = title;
  for (let i = 2; used.has(key); i++) key = title + "_" + i;
  const manual = area && original?.UseCustomPoint && original.TarUIPos;
  const offset = object?.position;
  const localPosition = manual ? object.transform.localPosition : positionInParent({
    x: position?.x ?? (offset ? offset.x + 0.5 : 0),
    y: position?.y ?? offset?.y ?? 0,
    z: position?.z ?? offset?.z ?? 0,
  }, parent.ancestors);
  if (!localPosition) return;
  const loc = InputText => ({ TarKey: "", SheetKey: "", InputText, Characteristic: null });
  const place = original ? { ...original } : {
    __type: newGameType(type, design?.__type, data.Room.value.__type),
    NodeType: 1, Consume: 0, IsRepeatConsume: false, IsRepeatedly: true,
    EnterRoomOpt: {
      Target_Role: { IsHero: true, IsUseTriggerElement: false, ShowType: 2 },
      RoomKey: roomKey || "",
      Target_Node: { IsHero: false, IsUseTriggerElement: false, TargetNodeKey: "", ShowType: 1 },
      RoleDir: 1,
    },
    DisplayChecks: [], TriggerChecks: [], OptionsDatas: [], AddExtraTips: loc(""),
    ...(!area && {
      NodeReference: { ReferenceType: 0, Key: "" }, IsRoot: false, BindMapKey: "",
      ExtraDesList: [{ Checks: [], Des: loc("") }],
    }),
    NextMapKey: "",
    UseCustomPoint: false, TarUIPos: { x: 0, y: 0, z: 0 },
  };
  if (manual) place.TarUIPos = { ...manual,
    x: position ? position.x * 100 : manual.x + 50, y: position ? position.y * 100 : manual.y };
  Object.assign(place, { Key: key, NodeName: loc(title), IsStartNode: false, IsBornNode: false });
  const transform = object?.transform ?? {
    __type: "Transform", localScale: { x: 1, y: 1, z: 1 }, localRotation: { x: 0, y: 0, z: 0, w: 1 },
  };
  return {
    op: "add", parentRef: sceneRef(parent.node),
    node: {
      _ES3Ref: object?.node._ES3Ref ?? "0", name: "Node_" + title, layer: object?.node.layer ?? 0,
      tag: "Untagged", active: true,
      children: object?.node.children?.filter(child => child._ES3Ref === place.InteractiveTip?._ES3Ref) ?? [],
      components: [{ ...transform, localPosition, siblingIndex: parent.node.children?.length ?? 0 }, place],
    },
  };
}
