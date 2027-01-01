import { gameTypeName } from "../.pi/lib/editor-types.ts";
import { findSceneTransform } from "./room-layout.ts";
import { sceneObjects } from "./scene-objects.mjs";

// The design owns the branch list, including branches without artwork or places.
export function transferBranches(data) {
  const root = data.Design?.value;
  const design = root?.components?.find(c => gameTypeName(c.__type) === "MapRoomDesignRoot");
  const art = data.Room.value.ArtBranchConfig ?? [];
  if (!design?.BranchDatas?.length) return art.length ? art : [{ BranchId: 0 }];
  return design.BranchDatas.map(({ Index, Node }) => {
    const child = root.children?.find(n => Node?._ES3Ref && findSceneTransform(n.components ?? [])?._ES3Ref === Node._ES3Ref);
    return { BranchId: Index, title: child?.name?.replace(/^(?:Branch_|\d+-)/, "") };
  });
}

// sceneObjects has already resolved Common, the selected branch and parent transforms.
// The Editor supplies bindings to the original fields. A preview only needs the components.
export function transferNodes(objects, fields) {
  const places = [], events = [];
  for (const object of objects) {
    if (object.section !== "Design") continue;
    for (const c of object.parts) {
      const type = gameTypeName(c.__type);
      if (type !== "MOD_Data_TransferMapNode" && type !== "MOD_Data_MapNode" && !c.EventData) continue;
      const entry = fields ? fields.get(c) : { c, row: c, name: c.Key || object.node.name || "" };
      if (!entry) continue;
      entry.object = object;
      if (type === "MOD_Data_TransferMapNode" && entry.row) places.push(entry);
      else if (type === "MOD_Data_MapNode" || c.EventData) {
        entry.name = entry.name.replace(/^Node_/, "");
        events.push(entry);
      }
    }
  }
  return { places, events };
}

export function transferCaption(item, places) {
  const name = item.row?.NodeName?.InputText || item.name;
  const key = item.c.Key;
  if (!key || key === name || !places.some(p => p !== item && p.row.NodeName?.InputText === name)) return name;
  return name + " · " + (key.startsWith(name + "_") ? key.slice(name.length + 1) : key);
}

export function transferStacks(places) {
  const groups = new Map();
  for (const item of places) {
    const p = item.object.position;
    if (!p) continue;
    const key = Math.round(p.x * 1000) + "/" + Math.round(p.y * 1000);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

export function transferLayout(data, branchId) {
  if (!transferBranches(data).some(b => b.BranchId === branchId)) return;
  const { places } = transferNodes(sceneObjects({ Design: data.Design }, branchId));
  const stacks = transferStacks(places).map(group => group.map(item => {
    const { Key: key, _ES3Ref: ref, NodeReference: icon } = item.c;
    const { x, y } = item.object.position;
    return { key, ref, name: transferCaption(item, places), x, y,
      ...(icon?.ReferenceType === 1012 && icon.Key && { icon: icon.Key }) };
  }));
  return { stacks };
}

export function sceneViewport(points, w, h) {
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.max(top, y);
    bottom = Math.min(bottom, y);
  }
  const scale = points.length
    ? Math.min(
        (w - 54) / Math.max(0.5, right - left),
        (h - 76) / Math.max(0.5, top - bottom),
      )
    : 1;
  const tx = w / 2 - (points.length ? ((left + right) * scale) / 2 : 0);
  const ty = h / 2 - 10 + (points.length ? ((bottom + top) * scale) / 2 : 0);
  return { scale, tx, ty };
}
