import {
  backupLight,
  findSceneTransform,
  positionInRoot,
  positionInParent,
  designBranches,
} from "./room-layout.ts";
import { newGameType } from "../.pi/lib/editor-types.ts";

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
      const transform = findSceneTransform(parts);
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
        slots: [],
        path:
          section === "PathFind" ||
          node.name === "PathFindRoot" ||
          parent?.path,
      };
      objects.push(object);
      if (node._ES3Ref) refs.set(section + ":" + node._ES3Ref, object);
      if (transform?._ES3Ref)
        refs.set(section + ":" + transform._ES3Ref, object);
      for (const c of parts) {
        const type = c.__type?.split(",")[0];
        if (type === "RTECustomAnimConfig") object.animation = c;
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
    if (target) target.slots.push(slot);
  }
  // Only link to the live tree in the same ES3 section and visible branch.
  for (const o of objects) for (const c of o.parts) {
    for (const ref of c.Trans_Nodes ?? []) {
      const target = refs.get(o.section + ":" + ref?._ES3Ref);
      if (target && target !== o) (target.referencedBy ??= new Set()).add(o);
    }
    if (c.__type?.split(",")[0] === "PostProcessAutoAdjust")
      for (const ref of c.Lists ?? []) {
        const target = refs.get(o.section + ":" + ref?._ES3Ref);
        if (target) target.autoSwitch = true;
      }
  }
  for (const o of objects) {
    const toggle = !!o.autoSwitch;
    const active = !o.parent || o.node.active !== false;
    o.switchOn = toggle || active;
    o.on = o.parent?.on !== false && o.switchOn;
    o.off = o.parent?.off !== false && !toggle && active;
    o.lightRoot = o.node.name === "LightRoot" || o.parts.some(c => c.__type?.startsWith("MapRoomLightRoot,"))
      ? o.trail : o.parent?.lightRoot ?? o.section;
  }
  return objects;
}

// Keep sorting on the scene sprite. The animation supplies its images and pivot.
export function sceneAnimationParts(name, clip, [renderer, sprite]) {
  sprite.Config.EffectSetConfig = true;
  sprite.Config.IsCustomPivot = false;
  const animation = {
    __type: newGameType("RTECustomAnimConfig", sprite.__type),
    ConfigName: name,
    PlayAnimName: clip ?? "",
    UseSpriteSortConfig: true,
  };
  return [animation, sprite, renderer];
}

export function setLightActive(object, active) {
  object.node.active = active;
}
// Operate on the preview's private records, never the editor's live document.
export function previewObjects(data, shared, branch, root) {
  const templateObjects = sceneObjects(shared ?? {}, branch);
  const objects = [...sceneObjects(data, branch), ...templateObjects];
  const cookies = new Set();
  for (const o of objects) {
    if (o.on && !o.off && o.node.active === false) o.node.active = true;
    for (const c of o.parts) {
      const key = c.Config?.LightSprite?.Key;
      if (key && c.Config.LightType === 2) cookies.add(key);
    }
  }
  const lightSprites = [...cookies].map(key => ({
    root, key, sceneSprite: {resourceKey:key, resourceType:1021},
  }));
  return {objects, lightSprites, templateObjects};
}

// Art, shared content and each story branch are independent editing scopes.
export function sceneGroupRoot(object) {
  if (!object) return;
  let root = object;
  while (root.parent?.parent) root = root.parent;
  if (root.section === "Art") return root.parent ?? root;
  if (root.section === "SceneTemplate" && root.node.name === "ArtRoot") return root;
  if (root.section === "Design" && root.parent?.parts.some(c =>
    c.__type?.split(",")[0] === "MapRoomDesignRoot")) return root;
}

export function reparentSceneObject(item, parent, changePlaceBranch = false) {
  const root = sceneGroupRoot(item), tr = item.transform;
  const at = item.parent?.node.children?.indexOf(item.node) ?? -1;
  if (!root || (!changePlaceBranch && root !== sceneGroupRoot(parent)) || item === root || at < 0 ||
      !parent.transform?._ES3Ref || parent.ancestors.includes(tr) || item.slots.length)
    throw Error("只能在同一布景或分支内移动物件，不能放到自己的子物件里。");
  if (item.parent === parent) return;

  // Common ancestors cancel out. Only the two distinct paths affect local scale.
  const before = item.parent.ancestors, after = parent.ancestors;
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  const from = before.slice(i), to = after.slice(i);
  const pos = item.position && positionInParent(item.position, after);
  if (!pos || !tr.localScale || [...from,...to].some(t =>
    !t?.localScale || !t.localRotation || t.localRotation.x || t.localRotation.y || t.localRotation.z))
    throw Error("这两个分组之间存在旋转或无效缩放，无法保持物件原来的外观。");
  const scale = { ...tr.localScale };
  for (const axis of ["x","y","z"]) {
    for (const t of from) scale[axis] *= t.localScale[axis];
    for (const t of to) scale[axis] /= t.localScale[axis];
  }
  item.parent.node.children.splice(at,1);
  (parent.node.children ??= []).push(item.node);
  tr.parent = { _ES3Ref: parent.transform._ES3Ref };
  Object.assign(tr.localPosition,pos);
  Object.assign(tr.localScale,scale);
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
  Object.assign(object.transform.localPosition, local);
}
export function moveSceneGuide(layer, dx, dy) {
  if (layer.station) {
    layer.station.Pos.x += dx;
    layer.station.Pos.y += dy;
    return;
  }
  const { position, ancestors } = layer.object;
  const p = positionInParent(
    { ...position, x: position.x + dx, y: position.y + dy },
    ancestors,
  );
  if (!p) throw Error("上级物件的比例为零或位置不完整，无法移动。");
  const offset = layer.component.offset ?? layer.component.center;
  offset.x += p.x;
  offset.y += p.y;
}
export function sceneOverlays(objects, walkMask) {
  const backups = new Set();
  for (const o of objects) {
    if (o.node.name === "LightRoot" || o.parts.some(c => c.__type?.startsWith("MapRoomLightRoot,")))
      backups.add(backupLight(o.node));
  }
  const layers = [],
    units = new Map();
  for (const o of objects)
    for (const c of o.parts) {
      if (
        c.EventData ||
        /^MOD_Data_(Node|Door|Npc|MultipleAreaNode)(,|$)/.test(c.__type)
      ) {
        if (c._ES3Ref) units.set(o.section + ":" + c._ES3Ref, o);
        units.set(o, o);
      }
    }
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
    const link = parts.find(
      (c) => c.__type?.split(",")[0] === "MOD_Extend_Link",
    );
    const owner = link
      ? (units.get(object.section + ":" + link.LinkElement?._ES3Ref) ??
        units.get(object) ??
        units.get(object.parent))
      : units.get(object);
    const boxes = new Map();
    for (const c of parts) {
      const type = c.__type?.split(",")[0];
      // GetDataPos adds a world-space offset without applying rotation or scale.
      for (const [i, station] of [
        c.PosData,
        ...(c.InteractivePosDatas ?? []),
      ].entries()) {
        const p = station?.Pos;
        if (!p || (!p.x && !p.y && !p.z)) continue;
        add(
          "互动时的玩家站立位置",
          (c.NodeName?.InputText || c.SelfKey || c.Key || node.name) +
            " · " +
            (i || "主站位"),
          {
            component: c,
            station,
            number: i,
            owner: object,
            componentIndex: parts.indexOf(c),
            x: p.x + (station.IsWorld ? 0 : position.x),
            y: p.y + (station.IsWorld ? 0 : position.y),
          },
        );
      }
      if (type === "UnityEngine.Rendering.Universal.Light2D") {
        const radius = custom?.RadiusOuter ?? c.m_PointLightOuterRadius ?? 1;
        const end = point(radius, 0);
        const backup = backups.has(c);
        const tint = custom?.LightColor ?? c.m_Color ?? {r:1,g:1,b:1};
        const [ax,ay] = point(1,0), [bx,by] = point(0,1);
        const lightType = c.m_LightType;
        const switches = [];
        if (!backup)
          for (let o = object; o; o = o.parent) {
            switches.push({trail:o.trail, active:o.switchOn});
            if (o.trail === object.lightRoot) break;
          }
        add("灯光", backup ? "备用全局光" : node.name, {
          light: {
            type: lightType, root: object.lightRoot, backup, switches,
            on: backup ? object.parent?.on !== false : object.on,
            off: backup ? object.parent?.off !== false : object.off,
            x: position.x, y: position.y,
            basis: [ax-position.x,ay-position.y,bx-position.x,by-position.y],
            color: [tint.r,tint.g,tint.b], alpha: tint.a ?? 1,
            power: custom?.LightIntensity ?? c.m_Intensity ?? 1,
            ids: c.m_ApplyToSortingLayers ?? [0],
            style: c.m_BlendStyleIndex ?? 0, order: custom?.LightOrder ?? c.m_LightOrder ?? 0,
            over: c.m_OverlapOperation ?? 0,
            r: radius, inner: custom?.RadiusInner ?? c.m_PointLightInnerRadius ?? 0,
            angle: custom?.OuterSpotAngle ?? c.m_PointLightOuterAngle ?? 360,
            innerAngle: custom?.InnerSpotAngle ?? c.m_PointLightInnerAngle ?? 360,
            fall: custom?.FalloffStrength ?? c.m_FalloffIntensity ?? 0.5,
            edge: c.m_ShapeLightFalloffSize ?? 0,
            shape: c.m_ShapePath?.map(p => [p.x,p.y]) ?? [],
            cookie: lightType === 2 ? custom?.LightSprite?.Key : undefined,
          },
          backup,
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
        const box = type === "UnityEngine.BoxCollider";
        const obstacle =
          !box &&
          Number.isInteger(node.layer) &&
          !!(walkMask & (1 << node.layer));
        const group =
          box && owner ? "互动范围" : obstacle ? "禁行区域" : "辅助框";
        const signature =
          box && JSON.stringify([c.center, c.size, c.enabled, c.isTrigger]);
        if (signature && boxes.has(signature)) {
          boxes.get(signature).components.push(c);
          continue;
        }
        const event = owner?.parts.find((p) => p.EventData);
        const name =
          group === "互动范围"
            ? event?.NodeName?.InputText ||
              event?.SelfKey ||
              event?.Key ||
              owner.node.name
            : node.name;
        add(group, name, {
          component: c,
          components: [c],
          points,
          vertices,
          polygon: i,
          owner: group === "互动范围" ? owner : undefined,
          componentIndex: parts.indexOf(c),
        });
        if (signature) boxes.set(signature, layers.at(-1));
      }
    }
  }
  return layers;
}

// Relationships affect navigation only. Never use proximity for writes.
export function sceneRelations(selected, layers) {
  const rows = [],
    seen = new Set([selected.id]),
    owner = selected.owner ?? selected.object;
  const identity = (o) =>
    o?.parts.find((c) => c.__type?.split(",")[0] === "MOD_Data_Npc");
  const bound = (a, b) => {
    const npc = identity(b);
    return (
      npc &&
      a?.parts.some(
        (c) =>
          c.BindNpc && (c.BindNpc === npc.RoleKey || c.BindNpc === npc.Key),
      )
    );
  };
  const category = (l) =>
    l.group === "交互点" || l.group === "人物"
      ? "event"
      : l.points
        ? l.group
        : "art";
  const point = (l) => l.points || l.corners || [[l.x, l.y]];
  const rect = (l) => {
    let xs = point(l).map((p) => p[0]),
      ys = point(l).map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const anchor = selected.owner
    ? (layers.find((l) => l.object === owner && l.group === "交互点") ??
      selected)
    : selected;
  const [x, y, X, Y] = rect(anchor);
  for (const l of layers) {
    if (seen.has(l.id) || l.side) continue;
    const other = l.owner ?? l.object;
    const reference = other?.referencedBy?.has(owner) ? "关联物件" :
      owner?.referencedBy?.has(other) ? "引用这里的节点" : undefined;
    if (reference) {
      if (l.internal || l.actor || l.points || l.station || seen.has(other)) continue;
      seen.add(other);
    } else if (l.treeOnly || selected.treeOnly || l.group === "灯光" || selected.group === "灯光") continue;
    const linked = !!(
      owner &&
      other &&
      (bound(owner, other) || bound(other, owner))
    );
    const direct = reference || linked || (owner && owner === other);
    if (
      !direct &&
      (l.station ||
        l.group === "辅助框" ||
        l.group === "互动范围" ||
        selected.group === "辅助框" ||
        (category(l) === category(anchor) &&
          !(anchor.group === "人物" && l.group === "交互点")))
    )
      continue;
    const [u, v, U, V] = rect(l);
    const distance = Math.hypot(
      Math.max(0, x - U, u - X),
      Math.max(0, y - V, v - Y),
    );
    if (
      !direct &&
      (distance > 1 || Math.max(U - u, V - v) > 4 || Math.max(X - x, Y - y) > 4)
    )
      continue;
    seen.add(l.id);
    rows.push({ layer: l, nearby: !direct, bound: linked, reference, distance });
  }
  const counts = new Map();
  return rows
    .sort(
      (a, b) => Number(a.nearby) - Number(b.nearby) || a.distance - b.distance,
    )
    .filter((r) => {
      if (!r.nearby || r.layer.group === "交互点") return true;
      const k = category(r.layer);
      counts.set(k, (counts.get(k) || 0) + 1);
      return counts.get(k) <= 2;
    });
}

export function scenePictureTarget(object, layer, objects) {
  if (
    !layer.textureKey ||
    object.animation || layer.npc || layer.maskSource ||
    object.parts.some(c => c.__type?.split(",")[0] === "PlaySpriteAnimation") ||
    object.parts.filter((c) => c.__type?.includes("SpriteRenderer")).length !==
      1
  )
    return;
  const candidates = object.parts.filter((c) => c.Config?.SpriteTexture);
  const path = object.parts.find(c => c.__type?.startsWith("EasySave_Sprite,"));
  if (!candidates.length) {
    const sprite = object.parts.find(c => c.__type?.includes("SpriteRenderer"));
    if (object.node?._ES3Ref && !sprite.drawMode && (path?.ResPath || sprite.sprite?._ES3Ref))
      return path ?? sprite;
    return;
  }
  if (candidates.length !== 1) return;
  const [component] = candidates;
  const { Config: cfg, _ES3Ref: id } = component;
  if (
    !id ||
    id === "0" ||
    cfg.EffectSetConfig ||
    cfg.RenderDrawMode ||
    ![1020,1021].includes(cfg.SpriteTexture.ReferenceType) ||
    (cfg.SpriteTexture.Key || path?.ResPath) !== layer.textureKey
  )
    return;
  if (
    objects.some((o) =>
      o.parts.some((c) => c !== component && c._ES3Ref === id),
    )
  )
    return;
  return component;
}

export function newSceneRef() {
  return (crypto.getRandomValues(new BigUint64Array(1))[0] >> 1n || 1n).toString();
}

// EasySave_Sprite only fills an empty renderer. A registered texture can
// overwrite it later, so keep a single source on the existing object.
export function replaceScenePicture(object, target, layer, key, tag, resourcePath, textureType = layer.textureType) {
  const parts = object.parts;
  const sprite = parts.find(c => c.__type?.includes("SpriteRenderer"));
  const path = parts.find(c => c.__type?.startsWith("EasySave_Sprite,"));
  if (resourcePath || path || target === sprite) sprite.sprite = null;
  if (path && resourcePath) {
    path.ResPath = resourcePath;
    if (target.Config) parts.splice(parts.indexOf(target), 1);
    return;
  }
  if (!resourcePath && target.Config) {
    if (path) parts.splice(parts.indexOf(path), 1);
    target.Config.SpriteTexture.Key = key;
    if (textureType != null) target.Config.SpriteTexture.ReferenceType = textureType;
    return;
  }
  const { x = 0.5, y = 0.5 } = layer.anchor ?? {};
  const source = {
    __type: newGameType(resourcePath ? "EasySave_Sprite" : "CustomSpriteRenderEditor", target.__type, tag),
    _ES3Ref: newSceneRef(),
    goID: object.node._ES3Ref,
  };
  if (resourcePath) source.ResPath = resourcePath;
  else source.Config = {
      SpriteTexture: { ReferenceType: textureType, Key: key },
      SortName: sprite.sortingLayerName ?? "Default", SortOrder: sprite.sortingOrder ?? 0,
      FlipX: !!sprite.flipX, FlipY: !!sprite.flipY,
      SpriteColor: { r:1, g:1, b:1, a:1, ...sprite.color },
      SpriteMaskMode: sprite.maskInteraction ?? 0,
      IsCustomPivot: x !== 0.5 || y !== 0.5, SpritePivot: { x, y },
      RenderDrawMode: 0, SpriteSizeX: 1, SpriteSizeY: 1,
      StartSpriteSize: sprite.size ?? { x:1, y:1 },
  };
  if (target === sprite) parts.push(source);
  else parts[parts.indexOf(target)] = source;
}

// Input is the canvas draw order within a sorting layer, back to front.
export function moveMapLayer(layers, target, step) {
  const at = layers.indexOf(target);
  if (at < 0 || !step || !layers[at + step]) return false;
  const i = Math.min(at, at + step);
  const a = layers[i].depth.order, b = layers[i + 1].depth.order;
  function set(layer, order) {
    const sprite = layer.object.parts.find(c => c.__type?.includes("SpriteRenderer"));
    const config = layer.object.parts.find(c => c.Config?.SpriteTexture)?.Config;
    layer.depth.order = sprite.sortingOrder = order;
    if (config) config.SortOrder = order;
  }
  if (a !== b && layers[i - 1]?.depth.order !== a && layers[i + 2]?.depth.order !== b) {
    set(layers[i], b);
    set(layers[i + 1], a);
  } else {
    // Equal orders are settled by position. Make room on the side with fewer collisions.
    function shift(from, dir) {
      let order = layers[from + dir].depth.order + dir;
      const edits = [[layers[from], order]];
      for (let j = from + 2 * dir; layers[j] && (layers[j].depth.order - order) * dir <= 0; j += dir) {
        order += dir;
        edits.push([layers[j], order]);
      }
      return edits;
    }
    const forward = shift(at, step), back = shift(at + step, -step);
    for (const [layer, order] of forward.length <= back.length ? forward : back) set(layer, order);
  }
  return true;
}
