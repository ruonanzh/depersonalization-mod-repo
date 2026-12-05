import { readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { parseEs3 } from "./es3";
import { configDir, PROJECT_NAME } from "./native-project";
import { roomStructure } from "../../tools/room-structure";

type Data = Record<string, any>;
type Location = (string | number)[];
type RecordFile = { file: string; data: Data };
export type RemovalReference = {
  file: string; path: Location; kind: string; value: string; node?: string; title?: string;
};

type Point = { x: number; y: number; z: number };
function samePosition(a?: Point, b?: Point) {
  // Parent transforms can introduce rounding error at the same room position.
  return a && b && Math.abs(a.x - b.x) <= 1e-6 && Math.abs(a.y - b.y) <= 1e-6 && Math.abs(a.z - b.z) <= 1e-6;
}

function overlappingInteractions(room: Data, structure: ReturnType<typeof roomStructure>, branch: number,
  target: Data, targetPath: Location) {
  const matches = new Map<string, {ref: string; node: string; key?: string; titles: string[];
    position: Point; branchId: number | null}>();
  function inspect(interactions: Data[]) {
    for (const point of interactions) {
      if (!point.inPreviewBranch || !point.active || !samePosition(target.position, point.position)) continue;
      if (targetPath.every((key, i) => key === point.path[i])) continue;
      if (point.isBornNode && !point.tagCount && !point.triggerCount) continue;
      const previous = matches.get(point.ref);
      if (previous) previous.titles = [...new Set([...previous.titles, ...point.titles])];
      else matches.set(point.ref, {ref:point.ref, node:point.node, key:point.key, titles:point.titles,
        position:point.position, branchId:point.branchId});
    }
  }
  inspect(structure.interactions);
  // Removing a common object also changes each of the room's other branches.
  if (target.branchId === null) {
    for (const id of new Set<number>((room.Room.value.ArtBranchConfig ?? []).map((b: Data) => b.BranchId))) {
      if (id !== branch) inspect(roomStructure({room}, id, []).interactions);
    }
  }
  return [...matches.values()];
}

// Scene instance IDs belong to one serialized room. NPC keys can also occur
// in module events and shared gameplay configurations.
export async function otherRemovalRecords(parent: string, current: string, cwd: string,
  entries: {path: string; directory: boolean}[], signal?: AbortSignal): Promise<RecordFile[]> {
  const root = join(parent, PROJECT_NAME);
  const moduleDir = relative(root, dirname(dirname(current))).split("\\").join("/") + "/";
  const result: RecordFile[] = [];
  for (const entry of entries) {
    if (entry.directory || !/[._]txt$/i.test(entry.path) ||
      !(entry.path.startsWith(moduleDir) || entry.path.startsWith(configDir + "/Game/"))) continue;
    const absolute = join(root, entry.path);
    if (absolute === current) continue;
    signal?.throwIfAborted();
    const file = relative(cwd, absolute).split("\\").join("/");
    const data = parseEs3(await readFile(absolute, "utf8"));
    if (!data) throw new Error("INVALID_ES3: Cannot check room removal references in " + file);
    result.push({file, data});
  }
  return result;
}

export function checkRemoval(room: Data, file: string, branch: number, target: Data, targetPath: Location,
  other: RecordFile[]) {
  const structure = roomStructure({room}, branch, []);
  const npc = structure.npcs.find(n => n.ref === target._ES3Ref && n.inPreviewBranch);
  const prop = structure.props.find(p => p.ref === target._ES3Ref && p.inPreviewBranch);
  if (targetPath.length < 4 || !(npc || prop))
    throw new Error("INVALID_REMOVE_TARGET: Select an NPC or a prop from the current room branch.");

  const references: RemovalReference[] = [];
  const ownedIds = new Set<string>();
  function collect(node: Data, path: Location) {
    for (const id of [node._ES3Ref, node.transformID, ...(node.components ?? []).map((c: Data) => c._ES3Ref)])
      if (id && id !== "0") ownedIds.add(id);
    for (const [index, component] of (node.components ?? []).entries()) {
      const type = component.__type?.split(",")[0];
      const partPath = [...path, "components", index];
      if (component.IsBornNode || (/^MOD_Data_/.test(type) && !(node === target && type === "MOD_Data_Npc")))
        references.push({file, path:partPath, kind:"attached gameplay", value:type, node:node.name});
      // Removing an NPC also removes interactions stored on that same component.
      function events(value: any, eventPath: Location) {
        if (Array.isArray(value) && value.length) {
          references.push({file, path:eventPath, kind:"attached gameplay", value:String(eventPath.at(-1)), node:node.name,
            title:value.map(item => item?.TipTitle ?? item?.Config?.Localization_ButtonName?.InputText).filter(Boolean).join(", ") || undefined});
        } else if (value && typeof value === "object") {
          for (const [key, child] of Object.entries(value)) events(child, [...eventPath, key]);
        } else if (value && ["BaseContent","InputText","TarKey"].includes(String(eventPath.at(-1)))) {
          references.push({file, path:eventPath, kind:"attached gameplay", value:String(value), node:node.name});
        }
      }
      if (component.EventData) events(component.EventData, [...partPath, "EventData"]);
    }
    for (const [index, child] of (node.children ?? []).entries()) {
      const childPath = [...path, "children", index];
      if (structure.props.some(p => p.ref === child._ES3Ref))
        references.push({file, path:childPath, kind:"child prop", value:child._ES3Ref, node:child.name});
      collect(child, childPath);
    }
  }
  collect(target, targetPath);
  const keys = new Set([npc?.key, npc?.roleKey].filter(Boolean));
  function scan(record: RecordFile, local: boolean) {
    // An NPC definition in another room owns that room's local bindings.
    const localKeys = !local && record.data.Design ? new Set(roomStructure({room:record.data}, branch, [])
      .npcs.flatMap(n => [n.key,n.roleKey]).filter(Boolean)) : new Set();
    function walk(value: any, path: Location, node?: string, title?: string) {
      if (!value || typeof value !== "object" || (local && value === target)) return;
      if (value.components && value.name) node = value.name;
      title = value.TipTitle || value.Config?.Localization_ButtonName?.InputText || title;
      for (const [key, child] of Object.entries(value)) {
        const next = [...path, Array.isArray(value) ? Number(key) : key];
        if (child && typeof child === "object") {
          walk(child, next, node, title);
          continue;
        }
        if (typeof child !== "string") continue;
        let kind: string;
        if (local && ["_ES3Ref","goID","transformID"].includes(key) && ownedIds.has(child)) kind = "scene reference";
        else if (keys.has(child) && !localKeys.has(child) && ["BindNpc","TargetNpcKey","NpcKey","RoleKey"].includes(key) &&
          !(key === "RoleKey" && value.__type?.split(",")[0] === "MOD_Data_Npc")) kind = key;
        else continue;
        references.push({file:record.file, path:next, kind, value:child, node, title});
      }
    }
    walk(record.data, []);
  }
  scan({file, data:room}, true);
  if (npc) for (const record of other) scan(record, false);
  const unregisterKey = npc && !structure.npcs.some(n => n.ref !== npc.ref && n.key === npc.key) ? npc.key : undefined;
  return {references, unregisterKey, samePositionInteractions:overlappingInteractions(room, structure, branch, npc ?? prop!, targetPath)};
}
