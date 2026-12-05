import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rmdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { findProjectRoom } from "../../tools/project-room-preview";
import { roomStructure } from "../../tools/room-structure";
import { positionInParent } from "../../tools/room-layout";
import { es3Document } from "./es3-document";
import {
  boundProjectParent,
  configDir,
  isSafeSegment,
  projectParent,
  PROJECT_NAME,
  projectTree,
} from "./native-project";
import { roomReferenceErrors } from "./room-design";

type Data = Record<string, any>;
type Path = (string | number)[];
type Position = { x: number; y: number; z: number };
export type RoomOperation =
  | { op: "place_prop"; nodeRef: string; name: string; position: Position }
  | { op: "move"; nodeRef: string; position: Position }
  | { op: "clone"; nodeRef: string; parentRef: string; name: string; position: Position }
  | { op: "add"; parentRef: string; node: Data }
  | { op: "set"; path: Path; value: unknown };

type RoomEdit = {
  modDir: string;
  moduleKey: string;
  roomKey: string;
  branchId?: number;
  path?: Path;
  operations?: RoomOperation[];
};
const roots = ["Design", "Art", "BattleRoot", "Light", "BattleLight", "PathFind"];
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
    if (node._ES3Ref === ref) matches.push({ node, path });
    (node.children ?? []).forEach((child: Data, i: number) => visit(child, [...path, "children", i]));
  }
  for (const root of roots) visit(room[root]?.value, [root, "value"]);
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

function patchRoom(doc: ReturnType<typeof es3Document>, operations: RoomOperation[], branchId: number) {
  let room = doc.data;
  const allocate = createIds(room);
  const changes: { op: string; nodeRef?: string }[] = [];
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
    const parentTransform = transformOf(parent)?._ES3Ref;
    if (typeof parentTransform !== "string" || !decimal.test(parentTransform))
      throw new Error("INVALID_NODE: The parent needs a valid Transform reference.");
    return build(source, parentTransform, true);
  }

  for (const operation of operations) {
    if (operation.op === "set") {
      const path = checkedPath(operation.path);
      if (
        !["Room", ...roots].includes(String(path[0])) ||
        path[1] !== "value" ||
        path.length < 3 ||
        path.some((key) => idFields.has(String(key))) ||
        keyFields.has(String(path.at(-1))) ||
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
      changes.push({ op: operation.op });
    } else if (operation.op === "place_prop") {
      safeInput(operation.position);
      const structure = roomStructure({ room }, branchId, []);
      if (!structure.props.some(p => p.ref === operation.nodeRef))
        throw new Error("INVALID_PROP: Select a visible sprite reference from roomStructure.props in this room and branch.");
      const { node, path } = locateNode(room, operation.nodeRef);
      const parentPath = path.slice(0, -2);
      let parent = room[String(path[0])].value;
      const ancestors = [transformOf(parent)!];
      for (let i = 3; i < parentPath.length; i += 2) {
        parent = parent.children[parentPath[i]];
        ancestors.push(transformOf(parent)!);
      }
      const local = positionInParent(operation.position, ancestors);
      if (!local) throw new Error("INVALID_TRANSFORM: The source parent cannot map the room position to local coordinates.");
      // A prop represents the selected sprite. Its colliders, scripts and children belong to the source.
      const components = node.components.filter((c: Data) => c === transformOf(node) ||
        typeOf(c) === "UnityEngine.SpriteRenderer" || c.Config?.SpriteTexture);
      const sprite = doc.revise(node, { components, children: [] });
      const added = newNode(sprite, parent, operation.name, local);
      room = replace(room, [...parentPath, "children"], [...parent.children, added]);
      changes.push({ op: operation.op, nodeRef: added._ES3Ref });
    } else if (operation.op === "move") {
      safeInput(operation.position);
      const { node, path } = locateNode(room, operation.nodeRef);
      const transform = transformOf(node);
      if (!transform) throw new Error("INVALID_NODE: The node needs a Transform.");
      const i = node.components.indexOf(transform);
      room = replace(room, [...path, "components", i, "localPosition"], operation.position);
      changes.push({ op: operation.op, nodeRef: operation.nodeRef });
    } else {
      const { node: parent, path } = locateNode(room, operation.parentRef);
      if (!Array.isArray(parent.children)) throw new Error("INVALID_NODE: The parent must have a children array.");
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
      room = replace(room, [...path, "children"], [...parent.children, added]);
      changes.push({ op: operation.op, nodeRef: added._ES3Ref });
    }
  }
  return { room, changes };
}

export async function editRoom(cwd: string, entries: readonly unknown[], request: RoomEdit, signal?: AbortSignal) {
  const { moduleKey, roomKey, branchId = 0, path, operations } = request;
  if (!isSafeSegment(moduleKey) || !isSafeSegment(roomKey) || !Number.isSafeInteger(branchId) || (path && operations))
    throw new Error("INVALID_ROOM: Use valid keys and choose either a read path or edit operations.");
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  await projectTree(parent, signal);
  const root = join(parent, PROJECT_NAME, configDir);
  const location = findProjectRoom(root, moduleKey, roomKey);
  if (!location) throw new Error("ROOM_NOT_FOUND: Provide the saved module and room keys.");
  const file = relative(cwd, location.file).split("\\").join("/");
  if (!operations?.length) {
    const { data } = es3Document(await readFile(location.file, "utf8"), true);
    let value: unknown = data;
    if (path)
      for (const key of checkedPath(path)) {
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
  const temp = join(dirname(location.file), randomUUID() + ".tmp");
  try {
    const original = await readFile(location.file, "utf8");
    const doc = es3Document(original, true);
    const { room, changes } = patchRoom(doc, operations, branchId);
    const errors = roomReferenceErrors(room);
    if (errors.length) return { file, errors };
    const next = doc.encode(room);
    const encoded = es3Document(next, true).data;
    const encodedErrors = roomReferenceErrors(encoded);
    if (encodedErrors.length) return { file, errors: encodedErrors };
    await writeFile(temp, next, { flag: "wx" });
    signal?.throwIfAborted();
    if ((await readFile(location.file, "utf8")) !== original)
      throw new Error("ROOM_CHANGED: Read the current room and retry.");
    await rename(temp, location.file);
    return { file, changes, roomStructure: roomStructure({ [file]: encoded }, branchId, []), errors: [] };
  } finally {
    try {
      await rm(temp, { force: true });
    } finally {
      await rmdir(lock);
    }
  }
}
