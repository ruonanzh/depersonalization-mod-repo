import { sceneRef, findSceneTransform, designBranches, loadedRoomRoot, positionInRoot, areaPoint, sceneSpriteFromParts, type RoomAncestors, type RoomNode } from "./room-layout.ts";

type Data = Record<string, any>;
type Path = (string | number)[];
type Location = { source: string; path: Path };

// Each path indexes the ES3 object in roomRecords[source], including numeric child indices.
export function roomStructure(records: Record<string, Data>, branch: number, objects: { source: string; node: string; ref?: string; number: number }[], sourceRoom = false) {
  const nodes: Data[] = [], art: Data[] = [], props: Data[] = [], npcs: Data[] = [], interactions: Data[] = [];
  const mapNodes: { path: Path; ref?: string; name?: string | null; key?: string | null; coordinates?: { x: number; y: number };
    branchId: number | null; inPreviewBranch: boolean; active: boolean }[] = [];
  const pathfinding = { scripts: [] as Location[], roots: [] as Data[], colliders: [] as Data[] };
  const objectKey = (source: string, node: string, ref?: string) => JSON.stringify([source, node, ref]);
  const numbers = new Map(objects.map(o => [objectKey(o.source, o.node, o.ref), o.number]));
  for (const [source, data] of Object.entries(records)) {
    if (data.PathFindScript) pathfinding.scripts.push({ source, path: ["PathFindScript", "value"] });
    function walk(n: RoomNode | undefined, path: Path, node: string, ancestors: RoomAncestors, branches: ReturnType<typeof designBranches>,
      branchId: number | null, inPreviewBranch: boolean, parentActive: boolean, inPathfinding: boolean, gameplay: boolean) {
      if (!n) return;
      const parts = n.components ?? [];
      // The source picker can extract the sprite of an interactive prop. The
      // bound room keeps its existing distinction between scenery and gameplay.
      gameplay ||= parts.some(c => c.IsBornNode || (sourceRoom
        ? /^(MOD_Data_Npc|MOD_Data_Door)(,|$)/.test(c.__type ?? "")
        : /^(MOD_Data_|MOD_Extend_|GamePlayEvent\.|GamePlayTag\.)/.test(c.__type ?? "") || c.EventData));
      const transform = findSceneTransform(parts);
      const scope = transform?._ES3Ref ? branches.get(transform._ES3Ref) : undefined;
      branchId = scope?.index ?? branchId;
      inPreviewBranch = inPreviewBranch && scope?.selected !== false;
      const active = parentActive && (scope ? scope.selected : n.active !== false);
      const hierarchy = [...ancestors, transform];
      const entry = { source, node, ref: sceneRef(n), branchId, inPreviewBranch, active,
        position: positionInRoot({ x: 0, y: 0, z: 0 }, hierarchy) };
      nodes.push({ ...entry, path, transformRef: transform?._ES3Ref, localPosition: transform?.localPosition });
      const pathRoot = path[0] === "PathFind" && path.length === 2;
      const templatePathRoot = path[0] === "SceneTemplate" && n.name === "PathFindRoot";
      if (pathRoot || templatePathRoot) {
        inPathfinding = true;
        pathfinding.roots.push({ ...entry, path });
      }
      const config = parts.find(c => c.Config?.SpriteTexture)?.Config;
      for (const [index, c] of parts.entries()) {
        const type = c.__type?.split(",")[0];
        const component = { ...entry, type, path: [...path, "components", index] };
        if (type === "UnityEngine.SpriteRenderer") {
          const sprite = sceneSpriteFromParts(parts, c, config);
          const number = numbers.get(objectKey(source, node, entry.ref));
          art.push({ ...component, ...sprite, number, enabled: c.enabled });
          if ((path[0] === "Art" || path[0] === "Design" || (sourceRoom && path[0] === "SceneTemplate")) && !inPathfinding && path.length > 2 && active && !gameplay &&
            entry.ref && entry.position && (sprite.resourceKey || sprite.resourcePath || sprite.spriteRef) &&
            c.enabled !== false && !c.forceRenderingOff && (c.color?.a ?? 1) > 0) {
            props.push({ ...entry, ...sprite, number });
          }
        }
        if (inPathfinding && type?.includes("Collider"))
          pathfinding.colliders.push({ ...component, enabled: c.enabled, isTrigger: c.isTrigger });
        if (type === "MOD_Data_Npc") npcs.push({ ...component, key: c.Key || c.RoleKey, roleKey: c.RoleKey, roleConfigId: c.RoleConfigId,
          modelKey: c.ModelRes?.Key, overrideModelName: c.OverrideModelName, hideOnCreate: c.IsHideCreate });
        if (path[0] === "Design" && type === "MOD_Data_MapNode" && data.Room?.value?.__type?.split(",")[0] !== "TransferMapConfig") {
          const p = areaPoint(entry, c);
          mapNodes.push({ path: component.path, ref: c._ES3Ref, name: c.NodeName?.InputText, key: c.Key,
            branchId, inPreviewBranch, active: n.active !== false,
            coordinates: p && { x: p.x * 100, y: p.y * 100 } });
        }
        const tags = c.EventData?.Tags?.Tags ?? [], triggers = c.EventData?.Triggers ?? [];
        if (type === "MOD_Data_Node" || type === "MOD_Data_Door" || type === "MOD_Data_MultipleAreaNode" || tags.length || triggers.length)
          interactions.push({ ...component, key: c.Key, bindNpc: c.BindNpc, isBornNode: c.IsBornNode,
            titles: tags.map(tag => tag?.TipTitle || tag?.Config?.Localization_ButtonName?.InputText).filter(Boolean),
            tagCount: tags.length, triggerCount: triggers.length });
      }
      branches = designBranches(parts.find(c => c.__type?.startsWith("MapRoomDesignRoot,")), branch, branches);
      for (const [i, child] of (n.children ?? []).entries())
        walk(child, [...path, "children", i], node + "/" + child.name, hierarchy, branches, branchId, inPreviewBranch, active, inPathfinding, gameplay);
    }
    for (const key of ["SceneTemplate", "Art", "PathFind", "Design"]) {
      const root = loadedRoomRoot(key, data[key]?.value);
      if (root) walk(root, [key, "value"], key + "/" + root.name, [], new Map(), null, true, true, false, false);
    }
  }
  return { nodes, art, props, pathfinding, npcs, interactions, ...(mapNodes.length ? { mapNodes } : {}) };
}
