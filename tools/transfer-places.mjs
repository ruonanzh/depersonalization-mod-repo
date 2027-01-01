import { newGameType } from "../.pi/lib/editor-types.ts";
import { sceneObjects } from "./scene-objects.mjs";
import { positionInParent, sceneRef, designBranches } from "./room-layout.ts";

// The scene draft owns ES3 identities, embedded links and the room's NodeKeys.
// Send copies as additions so the new place can have its own gameplay key.
export function transferPlaceOperation(data, branch, { op, object, name, roomKey, position }) {
  if (op === "remove") return { op, nodeRef: sceneRef(object.node) };
  const root = data.Design.value;
  const design = root.components.find(c => c.__type?.startsWith("MapRoomDesignRoot,"));
  let parent = object?.parent;
  if (!parent) {
    const branches = designBranches(design, branch, new Map());
    const objects = sceneObjects(data, branch);
    parent = branches.size
      ? objects.find(o => o.section === "Design" && branches.get(o.transform?._ES3Ref)?.selected)
      : objects[0];
  }
  if (!parent) return;
  const original = object?.parts.find(c => c.__type?.startsWith("MOD_Data_TransferMapNode,"));
  const title = name?.trim() || (original ? (original.NodeName?.InputText || original.Key) + " 副本" : "新地点");
  const used = new Set(data.Room.value.NodeKeys);
  function reserve(node) {
    for (const part of node.components ?? []) if (part.Key) used.add(part.Key);
    for (const child of node.children ?? []) reserve(child);
  }
  reserve(root);
  let key = title;
  for (let i = 2; used.has(key); i++) key = title + "_" + i;
  const offset = object?.position;
  const localPosition = positionInParent({
    x: position?.x ?? (offset ? offset.x + 0.5 : 0),
    y: position?.y ?? offset?.y ?? 0,
    z: position?.z ?? offset?.z ?? 0,
  }, parent.ancestors);
  if (!localPosition) return;
  const loc = InputText => ({ TarKey: "", SheetKey: "", InputText, Characteristic: null });
  const place = original ? { ...original } : {
    __type: newGameType("MOD_Data_TransferMapNode", design?.__type, data.Room.value.__type),
    NodeReference: { ReferenceType: 0, Key: "" }, IsRoot: false, BindMapKey: "",
    NodeType: 1, Consume: 0, IsRepeatConsume: false, IsRepeatedly: true,
    EnterRoomOpt: {
      Target_Role: { IsHero: true, IsUseTriggerElement: false, ShowType: 2 },
      RoomKey: roomKey || "",
      Target_Node: { IsHero: false, IsUseTriggerElement: false, TargetNodeKey: "", ShowType: 1 },
      RoleDir: 1,
    },
    DisplayChecks: [], TriggerChecks: [], OptionsDatas: [], AddExtraTips: loc(""),
    ExtraDesList: [{ Checks: [], Des: loc("") }], NextMapKey: "",
    UseCustomPoint: false, TarUIPos: { x: 0, y: 0, z: 0 },
  };
  Object.assign(place, { Key: key, NodeName: loc(title), IsStartNode: false, IsBornNode: false });
  const transform = object?.transform ?? {
    __type: "Transform", localScale: { x: 1, y: 1, z: 1 }, localRotation: { x: 0, y: 0, z: 0, w: 1 },
  };
  return {
    op: "add", parentRef: sceneRef(parent.node),
    node: {
      _ES3Ref: object?.node._ES3Ref ?? "0", name: "Node_" + title, layer: object?.node.layer ?? 0,
      tag: "Untagged", active: true, children: [],
      components: [{ ...transform, localPosition, siblingIndex: parent.node.children?.length ?? 0 }, place],
    },
  };
}
