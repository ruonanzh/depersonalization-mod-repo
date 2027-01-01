import { gameTypeName } from "../.pi/lib/editor-types.ts";
import { areaPoint, findSceneTransform } from "./room-layout.ts";
import { sceneObjects } from "./scene-objects.mjs";
export { areaPoint };

// The design owns the branch list, including branches without artwork or places.
export function transferBranches(data) {
  const root = data.Design?.value;
  const design = root?.components?.find(c => gameTypeName(c.__type) === "MapRoomDesignRoot");
  const art = data.Room.value.ArtBranchConfig ?? [];
  // As in designBranches, a newer registration for the same index wins.
  const nodes = new Map((design?.Branchs ?? []).map((node, index) => [index, node]));
  for (const { Index, Node } of design?.BranchDatas ?? []) nodes.set(Index, Node);
  if (!nodes.size) return art.length ? art : [{ BranchId: 0 }];
  return Array.from(nodes, ([Index, Node]) => {
    const child = root.children?.find(n => Node?._ES3Ref && findSceneTransform(n.components ?? [])?._ES3Ref === Node._ES3Ref);
    return { BranchId: Index, title: child?.name?.replace(/^(?:Branch_|\d+-)/, "") };
  });
}

export function areaBackground(room, index = -1) {
  if (index >= 0) return room.MapBgTrigger?.TriggerDatas?.[index]?.RoomCoverRes;
  return room.MapBgTrigger ? room.MapBgTrigger.DefaultMapBg : room.MapBgRes;
}

// sceneObjects has already resolved Common, the selected branch and parent transforms.
// The Editor supplies bindings to the original fields. A preview only needs the components.
export function transferNodes(objects, fields, area = false) {
  const places = [], events = [];
  const placeType = area ? "MOD_Data_MapNode" : "MOD_Data_TransferMapNode";
  for (const object of objects) {
    if (object.section !== "Design") continue;
    for (const c of object.parts) {
      const type = gameTypeName(c.__type);
      if (type !== "MOD_Data_TransferMapNode" && type !== "MOD_Data_MapNode" && !c.EventData) continue;
      const entry = fields ? fields.get(c) : { c, row: c, name: c.Key || object.node.name || "" };
      if (!entry) continue;
      entry.object = object;
      if (type === placeType && entry.row) places.push(entry);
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

export function transferStacks(places, area = false) {
  const groups = new Map();
  for (const item of places) {
    const p = area ? areaPoint(item.object, item.c) : item.object.position;
    if (!p) continue;
    const key = Math.round(p.x * 1000) + "/" + Math.round(p.y * 1000);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

// The editor's comparison and the tool's PNG use the same pins and label bounds.
export function mapPinLayout(stacks, view = {scale:100,tx:320,ty:180}, width = 640, height = 360) {
  return stacks.map(stack => {
    const first = stack[0];
    const x = view.tx + first.x * view.scale, y = view.ty - first.y * view.scale;
    const label = first.number ? stack.map(p => p.number + " " + p.name).join(" · ") : first.name;
    const labelWidth = Math.min(width, 12 + Array.from(label).reduce((w,c) => w + (c.charCodeAt(0) < 128 ? 8 : 16), 0));
    const center = Math.max(labelWidth / 2, Math.min(width - labelWidth / 2, x));
    // Leave room for both labels when a lower marker also puts its text above it.
    const above = y >= 46 && stacks.some(([other]) => {
      const dy = (first.y - other.y) * view.scale;
      const radius = other.icon ? 19 : 13;
      return dy > 0 && dy < 2 * 43 && Math.abs(center - (view.tx + other.x * view.scale)) < labelWidth / 2 + radius;
    });
    const labelTop = above || y + 43 > height ? y - 43 : y + 19;
    return {stack,x,y,label,labelWidth,center,labelTop};
  });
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
