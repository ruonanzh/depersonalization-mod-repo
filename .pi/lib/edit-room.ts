import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rmdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { findProjectRoom, readProjectRoomFile } from "../../tools/project-room-records";
import { roomStructure } from "../../tools/room-structure";
import { sceneRef, designBranches, positionInParent, positionInRoot } from "../../tools/room-layout";
import { spriteComponents, type readRoomProps } from "../../tools/room-props";
import { runAssetWorker } from "./asset-worker";
import { dependencies, applyWrites, type Write } from "./copy-room";
import { gameNotReady, recordedGame } from "./native-runtime";
import { roomConfigRoots, tableFiles } from "../../tools/shipped-configs";
import { es3Document } from "./es3-document";
import { sceneReferences } from "./es3-objects";
import { planTransferMap, transferRegistration } from "./transfer-map";
import { isGameType, newGameType } from "./editor-types";
import { parseCompatibleEs3 } from "./es3";
import { invalidFile, previewAfterSave, roomProjectTree, roomTarget, type RoomTarget } from "./project-room-preview";
import {
  boundProjectParent,
  configDir,
  projectParent,
  PROJECT_NAME,
} from "./native-project";
import { roomReferenceErrors, roomSections as roots } from "./room-design";
import { checkRemoval, otherRemovalRecords } from "./room-removal";
import type { EditedObject } from "../../tools/room-edit-outlines";

type Data = Record<string, any>;
type Path = (string | number)[];
type Position = { x: number; y: number; z: number };
type NodeSnapshot = {name: string; position?: Position};
export type RoomChange =
  | {op: "set"; path: Path}
  | {op: "remove"; nodeRef: string; before: NodeSnapshot}
  | {op: "move" | "place_npc" | "place_prop" | "clone" | "add"; nodeRef: string; before?: NodeSnapshot; after: NodeSnapshot};
export type RoomOperation =
  | { op: "place_npc"; roleKey: string; roleConfigId: number; modelKey?: string; overrideModelName?: string; position: Position }
  | { op: "place_prop"; nodeRef: string; sourceRoomId?: string; name: string; position: Position }
  | { op: "move"; nodeRef: string; position: Position }
  | { op: "remove"; nodeRef: string; keepInteractionRefs?: string[]; removeInteractionRefs?: string[] }
  | { op: "clone"; nodeRef: string; parentRef: string; name: string; position: Position }
  | { op: "add"; parentRef: string; node: Data }
  | { op: "set"; path: Path; value: unknown };

type RoomEdit = RoomTarget & {
  modDir: string;
  branchId?: number;
  path?: Path;
  operations?: RoomOperation[];
};
const idFields = new Set(["_ES3Ref", "goID", "transformID"]);
const keyFields = new Set(["ModuleKey", "RoomKey", "__type", "parent", "components", "children"]);
const forbidden = new Set(["__proto__", "prototype", "constructor"]);
const decimal = /^-?(?:0|[1-9][0-9]*)$/;
const transformOf = (n: Data) =>
  n.components?.find((c: Data) => ["Transform", "UnityEngine.Transform"].includes(c.__type?.split(",")[0]));
const typeOf = (v: Data) => v.__type?.split(",")[0];

function walk(value: unknown, visit: (key: string, value: unknown) => void) {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    visit(key, child);
    walk(child, visit);
  }
}

function safeInput(value: unknown) {
  function check(key: string, child: unknown) {
    if (
      forbidden.has(key) ||
      (typeof child === "number" &&
        (!Number.isFinite(child) || (Number.isInteger(child) && !Number.isSafeInteger(child))))
    )
      throw new Error("INVALID_VALUE: Supply exact large IDs as decimal strings.");
    if (
      idFields.has(key) &&
      child !== null &&
      (typeof child !== "string" || !decimal.test(child) || BigInt(child) < -(1n << 63n) || BigInt(child) >= 1n << 63n)
    )
      throw new Error("INVALID_ID: Use a signed Int64 decimal string.");
  }
  check("", value);
  walk(value, check);
}

function checkedPath(path: Path) {
  if (!path.length || path.some((k) => (typeof k === "string" ? forbidden.has(k) : !Number.isSafeInteger(k) || k < 0)))
    throw new Error("INVALID_PATH: Supply a path into the room record.");
  return path;
}

function locateNode(room: Data, ref: string) {
  if (!decimal.test(ref)) throw new Error("INVALID_ID: Supply the node reference as a decimal string.");
  const matches: { node: Data; path: Path }[] = [];
  function visit(node: Data | undefined, path: Path) {
    if (!node) return;
    if (sceneRef(node) === ref) matches.push({ node, path });
    (node.children ?? []).forEach((child: Data, i: number) => visit(child, [...path, "children", i]));
  }
  for (const root of [...roots,"SceneTemplate"]) visit(room[root]?.value, [root, "value"]);
  if (matches.length !== 1)
    throw new Error("INVALID_NODE: Locate a unique node reference with edit_mod_room or preview_mod_room.");
  return matches[0];
}

function createIds(room: Data) {
  const used = new Set<string>();
  walk(room, (key, value) => {
    if (idFields.has(key) && typeof value === "string") used.add(value);
  });
  return () => {
    let value: string;
    do {
      value = (randomBytes(8).readBigUInt64LE() >> 1n).toString();
    } while (value === "0" || used.has(value));
    used.add(value);
    return value;
  };
}

const zero = { x: 0, y: 0, z: 0 };
const unit = { x: 1, y: 1, z: 1 };
const identity = { ...zero, w: 1 };
type SourceProps = Map<string, ReturnType<typeof readRoomProps>>;

function importParentPath(room: Data, branch: number, npc = false): Path {
  const design = room.Design?.value;
  const config = design?.components?.find((c: Data) => typeOf(c) === "MapRoomDesignRoot");
  const branches = designBranches(config, branch, new Map());
  const selected = design?.children?.findIndex((n: Data) => branches.get(n.transformID??transformOf(n)?._ES3Ref)?.selected);
  if (selected >= 0) return ["Design", "value", "children", selected];
  if (!npc && room.Art?.value) return ["Art", "value"];
  const common = design?.children?.findIndex((n: Data) => config?.Common?._ES3Ref && (n.transformID??transformOf(n)?._ES3Ref) === config.Common._ES3Ref);
  if (npc && !(common >= 0)) throw new Error("INVALID_NPC_PARENT: The room needs a registered design branch or Common group.");
  return common >= 0 ? ["Design", "value", "children", common] : ["Design", "value"];
}

function parentAt(room: Data, path: Path) {
  let parent = room[String(path[0])].value;
  const ancestors = [transformOf(parent)!];
  for (let i = 3; i < path.length; i += 2) {
    parent = parent.children[path[i]];
    ancestors.push(transformOf(parent)!);
  }
  return { parent, ancestors };
}

// Measure the pivot in the same root coordinate system as the panorama.
function nodeSnapshot(room: Data, path: Path): NodeSnapshot {
  const {parent: node, ancestors} = parentAt(room, path);
  const local = ancestors.at(-1)?.localPosition;
  const position = ancestors.length === 1 ? zero : local && positionInRoot(local, ancestors.slice(0,-1));
  return {name: node.name ?? node._ES3Ref, position: position && [position.x,position.y,position.z].every(Number.isFinite) ? position : undefined};
}

// Project definitions override installed definitions. Filenames can differ from CharacterId.
async function characterRecord(roots: string[], id: number) {
  for (const root of roots) {
    const dir = join(root, "Game", "Charator");
    const expected = id + ".txt";
    const files = tableFiles(dir).sort((a, b) => Number(basename(b) === expected) - Number(basename(a) === expected));
    for (const file of files) {
      const row = (parseCompatibleEs3(await readFile(file, "utf8"))?.Data as { value?: Data })?.value;
      if (row?.CharacterId === id) return row;
    }
  }
}

// Keep the source basis even for nested nonuniform scales and rotations. Unity
// cannot represent their composition as a single Transform in the general case.
function spriteHierarchy(doc: ReturnType<typeof es3Document>, sprite: Data, sourceParents: Data[], targetParents: Data[], name: string) {
  const basis: Data[] = [];
  function append(q: Data, s: Data) {
    if (q.x || q.y || q.z || s.x !== 1 || s.y !== 1 || s.z !== 1) basis.push({ localRotation: q, localScale: s });
  }
  for (const t of targetParents.slice(1).reverse()) {
    const s = t.localScale, q = t.localRotation;
    append(identity, { x: 1 / s.x, y: 1 / s.y, z: 1 / s.z });
    append({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, unit);
  }
  for (const t of sourceParents) append(t.localRotation, t.localScale);
  const tr = transformOf(sprite)!;
  let tree = doc.revise(sprite, { name, components: sprite.components.map((c: Data) =>
    c === tr ? doc.revise(c, { localPosition: zero }) : c) });
  for (const axes of basis.reverse()) {
    tree = { name: name + " (transform)", active: true, layer: sprite.layer ?? 0, tag: "Untagged",
      components: [{ __type: "Transform", localPosition: zero, ...axes }], children: [tree] };
  }
  return tree;
}

async function patchRoom(doc: ReturnType<typeof es3Document>, operations: RoomOperation[], branchId: number,
  sources: SourceProps, characters: Map<number, Data>, file: string, loadOther: () => ReturnType<typeof otherRemovalRecords>, editor = false) {
  let room = doc.data;
  const allocate = createIds(room);
  const changes: RoomChange[] = [];
  function replace(value: Data | any[], path: Path, replacement: unknown): Data {
    const [key, ...rest] = path;
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key)) throw new Error("INVALID_PATH: The room path does not exist.");
    const next = rest.length ? replace((value as Data)[key], rest, replacement) : replacement;
    if (!Array.isArray(value)) return doc.revise(value, { [key]: next });
    if (typeof key !== "number") throw new Error("INVALID_PATH: Use a numeric index within an array.");
    return doc.reviseArray(value, value.with(key, next));
  }
  function newNode(source: Data, parent: Data, renameTo?: string, position?: Position): Data {
    const map = new Map<string, string>();
    const assigned = new WeakMap<object, string>();
    function assign(record: Data) {
      const id = allocate();
      assigned.set(record, id);
      const old = record._ES3Ref;
      if (typeof old === "string" && old !== "0") {
        if (map.has(old)) throw new Error("INVALID_NODE: The incoming node has duplicate object IDs.");
        map.set(old, id);
      }
    }
    function prepare(n: Data) {
      if (
        !n ||
        typeof n.name !== "string" ||
        !Array.isArray(n.components) ||
        n.components.filter((c: Data) => ["Transform", "UnityEngine.Transform"].includes(typeOf(c))).length !== 1 ||
        (n.children !== undefined && !Array.isArray(n.children))
      ) {
        throw new Error("INVALID_NODE: Supply a named node with one Transform, components and optional children.");
      }
      assign(n);
      for (const c of n.components) {
        if (typeof c.__type !== "string") throw new Error("INVALID_NODE: Every component needs its ES3 type.");
        assign(c);
      }
      for (const child of n.children ?? []) prepare(child);
    }
    prepare(source);
    const rootTransform = transformOf(source)!;
    const parentTransform = transformOf(parent)?._ES3Ref;
    if (typeof parentTransform !== "string" || !decimal.test(parentTransform))
      throw new Error("INVALID_NODE: The parent needs a valid Transform reference.");
    function remap(value: any): any {
      if (!value || typeof value !== "object") return value;
      if (Array.isArray(value)) {
        const next = value.map(remap);
        return next.every((child, i) => child === value[i]) ? value : doc.reviseArray(value, next);
      }
      const changed: Data = {};
      for (const [key, child] of Object.entries(value)) {
        const next = idFields.has(key) && typeof child === "string" && map.has(child) ? map.get(child) : remap(child);
        if (next !== child) Object.defineProperty(changed, key, { value: next, enumerable: true });
      }
      // A new ID has no previous owner to diff. Update the existing fields
      // of embedded self-links as part of the same remap as their IDs.
      if (map.has(value._ES3Ref) && !assigned.has(value)) {
        if (value._ES3Ref === source._ES3Ref && renameTo && "name" in value) changed.name = renameTo;
        if (value._ES3Ref === rootTransform._ES3Ref) {
          if (position && "localPosition" in value) changed.localPosition = position;
          if ("parent" in value) changed.parent = { _ES3Ref: parentTransform };
        }
      }
      return Object.keys(changed).length ? doc.revise(value, changed) : value;
    }
    function build(n: Data, parentTransform: string, root: boolean): Data {
      const goID = assigned.get(n)!;
      const transform = transformOf(n)!;
      const transformID = assigned.get(transform)!;
      const updated = remap(n);
      return doc.revise(updated, {
        _ES3Ref: goID,
        transformID,
        ...(root && renameTo ? { name: renameTo } : {}),
        components: n.components.map((c: Data, i: number) =>
          doc.revise(updated.components[i], {
            _ES3Ref: assigned.get(c),
            goID,
            ...(c === transform
              ? { parent: { _ES3Ref: parentTransform }, ...(root && position ? { localPosition: position } : {}) }
              : {}),
          }),
        ),
        children: (n.children ?? []).map((child: Data) => build(child, transformID, false)),
      });
    }
    return build(source, parentTransform, true);
  }

  for (const operation of operations) {
    if (operation.op === "set") {
      // Resolve against the current tree: a preceding removal may have shifted the owner.
      const path = sceneReferences(room).resolve(checkedPath(operation.path));
      const destination = path.at(-1) === "RoomKey" && (path.at(-2) === "EnterRoomOpt" ||
        isGameType(path.slice(0, -1).reduce<Data>((row, key) => row?.[key], room)?.__type, "GamePlayEvent.Transfer.EnterRoomOption"));
      if (
        !["Room", ...roots].includes(String(path[0])) ||
        path[1] !== "value" ||
        path.length < 3 ||
        path.some((key) => idFields.has(String(key))) ||
        (keyFields.has(String(path.at(-1))) && !destination) ||
        (typeof path.at(-1) === "number" && ["children", "components"].includes(String(path.at(-2))))
      )
        throw new Error(
          "INVALID_PATH: Set a room or node property. Use a node operation for object identities and hierarchy.",
        );
      safeInput(operation.value);
      walk(operation.value, (key) => {
        if (idFields.has(key) || key === "children" || key === "components")
          throw new Error("INVALID_VALUE: Use a node operation for object identities and hierarchy.");
      });
      room = replace(room, path, operation.value);
      changes.push({ op: operation.op, path });
    } else if (operation.op === "place_npc") {
      const { roleKey, roleConfigId, modelKey, overrideModelName, position } = operation;
      safeInput(position);
      if (!(room.Room.value.ArtBranchConfig?.length ? room.Room.value.ArtBranchConfig : [{BranchId: 0}])
        .some((b: Data) => b.BranchId === branchId)) throw new Error("INVALID_BRANCH: Select a branch from this room.");
      const structure = roomStructure({room}, branchId, []);
      const matches = structure.npcs.filter(n => n.inPreviewBranch && n.roleKey === roleKey);
      if (matches.length > 1 || (matches.length && matches[0].roleConfigId !== roleConfigId))
        throw new Error("NPC_KEY_CONFLICT: The role key already identifies another NPC in this branch.");
      const existing = matches.length ? locateNode(room, matches[0].ref) : undefined;
      const parentPath = existing ? existing.path.slice(0, -2) : importParentPath(room, branchId, true);
      const { parent, ancestors } = parentAt(room, parentPath);
      if (!structure.nodes.some(n => n.ref === sceneRef(parent) && n.active && n.inPreviewBranch))
        throw new Error("INVALID_NPC_PARENT: Select an active design group for the NPC.");
      const local = positionInParent(position, ancestors);
      if (!local) throw new Error("INVALID_TRANSFORM: The NPC parent cannot map the room position to local coordinates.");
      const info = characters.get(roleConfigId)!;
      const prefabKey = modelKey ?? ((!info.RoleModeName || info.RoleModeName === info.ModelPathReference?.Key) ? info.ModelPathReference?.Key : undefined);
      const appearance = modelKey || overrideModelName || !existing ? {
        Model: null, ModelRes: { ReferenceType: 10002, Key: overrideModelName ? null : prefabKey ?? null },
        OverrideModelName: overrideModelName ?? null,
      } : {};
      const npc = existing?.node.components.find((c: Data) => typeOf(c) === "MOD_Data_Npc");
      const key = npc?.Key || roleKey;
      if (structure.npcs.some(n => n.inPreviewBranch && n.ref !== matches[0]?.ref &&
        (n.key === key || n.key === roleKey || n.roleKey === key)))
        throw new Error("NPC_KEY_CONFLICT: The NPC key is already registered in this branch.");
      let ref: string;
      const before = existing && nodeSnapshot(room, existing.path);
      if (existing) {
        const tr = transformOf(existing.node);
        room = replace(room, existing.path, doc.revise(existing.node, { active: true,
          components: existing.node.components.map((c: Data) => c === tr ? doc.revise(c, {localPosition: local}) :
            c === npc ? doc.revise(c, {IsHideCreate: false, ...appearance}) : c) }));
        ref = sceneRef(existing.node)!;
      } else {
        const sibling = parent.children?.flatMap((node: Data) => node.components ?? [])
          .findLast((c: Data) => typeOf(c) === "MOD_Data_Npc");
        const designRoot = room.Design.value.components?.find((c: Data) => typeOf(c) === "MapRoomDesignRoot");
        const npcTag = newGameType("MOD_Data_Npc", sibling?.__type, designRoot?.__type, room.Room.value.__type, room.Room.__type);
        const added = newNode({ name: roleKey, active: true, layer: 0, tag: "Untagged", children: [], components: [
          { __type: "Transform", localPosition: local, localRotation: identity, localScale: unit },
          { __type: npcTag, RoleKey: roleKey, RoleConfigId: roleConfigId, Key: key,
            Type: 1, OriginDir: 1, IsHideCreate: false, SeekerLayer: 1, ...appearance,
            PosData: { IsWorld: false, Pos: zero }, InteractivePosDatas: [], Trans_Nodes: [],
            EventData: { Scenario: null, Search: null, RelationEvent: null, Triggers: [], Tags: { Tags: [], BaseContent: null } } },
        ] }, parent);
        room = replace(room, parentPath, doc.revise(parent, {children: [...(parent.children ?? []), added]}));
        ref = added._ES3Ref;
      }
      const config = room.Room.value;
      if (!config.NpcKeys?.includes(key)) room = replace(room, ["Room", "value"],
        doc.revise(config, {NpcKeys: [...(config.NpcKeys ?? []), key]}));
      changes.push({ op: operation.op, nodeRef: ref, before, after: nodeSnapshot(room, existing?.path ?? [...parentPath,"children",parent.children?.length ?? 0]) });
    } else if (operation.op === "place_prop") {
      safeInput(operation.position);
      const external = operation.sourceRoomId ? sources.get(operation.sourceRoomId)!.find(p => p.ref === operation.nodeRef) : undefined;
      let sprite: Data, parentPath: Path, sourceParents: Data[] = [];
      if (external) {
        const fragment = doc.readFragment(external.text);
        sprite = fragment.sprite;
        sourceParents = fragment.ancestors;
        parentPath = importParentPath(room, branchId);
      } else {
        if (!roomStructure({ room }, branchId, []).props.some(p => p.ref === operation.nodeRef))
          throw new Error("INVALID_PROP: Select a visible sprite reference from roomStructure.props in this room and branch.");
        const { node, path } = locateNode(room, operation.nodeRef);
        sprite = doc.revise(node, { components: spriteComponents(node, true), children: [] });
        parentPath = path.slice(0, -2);
      }
      const { parent, ancestors } = parentAt(room, parentPath);
      const local = positionInParent(operation.position, ancestors);
      if (!local) throw new Error("INVALID_TRANSFORM: The source parent cannot map the room position to local coordinates.");
      const tree = external ? spriteHierarchy(doc, sprite, sourceParents, ancestors, operation.name) : sprite;
      const added = newNode(tree, parent, external ? undefined : operation.name, local);
      room = replace(room, parentPath, doc.revise(parent, { children: [...(parent.children ?? []), added] }));
      let visible = added;
      while (visible.children.length) visible = visible.children[0];
      changes.push({ op: operation.op, nodeRef: visible._ES3Ref, after: nodeSnapshot(room, locateNode(room, visible._ES3Ref).path) });
    } else if (operation.op === "remove") {
      const { node, path } = locateNode(room, operation.nodeRef);
      const npc = node.components?.some((c: Data) => typeOf(c) === "MOD_Data_Npc");
      const removeRefs = new Set(operation.removeInteractionRefs);
      const keepRefs = new Set(operation.keepInteractionRefs);
      const selected = [...removeRefs].map(ref => {
        if (keepRefs.has(ref)) throw new Error("INVALID_REMOVE_TARGET: Choose either keep or remove for each interaction ref.");
        return locateNode(room, ref);
      });
      const { references, unregisterKey, registryEntries, samePositionInteractions } = checkRemoval(room, file, branchId,
        node, path, npc || selected.length ? await loadOther() : [], selected, editor);
      if (references.length || samePositionInteractions.some(i => !keepRefs.has(i.ref) && !removeRefs.has(i.ref)))
        return { blockedRef: operation.nodeRef, references, samePositionInteractions };
      // Removing siblings shifts their ES3 array indices. Resolve the remaining
      // refs against the revised tree, removing nested selections first.
      for (const entry of [{node,path}, ...selected].sort((a,b) => b.path.length - a.path.length)) {
        const ref = sceneRef(entry.node)!;
        const current = locateNode(room, ref);
        const before = nodeSnapshot(room, current.path);
        const parentPath = current.path.slice(0, -2);
        const { parent } = parentAt(room, parentPath);
        room = replace(room, [...parentPath, "children"], doc.reviseArray(parent.children,
          parent.children.filter((child: Data) => child !== current.node)));
        changes.push({op:"remove", nodeRef:ref, before});
      }
      if (registryEntries.length) {
        const surviving: Data[] = [];
        walk(room.Design, (key, value) => {
          if (key === "components" && Array.isArray(value)) surviving.push(...value);
        });
        for (const {field,key} of registryEntries) {
          const list: string[] | undefined = room.Room.value[field];
          const count = surviving.filter(c => field === "DoorKeys"
            ? typeOf(c) === "MOD_Data_Door" && (c.Key || c.SelfKey) === key
            : c.Key === key && typeOf(c) !== "MOD_Data_Npc").length;
          const index = list?.indexOf(key) ?? -1;
          if (list && index >= 0 && list.filter(v => v === key).length > count)
            room = replace(room, ["Room","value",field], doc.reviseArray(list,list.toSpliced(index,1)));
        }
      }
      const keys: string[] | undefined = room.Room?.value?.NpcKeys;
      if (unregisterKey && keys?.includes(unregisterKey)) room = replace(room, ["Room","value","NpcKeys"],
        doc.reviseArray(keys, keys.filter(key => key !== unregisterKey)));
    } else if (operation.op === "move") {
      safeInput(operation.position);
      const { node, path } = locateNode(room, operation.nodeRef);
      const transform = transformOf(node);
      if (!transform) throw new Error("INVALID_NODE: The node needs a Transform.");
      const i = node.components.indexOf(transform);
      const before = nodeSnapshot(room, path);
      room = replace(room, [...path, "components", i, "localPosition"], operation.position);
      changes.push({ op: operation.op, nodeRef: operation.nodeRef, before, after: nodeSnapshot(room, path) });
    } else {
      const { node: parent, path } = locateNode(room, operation.parentRef);
      if (!Array.isArray(parent.children) && !(editor && parent.children == null)) throw new Error("INVALID_NODE: The parent must have a children array.");
      if (operation.op === "clone") safeInput(operation.position);
      else safeInput(operation.node);
      const source = operation.op === "clone" ? locateNode(room, operation.nodeRef).node : operation.node;
      if (operation.op === "clone") walk(source, (key, value) => {
        if (key === "IsBornNode" && value === true)
          throw new Error("INVALID_NODE: The clone contains a spawn point. Move the spawn or select a visible prop.");
      });
      const added =
        operation.op === "clone"
          ? newNode(source, parent, operation.name, operation.position)
          : newNode(source, parent);
      if (editor && operation.op === "add" && path[0] === "Design") {
        const interaction = added.components.find((c: Data) =>
          ["MOD_Data_Node", "MOD_Data_TransferMapNode", "MOD_Data_MapNode"].includes(typeOf(c)));
        if (interaction) {
          const config = room.Room.value;
          const key = interaction.Key || "Interaction_" + added._ES3Ref;
          interaction.Key = key;
          room = replace(room, ["Room", "value"], doc.revise(config, {NodeKeys: [...(config.NodeKeys ?? []), key]}));
        }
      }
      room = replace(room, path, doc.revise(parent, {children: [...(parent.children ?? []), added]}));
      changes.push({ op: operation.op, nodeRef: added._ES3Ref, after: nodeSnapshot(room, [...path,"children",parent.children?.length ?? 0]) });
    }
  }
  return { room, changes };
}

function removesInteractions(op: RoomOperation) {
  return op.op === "remove" && !!op.removeInteractionRefs?.length;
}

// Editor actions edit the supplied draft only. Use the same identity allocator,
 // removal checks and NPC registration as the Agent, without its disk writes.
export async function draftScene({cwd,modRoot,filePath,params}:{cwd:string;modRoot:string;filePath:string;params:{source:string;branch:number;operation:RoomOperation}}) {
  const {source,branch,operation}=params;
  if(typeof source!=="string" || Buffer.byteLength(source)>8*1024*1024 || !Number.isSafeInteger(branch) ||
     !["clone","remove","add","place_npc"].includes(operation.op))throw Error("INVALID_SCENE");
  const doc=es3Document(source,true);
  const characters=new Map<number,Data>();
  if(operation.op==="place_npc"){
    if(!operation.roleKey.trim()||!Number.isSafeInteger(operation.roleConfigId))throw Error("INVALID_NPC");
    if(roomStructure({room:doc.data},branch,[]).npcs.some(n=>n.inPreviewBranch&&n.roleKey===operation.roleKey))
      throw Error("NPC_KEY_CONFLICT");
    const root=join(modRoot,PROJECT_NAME,configDir);
    const game=recordedGame(cwd);
    characters.set(operation.roleConfigId,await characterRecord(game.ok?roomConfigRoots(game.streamingAssets,root).reverse():[root],operation.roleConfigId)??{});
  }
  const patched=await patchRoom(doc,[operation],branch,new Map(),characters,filePath,()=>
    otherRemovalRecords(modRoot,filePath,cwd,removesInteractions(operation)),true);
  if(patched.blockedRef)return {blocked:true, references:patched.references, interactions:patched.samePositionInteractions};
  if(!patched.room)throw Error("INVALID_SCENE");
  const change=patched.changes?.[0];
  return {source:doc.encode(patched.room),nodeRef:change && change.op!=="set" && change.op!=="remove" ? change.nodeRef : undefined};
}

export async function editRoom(cwd: string, entries: readonly unknown[], request: RoomEdit, signal?: AbortSignal) {
  const { branchId = 0, path, operations } = request;
  const target = roomTarget(request);
  if (!target || !Number.isSafeInteger(branchId) || (path && operations))
    throw new Error("INVALID_ROOM: Use valid keys and choose either a read path or edit operations.");
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  // Only a prop import can write outside Config. Check external references lazily on removal.
  const project = !target.file || operations?.some(op => op.op === "place_prop" && op.sourceRoomId !== undefined);
  const npc = operations?.some(op => op.op === "place_npc");
  const entriesInProject = await roomProjectTree(parent, target.file, signal, project ? "project" : npc ? "npc" : "room");
  const root = join(parent, PROJECT_NAME, configDir);
  const location = target.file !== undefined
    ? await readProjectRoomFile(root, target.file)
    : await findProjectRoom(root, target.moduleKey, target.roomKey);
  if (!location) throw new Error(target.file ? invalidFile : "ROOM_NOT_FOUND: Provide the saved module and room keys.");
  const file = ["your_mods", basename(parent), relative(parent, location.file).replaceAll("\\", "/")].join("/");
  if (!operations?.length) {
    const { data } = es3Document(await readFile(location.file, "utf8"), true);
    let value: unknown = data;
    if (path)
      for (const key of sceneReferences(data).resolve(checkedPath(path))) {
        if (!value || typeof value !== "object" || !Object.hasOwn(value, key))
          throw new Error("INVALID_PATH: The room path does not exist.");
        value = (value as Data)[key];
      }
    return {
      file,
      value: path ? value : undefined,
      roomStructure: roomStructure({ [file]: data }, branchId, []),
      errors: [],
    };
  }
  const refs = new Map<string, Set<string>>();
  for (const op of operations) {
    if (op.op !== "place_prop" || op.sourceRoomId === undefined) continue;
    if (!/^[a-f0-9]{24}$/.test(op.sourceRoomId)) throw new Error("INVALID_ROOM_ID: Use a roomId from find_game_asset.");
    const set = refs.get(op.sourceRoomId) ?? new Set();
    set.add(op.nodeRef);
    refs.set(op.sourceRoomId, set);
  }
  const sources: SourceProps = new Map();
  const characters = new Map<number, Data>();
  for (const op of operations) {
    if (op.op !== "place_npc") continue;
    if (!op.roleKey.trim() || !Number.isInteger(op.roleConfigId) || op.roleConfigId < 0 || op.roleConfigId > 2147483647 ||
        (op.modelKey && op.overrideModelName))
      throw new Error("INVALID_NPC: Provide a role key, a valid character ID and at most one model override.");
    const cached = characters.get(op.roleConfigId);
    if (cached && (cached.CharacterId === op.roleConfigId || op.modelKey || op.overrideModelName)) continue;
    const game = recordedGame(cwd);
    const roots = game.ok ? roomConfigRoots(game.streamingAssets, root).reverse() : [root];
    const record = await characterRecord(roots, op.roleConfigId);
    if (!record && !(op.roleConfigId === 0 && (op.modelKey || op.overrideModelName))) {
      if (!game.ok) return {file, errors: [], gameError: gameNotReady(game.reason)};
      throw new Error("CHARACTER_NOT_FOUND: Select a character ID from the game or the bound project.");
    }
    characters.set(op.roleConfigId, record ?? {});
  }
  let assets = "";
  if (refs.size) {
    const game = recordedGame(cwd);
    if (!game.ok) return { file, errors: [], gameError: gameNotReady(game.reason) };
    assets = game.streamingAssets;
    for (const [roomId, ids] of refs) sources.set(roomId, await runAssetWorker<ReturnType<typeof readRoomProps>>(
      { kind: "room-props", assets, roomId, refs: [...ids] }, signal));
  }
  const lock = join(
    parent,
    ".room-edit-" + createHash("sha256").update(location.file.toLowerCase()).digest("hex") + ".lock",
  );
  try {
    await mkdir(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new Error("ROOM_BUSY: Wait for the current edit and retry.");
  }
  const registryLock = join(parent, ".copy-room.lock");
  let registryLocked = false;
  try {
    const original = await readFile(location.file, "utf8");
    const doc = es3Document(original, true);
    let other: ReturnType<typeof otherRemovalRecords> | undefined;
    const jointRemoval = operations.some(removesInteractions);
    const patched = await patchRoom(doc, operations, branchId, sources, characters, file,
      () => other ??= otherRemovalRecords(parent, location.file, cwd, jointRemoval, project ? entriesInProject : undefined, signal));
    if (patched.blockedRef !== undefined) return {file, errors: [], blockedRef: patched.blockedRef,
      references: patched.references, samePositionInteractions: patched.samePositionInteractions};
    const { room, changes } = patched;
    // Validate the serialized room after the writer has ordered component headers.
    const next = doc.encode(room);
    const encoded = es3Document(next, true).data;
    const encodedErrors = roomReferenceErrors(encoded);
    if (encodedErrors.length) return { file, errors: encodedErrors };
    const writes = new Map<string, Write>();
    if (sources.size) {
      try { await mkdir(registryLock); registryLocked = true; }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
        throw new Error("PROJECT_BUSY: Another room copy is in progress.");
      }
      for (const props of sources.values()) for (const prop of props) await dependencies(assets, root, prop, writes);
    }
    const planned = [...writes.values()];
    const projectRoot = join(parent, PROJECT_NAME);
    const transfer = transferRegistration(relative(projectRoot, location.file).replaceAll("\\", "/"), doc.data, encoded);
    if (transfer && entriesInProject.some(e => !e.directory && e.path === transfer.file))
      await planTransferMap(planned, projectRoot, transfer);
    await applyWrites([...planned, { file: location.file, bytes: Buffer.from(next), previous: Buffer.from(original) }], signal);
    const byRef = new Map<string, EditedObject>();
    for (const change of changes) {
      if (change.op === "set") continue;
      const previous = byRef.get(change.nodeRef);
      byRef.set(change.nodeRef, {ref:change.nodeRef,
        name:change.op === "remove" ? change.before.name : change.after.name,
        before:previous?.before ?? Boolean(change.before), after:change.op !== "remove"});
    }
    const objects = [...byRef.values()].filter(o => o.before || o.after);
    const edits = objects.length ? {objects, original:objects.some(o => o.before) ? original : undefined} : undefined;
    const panorama = await previewAfterSave(cwd, entries, {modDir:request.modDir, ...target, branchId, edits}, signal);
    return { file, changes, roomStructure: roomStructure({ [file]: encoded }, branchId, []), errors: [], panorama };
  } finally {
    try {
      if (registryLocked) await rmdir(registryLock);
    } finally {
      await rmdir(lock);
    }
  }
}
