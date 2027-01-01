import { readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { parseCompatibleEs3 } from "./es3";
import { sceneReferences } from "./es3-objects";
import { configDir, PROJECT_NAME, projectTree, type ProjectEntry } from "./native-project";
import { independentGuide, sceneRef } from "../../tools/room-layout";
import { roomStructure } from "../../tools/room-structure";

type Data = Record<string, any>;
type Location = (string | number)[];
type RecordFile = { file: string; data: Data };
export type RemovalReference = {
  file: string; path: Location; kind: string; value: string; node?: string; title?: string; targetRef?: string;
};
type SelectedNode = {node: Data; path: Location};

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
    for (const id of new Set<number>((room.Room?.value?.ArtBranchConfig ?? []).map((b: Data) => b.BranchId))) {
      if (id !== branch) inspect(roomStructure({room}, id, []).interactions);
    }
  }
  return [...matches.values()];
}

// Scene instance IDs belong to one ES3 root. NPC keys can also occur
// in module events and shared gameplay configurations.
export async function otherRemovalRecords(parent: string, current: string, cwd: string,
  allModules: boolean, entries?: ProjectEntry[], signal?: AbortSignal): Promise<RecordFile[]> {
  const root = join(parent, PROJECT_NAME);
  const moduleDir = allModules ? configDir + "/GameModules/" : relative(root, dirname(dirname(current))).split("\\").join("/") + "/";
  const dirs = [moduleDir, configDir + "/Game/"];
  const inScope = (path: string) => dirs.some(dir => path.startsWith(dir));
  entries ??= await projectTree(parent, signal, path => inScope(path) || dirs.some(dir => dir.startsWith(path + "/")));
  const result: RecordFile[] = [];
  for (const entry of entries) {
    if (entry.directory || !/[._]txt$/i.test(entry.path) || !inScope(entry.path)) continue;
    const absolute = join(root, entry.path);
    if (absolute === current) continue;
    signal?.throwIfAborted();
    const file = relative(cwd, absolute).split("\\").join("/");
    const data = parseCompatibleEs3(await readFile(absolute, "utf8"));
    if (!data) throw new Error("INVALID_ES3: Cannot check room removal references in " + file);
    result.push({file, data});
  }
  return result;
}

export function checkRemoval(room: Data, file: string, branch: number, target: Data, targetPath: Location,
  other: RecordFile[], selected: SelectedNode[] = [], editor = false) {
  const structure = roomStructure({room}, branch, [], !!room.SceneTemplate);
  const npc = structure.npcs.find(n => n.ref === sceneRef(target) && n.inPreviewBranch);
  // An animated prop can have no static sprite key. Keep the normal branch and interaction checks.
  const animated = editor && target.components?.some((c: Data) => c.__type?.split(",")[0] === "RTECustomAnimConfig");
  const transfer = editor && room.Room?.value?.__type?.startsWith("TransferMapConfig,");
  const area = editor && room.Room?.value?.__type?.startsWith("MapRoomConfig,");
  // Map art can have a dormant root. Its layers are independent of places at the same coordinates.
  const mapLayer = transfer && targetPath[0] === "Art";
  const props = mapLayer ? structure.art : animated ? structure.nodes : structure.props;
  const prop = props.find(p => p.ref === sceneRef(target) && p.inPreviewBranch);
  const place = (transfer || area) && targetPath[0] === "Design" &&
    structure.nodes.some(n => n.ref === sceneRef(target) && n.inPreviewBranch) &&
    target.components?.find((c: Data) => c.__type?.startsWith(area ? "MOD_Data_MapNode," : "MOD_Data_TransferMapNode,"));
  if (targetPath.length < 4 || !(npc || prop || place || (editor && independentGuide(target))))
    throw new Error("INVALID_REMOVE_TARGET: Select an NPC or a prop from the current room branch.");

  const samePositionInteractions = npc || (prop && !mapLayer) ? overlappingInteractions(room, structure, branch, npc ?? prop!, targetPath) : [];
  const references: RemovalReference[] = [];
  const ownedIds = new Map<string,string>();
  const removalRoots = new Set([target, ...selected.map(s => s.node)]);
  const interactionKeys = new Map<string,string>();
  const fallbackPaths = new Map<string,string>();
  const registryEntries: {field: "NodeKeys" | "DoorKeys"; key: string}[] = [];
  if (place?.Key) registryEntries.push({field:"NodeKeys", key:place.Key});
  for (const {node} of selected) {
    const match = samePositionInteractions.find(i => i.ref === sceneRef(node));
    if (!match) throw new Error("INVALID_REMOVE_TARGET: Use a current samePositionInteractions ref.");
    for (const component of node.components ?? []) {
      const type = component.__type?.split(",")[0];
      if (type !== "MOD_Data_Node" && type !== "MOD_Data_Door") continue;
      // FreshRoomNodeKeys registers only explicit nonempty unit keys in NodeKeys.
      if (component.Key) registryEntries.push({field:"NodeKeys", key:component.Key});
      if (type === "MOD_Data_Door" && (component.Key || component.SelfKey))
        registryEntries.push({field:"DoorKeys", key:component.Key || component.SelfKey});
      for (const key of [component.Key, component.SelfKey]) if (key) interactionKeys.set(key, match.ref);
      // BaseUnit.GetKey uses the path under the runtime MapRoot when Key is empty.
      if (type === "MOD_Data_Node" && !component.Key) fallbackPaths.set(match.node.slice(match.node.indexOf("/") + 1), match.ref);
    }
  }
  function collect(node: Data, path: Location, owner: Data, interaction: boolean) {
    for (const id of [node._ES3Ref, node.transformID, ...(node.components ?? []).map((c: Data) => c._ES3Ref)])
      if (id && id !== "0") ownedIds.set(path[0] + ":" + id, sceneRef(owner)!);
    for (const [index, component] of (node.components ?? []).entries()) {
      if (component === place) continue; // The player selected this place, including its events.
      const type = component.__type?.split(",")[0];
      const partPath = [...path, "components", index];
      const selectedComponent = interaction && node === owner && (type === "MOD_Data_Node" || type === "MOD_Data_Door");
      if (component.IsBornNode || (/^MOD_(Data|Extend)_/.test(type) && !selectedComponent && !(node === target && type === "MOD_Data_Npc")))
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
      if (component.EventData && !selectedComponent) events(component.EventData, [...partPath, "EventData"]);
    }
    for (const [index, child] of (node.children ?? []).entries()) {
      const childPath = [...path, "children", index];
      if (removalRoots.has(child)) continue;
      if ((mapLayer ? structure.art : structure.props).some(p => p.ref === sceneRef(child)))
        references.push({file, path:childPath, kind:"child prop", value:sceneRef(child)!, node:child.name});
      collect(child, childPath, owner, interaction);
    }
  }
  collect(target, targetPath, target, false);
  for (const {node, path} of selected) collect(node, path, node, true);
  const keys = new Set([npc?.key, npc?.roleKey].filter(Boolean));
  function scan(record: RecordFile, local: boolean) {
    const { copies } = sceneReferences(record.data);
    // An NPC definition in another room owns that room's local bindings.
    const localKeys = !local && record.data.Design ? new Set(roomStructure({room:record.data}, branch, [])
      .npcs.flatMap(n => [n.key,n.roleKey]).filter(Boolean)) : new Set();
    function walk(value: any, path: Location, node?: string, title?: string) {
      if (!value || typeof value !== "object" || (local && removalRoots.has(value))) return;
      // Keep the link itself. Its payload is checked at the editable owner.
      if (copies.has(value)) value = { _ES3Ref: value._ES3Ref };
      if (value.components && value.name) node = value.name;
      title = value.TipTitle || value.Config?.Localization_ButtonName?.InputText || title;
      for (const [key, child] of Object.entries(value)) {
        const next = [...path, Array.isArray(value) ? Number(key) : key];
        if (child && typeof child === "object") {
          walk(child, next, node, title);
          continue;
        }
        if (typeof child !== "string") continue;
        let kind: string, targetRef: string | undefined;
        const field = Array.isArray(value) ? String(path.at(-1)) : key;
        const owner = local && ["_ES3Ref","goID","transformID"].includes(key) && ownedIds.get(path[0] + ":" + child);
        if (owner) {
          kind = "scene reference";
          targetRef = owner;
        }
        else if (keys.has(child) && !localKeys.has(child) && ["BindNpc","TargetNpcKey","NpcKey","RoleKey"].includes(key) &&
          !(key === "RoleKey" && value.__type?.split(",")[0] === "MOD_Data_Npc")) kind = key;
        else if (selected.length && ["TargetNodeKey","NodeKey","UnitKey","ElementKey","DoorKey","TargetKey",
          "TargetNodeKeys","TargetKeys","EnterNode","LeaveNode"].includes(field)) {
          // Task-chain and transfer-map graph keys use their own namespaces.
          const ownerPath = Array.isArray(value) ? path.slice(0,-1) : path;
          if ((field === "NodeKey" || field === "TargetNodeKeys") &&
            ((ownerPath.at(-2) === "Nodes" && ownerPath.includes("TaskChainConfigs")) ||
              (ownerPath.at(-2) === "NodeList" && ownerPath.includes("TransferMap")) ||
              (field === "NodeKey" && value.ChainKey !== undefined))) continue;
          targetRef = interactionKeys.get(child) ?? fallbackPaths.get(child);
          if (!targetRef && child.startsWith("MapRoot") && child.includes("/"))
            targetRef = fallbackPaths.get(child.slice(child.indexOf("/") + 1));
          if (!targetRef) continue;
          kind = field;
        } else continue;
        references.push({file:record.file, path:next, kind, value:child, node, title, targetRef});
      }
    }
    walk(record.data, []);
  }
  scan({file, data:room}, true);
  if (npc || selected.length) for (const record of other) scan(record, false);
  const unregisterKey = npc && !structure.npcs.some(n => n.ref !== npc.ref && n.key === npc.key) ? npc.key : undefined;
  return {references, unregisterKey, registryEntries, samePositionInteractions};
}
