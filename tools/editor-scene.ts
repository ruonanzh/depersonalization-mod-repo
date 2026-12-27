import { inflateRawSync } from "node:zlib";
import { sceneObjects, sceneOverlays } from "./scene-objects.mjs";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, sep, basename } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import {
  previewCatalog,
  previewDirectory,
  cachePng,
} from "./asset-previews.ts";
import { findRecord } from "./project-room-preview.ts";
import { roomConfigRoots } from "./shipped-configs.ts";
import { branchScene, designBranches, roomLayers } from "./room-layout.ts";
import { roomStructure } from "./room-structure.ts";
import { npcModelResolver } from "./room-npc-model.ts";
import {
  localRoomSprite,
  placement,
  roomSprites,
  spriteIdentity,
} from "./room-preview.ts";

// A* stores graph settings in small graphN.json members. Read only those
// headers in the shipped ZIP format. Unknown formats remain unclassified.
function walkLayers(encoded: unknown) {
  if (typeof encoded !== "string") return;
  const zip = Buffer.from(encoded, "base64");
  let mask = 0;
  const grids = [];
  try {
    for (
      let p = 0;
      p + 30 <= zip.length && zip.readUInt32LE(p) === 0x04034b50;
    ) {
      const nameEnd = p + 30 + zip.readUInt16LE(p + 26);
      const start = nameEnd + zip.readUInt16LE(p + 28),
        end = start + zip.readUInt32LE(p + 18);
      if (end > zip.length || zip.readUInt16LE(p + 6) & 8) return;
      if (/^graph\d+\.json$/.test(zip.toString("utf8", p + 30, nameEnd))) {
        const bytes = zip.subarray(start, end),
          method = zip.readUInt16LE(p + 8);
        const json =
          method === 8
            ? inflateRawSync(bytes, { maxOutputLength: 65536 })
            : method === 0 && bytes.length <= 65536
              ? bytes
              : null;
        if (!json) return;
        const {
          collision: c,
          unclampedSize: size,
          center,
          nodeSize: step,
          rotation,
          aspectRatio,
          isometricAngle,
        } = JSON.parse(json.toString());
        const active = c?.use2D && c.collisionCheck ? c.mask?.value : 0;
        mask |= active;
        if (
          [size?.x, size?.y, step].every((n) => Number.isFinite(n) && n > 0) &&
          Number.isFinite(center?.x) &&
          Number.isFinite(center.y)
        ) {
          grids.push({
            width: size.x,
            height: size.y,
            x: center.x,
            y: center.y,
            step,
            mask: active,
            aligned:
              rotation?.x === -90 &&
              rotation.y === 270 &&
              rotation.z === 90 &&
              !isometricAngle &&
              aspectRatio === 1,
          });
        }
      }
      p = end;
    }
    return { mask, grids };
  } catch {
    return;
  }
}

type Input = {
  assets?: string;
  root: string;
  file: string;
  branch: number;
  source?: string;
  drafts?: { key: string; width: number; height: number }[];
};
export async function editorScene({
  assets,
  root,
  file,
  branch,
  source,
  drafts = [],
}: Input) {
  const read = (f: string) => parseCompatibleEs3(readFileSync(f, "utf8"));
  const data = source === undefined ? read(file) : parseCompatibleEs3(source);
  const template = !!data?.SceneTemplate?.value && !data.Room;
  const room = template
    ? { RoomKey: data?.Data?.value?.TemplateName }
    : data?.Room?.value;
  if (
    !data ||
    (!template &&
      !["ExploreRoomConfig", "BattleRoomConfig"].includes(
        room?.__type?.split(",")[0],
      ))
  )
    return;
  const scene = branchScene(room.ArtBranchConfig, branch);
  const roots = assets ? roomConfigRoots(assets, root) : ["", root];
  let sceneFile: string | undefined,
    origin = "";
  if (scene)
    for (const dir of [root, ...roots.slice(0, -1).filter(Boolean)]) {
      const match = await findRecord(
        join(dir, "Game", "SceneTemplate"),
        "Data",
        "TemplateName",
        scene,
      );
      if (match) {
        if (
          !match.summaryOnly &&
          realpathSync(match.file).startsWith(realpathSync(dir) + sep)
        )
          sceneFile = match.file;
        origin =
          dir === root
            ? "当前 Mod"
            : dir === assets
              ? "游戏本体"
              : dir.split(sep).includes("MDJX")
                ? "MDJX"
                : "DLC";
        break;
      }
    }
  // Inspect dormant groups in a private worker copy. Never activate individual
  // children or change the saved room, or the Agent's rendering rules.
  const disabledRoots = (sceneFile ? ["Design"] : ["Design", "Art"]).filter(
    (key) => data[key]?.value?.active === false,
  );
  for (const key of disabledRoots) data[key].value.active = true;
  const design = data.Design?.value?.components?.find(
    (c: { __type?: string }) => c.__type?.startsWith("MapRoomDesignRoot,"),
  );
  const branches = [
    ...new Set(
      [...designBranches(design, branch, new Map()).values()].map(
        (b) => b.index,
      ),
    ),
  ].filter(Number.isSafeInteger);
  const catalog = previewCatalog(
    roots,
    read,
    [1001, 1003, 1004, 1006, 1018, 1020, 1021, 10002],
  );
  const shared = sceneFile ? read(sceneFile) : undefined;
  const objects = [...sceneObjects(data, branch), ...sceneObjects(shared ?? {}, branch)];
  const byTrail = new Map(objects.map(o => [o.trail, o]));
  function lineage(object: any) {
    if (!shared || object?.section !== "SceneTemplate") return;
    const path = [];
    for (let o = object; o?.parent; o = o.parent)
      path.unshift({name:o.node.name, trail:o.trail});
    return path;
  }
  const cookies = new Set<string>();
  for (const o of objects) {
    if (o.on && !o.off && o.node.active === false) o.node.active = true;
    for (const c of o.parts) {
      const key = c.Config?.LightSprite?.Key;
      if (key && c.Config.LightType === 2) cookies.add(key);
    }
  }
  const choice = {
    file,
    root,
    scene,
    sceneFile,
    branch,
    roomId: room.RoomKey,
    name: room.RoomKey,
    exact: true,
    matches: 0,
    template,
  };
  const models = assets
    ? npcModelResolver(assets, roots, catalog.effective)
    : undefined;
  let layout;
  try {
    layout = roomLayers(root, choice, models, [], {
      refs: new Set(),
      record: data,
      shared,
    });
  } finally {
    models?.close();
  }
  const structure = roomStructure({ [relative(root, file)]: data }, branch, []);
  const npcs = structure.npcs.filter((n) => n.active && n.position);
  const lightSprites = [...cookies].map(key => ({
    root, key, sceneSprite: {resourceKey:key, resourceType:1021},
  }));
  const sprites = await roomSprites(
    assets,
    [layout.layers, lightSprites],
    roots,
    layout.missing,
    catalog,
  );
  const images = new Map<string, string>();
  function imageKey(path: string) {
    if (!images.has(path)) {
      const actual = realpathSync(path);
      const resources = realpathSync(dirname(root));
      if (actual.startsWith(resources + sep))
        return (
          "Project_Depersonal/Assets/Resources/" +
          relative(resources, actual).split(sep).join("/")
        );
      if (dirname(path) === previewDirectory()) return basename(actual);
      if (!assets || !actual.startsWith(assets + sep)) return;
      images.set(path, basename(cachePng(readFileSync(path))));
    }
    return images.get(path);
  }
  const objectTrail = (n: { path: (number | string)[] }) =>
    [
      n.path[0],
      ...n.path.filter((v) => typeof v === "number").slice(0, -1),
    ].join("/");
  const npcIds = new Map<object, number>();
  let nextId = 0;
  const layers: Record<string, any>[] = layout.layers.map(l => {
    const i = l.maskSource ? -1 : nextId++;
    const npc = npcs.find(
      (n) =>
        n.source === l.source &&
        (l.trail
          ? l.trail === objectTrail(n)
          : l.node === n.node || l.node.startsWith(n.node + "/")),
    );
    if (npc) npcIds.set(npc, i);
    const textureKey =
      !npc && (!l.masked || l.clip) && !l.drawMode && l.sceneSprite.resourceType === 1021
        ? l.sceneSprite.resourceKey
        : undefined;
    const draft = textureKey && drafts.find((d) => d.key === textureKey);
    const sprite = draft
      ? localRoomSprite(
          1021,
          { image: draft.key, source: "" },
          draft.width,
          draft.height,
        )
      : sprites.get(spriteIdentity(l));
    const p = (!l.masked || l.clip) && !l.drawMode ? placement(l, sprite) : undefined;
    const group = npc
      ? "人物"
      : l.node.startsWith("SceneTemplate/")
        ? "场景模板"
        : l.node.startsWith("Design/")
          ? "房间物件"
          : "房间布景";
    const name = l.node.split("/").at(-1);
    const object = byTrail.get(l.trail);
    return {
      id: i,
      lineage: lineage(object),
      maskSource: l.maskSource,
      clip: l.clip,
      postProcess: object?.on && !object.off,
      trail:
        sceneFile && l.node.startsWith("SceneTemplate/") ? undefined : l.trail,
      name:
        npc?.roleKey ||
        (/^Art_Scene/i.test(name ?? "") ? l.key : name) ||
        l.key,
      group,
      npc,
      x: npc?.position.x ?? l.matrix[4],
      y: npc?.position.y ?? l.matrix[5],
      depth: { group: l.group, order: l.order, z: l.z, center: l.sortCenter },
      tint: l.tint,
      alpha: l.alpha,
      ...(p && {
        matrix: p.matrix,
        anchor: sprite?.geometry && {
          x: sprite.geometry.pivotX, y: sprite.geometry.pivotY,
          width: sprite.geometry.rectWidth, height: sprite.geometry.rectHeight,
          left: sprite.geometry.offsetX, bottom: sprite.geometry.offsetY,
        },
        corners: p.corners,
        width: p.width,
        height: p.height,
        textureKey,
        image: draft ? draft.key : imageKey(p.image),
      }),
    };
  });
  for (const n of [
    ...npcs,
    ...structure.interactions.filter((n) => n.active && n.position),
  ]) {
    if (npcIds.has(n)) continue;
    const unit = n.path.reduce(
      (item: any, key: string | number) => item?.[key],
      data,
    );
    layers.push({
      id: nextId++,
      trail: objectTrail(n),
      name:
        n.roleKey ||
        unit?.NodeName?.InputText ||
        unit?.SelfKey ||
        n.key ||
        n.node.split("/").at(-1),
      group: npcs.includes(n) ? "人物" : "交互点",
      npc: undefined,
      x: n.position.x,
      y: n.position.y,
      tint: [1, 1, 1],
      alpha: 1,
    });
  }
  const walk = walkLayers(
    data.PathFindScript?.value ?? shared?.PathFindScript?.value,
  );
  const walkMask = walk?.mask;
  // Only pass geometry for linked templates. Their ES3 objects belong to another file.
  if (shared) {
    for (const layer of sceneOverlays(sceneObjects(shared, branch), walkMask)) {
      if (
        layer.group !== "灯光" &&
        (layer.group !== "禁行区域" || data.PathFind?.value)
      )
        continue;
      const { name, x, y, group, points } = layer;
      layers.push({
        lineage: lineage(layer.object),
        light: layer.light,
        backup: layer.backup,
        id: nextId++,
        name,
        x,
        y,
        group,
        points,
        ...(layer.group === "灯光"
          ? {
              component: {},
              radius: layer.radius,
              color: layer.color,
              intensity: layer.intensity,
            }
          : {}),
        templateBoundary: true,
        enabled: layer.component.enabled !== false,
        alpha: 1,
        tint: [1, 1, 1],
      });
    }
  }
  return {
    scene,
    walkMask,
    lightImages: lightSprites.map(source => {
      const file = sprites.get(spriteIdentity(source))?.preview?.image;
      return {key:source.key, image:drafts.some(d => d.key === source.key)
        ? source.key : file && imageKey(file)};
    }),
    walkGrids: walk?.grids ?? [],
    walkSource: walk
      ? template || data.PathFindScript?.value == null
        ? "场景模板"
        : "当前房间"
      : undefined,
    templateFile:
      sceneFile && origin === "当前 Mod"
        ? "Project_Depersonal/Assets/Resources/Config/" +
          relative(root, sceneFile).split(sep).join("/")
        : undefined,
    origin,
    missingScene: !!scene && !sceneFile,
    disabledRoots: disabledRoots.length > 0,
    branches,
    offline: !assets,
    masks: layers.filter(l => l.maskSource && l.image),
    layers: layers.filter(l => !l.maskSource).map(({ npc, ...l }) => ({
      ...l,
      id: npc ? (npcIds.get(npc) ?? l.id) : l.id,
    })),
  };
}
