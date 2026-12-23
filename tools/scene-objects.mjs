import {
  positionInRoot,
  positionInParent,
  designBranches,
} from "./room-layout.ts";

// Keep the editable objects in the ES3 document. Rendered prefab children are never written back.
export function sceneObjects(data, branch) {
  const objects = [],
    slots = [],
    refs = new Map();
  for (const section of [
    "Design",
    "Art",
    "SceneTemplate",
    "Light",
    "BattleLight",
    "PathFind",
    "BattleRoot",
  ]) {
    function walk(node, parent, scopes, trail) {
      if (!node) return;
      const parts = node.components ?? [];
      const transform = parts.find(
        (c) => c.__type?.split(",")[0] === "Transform",
      );
      const scope = scopes.get(transform?._ES3Ref);
      if (scope && !scope.selected) return;
      const ancestors = [...(parent?.ancestors ?? []), transform];
      const position = positionInRoot({ x: 0, y: 0, z: 0 }, ancestors);
      const object = {
        node,
        parts,
        parent,
        ancestors,
        transform,
        section,
        trail,
        position,
        links: [],
        slots: [],
        path:
          section === "PathFind" ||
          node.name === "PathFindRoot" ||
          parent?.path,
      };
      objects.push(object);
      if (transform?._ES3Ref)
        refs.set(section + ":" + transform._ES3Ref, object);
      for (const c of parts) {
        const type = c.__type?.split(",")[0];
        if (type === "MapRoomDesignRoot")
          scopes = designBranches(c, branch, scopes);
        if (type === "BattleRoomNodeData") {
          for (const [side, rows] of [
            ["我方", c.HeroPosDatas],
            ["敌方", c.EnemyPosDatas],
            ["观察者", [c.ObserverPosDatas]],
          ])
            for (const row of rows ?? [])
              for (const [i, point] of (row?.PosNodes ?? []).entries())
                if (point)
                  slots.push({
                    side,
                    count: row.Type,
                    index: i + 1,
                    point,
                    section,
                  });
        }
      }
      for (const [i, child] of (node.children ?? []).entries())
        walk(child, object, scopes, trail + "/" + i);
    }
    walk(data[section]?.value, null, new Map(), section);
  }
  for (const slot of slots) {
    const target = refs.get(slot.section + ":" + slot.point._ES3Ref);
    if (target) {
      target.slots.push(slot);
      target.links.push(slot.point);
    }
  }
  return objects;
}
export function moveSceneObject(object, x, y) {
  if (
    !object.parent ||
    !object.transform?.localPosition ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  )
    throw Error("请选择有位置的对象，输入有效数字。");
  const local = positionInParent(
    { x, y, z: object.position.z },
    object.ancestors.slice(0, -1),
  );
  if (!local) throw Error("上级物件的比例为零或位置不完整，无法移动。");
  for (const target of [object.transform, ...object.links])
    if (target.localPosition) Object.assign(target.localPosition, local);
}
export function sceneOverlays(objects) {
  const layers = [];
  for (const object of objects) {
    if (!object.position) continue;
    const { node, parts, position, ancestors } = object;
    const add = (group, name, extra) =>
      layers.push({
        object,
        group,
        name,
        x: position.x,
        y: position.y,
        ...extra,
      });
    for (const { side, count, index } of object.slots)
      add("战斗站位", side + " " + index + " 号位", { side, count, index });
    const point = (x, y) => {
      const p = positionInRoot({ x, y, z: 0 }, ancestors);
      return [p.x, p.y];
    };
    const custom = parts.find((c) =>
      c.__type?.startsWith("CustomLight2D,"),
    )?.Config;
    for (const c of parts) {
      const type = c.__type?.split(",")[0];
      if (type === "UnityEngine.Rendering.Universal.Light2D") {
        const radius = custom?.RadiusOuter ?? c.m_PointLightOuterRadius ?? 1;
        const end = point(radius, 0);
        add("灯光", node.name, {
          component: c,
          custom,
          radius: Math.hypot(end[0] - position.x, end[1] - position.y),
          color: custom?.LightColor ?? c.m_Color,
          intensity: custom?.LightIntensity ?? c.m_Intensity,
        });
      }
      if (
        ![
          "UnityEngine.BoxCollider",
          "UnityEngine.BoxCollider2D",
          "UnityEngine.PolygonCollider2D",
        ].includes(type)
      )
        continue;
      const offset = c.center ?? c.offset ?? { x: 0, y: 0 };
      const polygons = c.points
        ? Array.from(
            { length: c.pathCount || 1 },
            (_, i) => c["path" + i] ?? c.points,
          )
        : c.size
          ? [
              [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
              ].map(([x, y]) => ({
                x: (x * c.size.x) / 2,
                y: (y * c.size.y) / 2,
              })),
            ]
          : [];
      for (const [i, vertices] of polygons.entries()) {
        const points = vertices.map((p) =>
          point(offset.x + p.x, offset.y + p.y),
        );
        add(
          object.path ? "寻路边界" : "碰撞",
          (c.isTrigger ? "触发 · " : "阻挡 · ") + node.name,
          { component: c, points, vertices, polygon: i },
        );
      }
    }
  }
  return layers;
}
