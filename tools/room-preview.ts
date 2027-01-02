import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { createHash } from "node:crypto";
import { previewCatalog, type Preview } from "./asset-previews.ts";
import { raster } from "./preview-raster.ts";
import { roomLighting } from "./room-lighting.mjs";
import { sceneViewport, transferStacks, mapPinLayout, type TransferPin } from "./transfer-map-layout.mjs";
import { fillGamePreviews, type SpriteGeometry } from "./game-sprites.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { officialFile } from "../.pi/lib/game-config-files.ts";
import { configSource, roomConfigRoots, shippedConfigs } from "./shipped-configs.ts";
import { npcModelResolver } from "./room-npc-model.ts";
import { roomLayers, compareSceneDepth, type InactiveNpc, type RoomChoice, type SceneLayer } from "./room-layout.ts";
import { boundsOf, editOutlines, outlineSvg, viewport, type PreviewEdits } from "./room-edit-outlines.ts";

type Sprite = { preview: Preview | null; geometry?: SpriteGeometry; local?: boolean };
type SpriteSource = Pick<SceneLayer, "root" | "key" | "sceneSprite">;
type PreviewChoice = RoomChoice & {
  records?: { record?: Record<string, any>; shared?: Record<string, any> };
  transfer?: { stacks: TransferPin[][] };
};
// Keep the loaded archive and its BigInt object IDs out of layout signatures.
function spriteReference(scene: SceneLayer["sceneSprite"]) {
  if (!scene.bundleSprite) return scene;
  const { source, reader } = scene.bundleSprite;
  return { ...scene, bundleSprite: [source, reader.fileName, String(reader.pathId)] };
}
export function spriteIdentity(layer: SpriteSource) {
  return JSON.stringify([layer.root, layer.key, spriteReference(layer.sceneSprite)]);
}
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const rounded = (n: number) => Math.round(n * 10000) / 10000;

export function placement(layer: SceneLayer, sprite: Sprite | undefined) {
  const g = sprite?.geometry;
  if (!g || !sprite?.preview) return;
  const width = sprite.local ? layer.size?.x ?? 0 : g.rectWidth / g.ppu;
  const height = sprite.local ? layer.size?.y ?? 0 : g.rectHeight / g.ppu;
  if (!(width > 0 && height > 0)) return;
  const sx = width / g.rectWidth,
    sy = height / g.rectHeight;
  const left = (g.offsetX - (layer.pivot?.x ?? g.pivotX) * g.rectWidth) * sx;
  const top = (g.offsetY + g.height - (layer.pivot?.y ?? g.pivotY) * g.rectHeight) * sy;
  const [a, b, c, d, e, f] = layer.matrix,
    fx = layer.flipX ? -1 : 1,
    fy = layer.flipY ? -1 : 1;
  const matrix = [
    a * fx * sx,
    b * fx * sx,
    -c * fy * sy,
    -d * fy * sy,
    e + a * fx * left + c * fy * top,
    f + b * fx * left + d * fy * top,
  ];
  const point = (x: number, y: number) => [
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ];
  return {
    matrix,
    corners: [point(0, 0), point(g.width, 0), point(0, g.height), point(g.width, g.height)],
    center: point(g.width / 2, g.height / 2),
    image: sprite.preview.image,
    width: g.width,
    height: g.height,
  };
}

function badge(x: number, y: number, n: number) {
  return `<circle cx="${x}" cy="${y}" r="9" fill="#112032" stroke="#ffe3a3"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" fill="white">${n}</text>`;
}

function placeLayers(layers: SceneLayer[], sprites: Map<string, Sprite>, missing: string[]) {
  return layers.flatMap((layer) => {
    const sprite = sprites.get(spriteIdentity(layer));
    const p = placement(layer, sprite);
    if (!sprite?.preview || !p || layer.masked || layer.drawMode !== 0) {
      const reason = !p ? "sprite or placement unavailable" : layer.masked ? "sprite mask" : "non-simple draw mode";
      missing.push(`${layer.source}#${layer.ref ?? layer.node}: ${layer.key} (${reason})`);
      return [];
    }
    return [{ layer, p, sprite: sprite.preview }];
  }).sort((a,b) => compareSceneDepth(a.layer,b.layer,
    a.layer.sortCenter ? a.p.center[1] : a.layer.matrix[5],
    b.layer.sortCenter ? b.p.center[1] : b.layer.matrix[5]));
}

function placeIcon(root: string, key: string): SpriteSource {
  return { root, key, sceneSprite: { resourceType: 1012, resourceKey: key } };
}

function transferOverlay(stacks: TransferPin[][], view: ReturnType<typeof sceneViewport>, width: number, height: number,
  iconFile: (key: string) => string | undefined, marks: string[]) {
  const layout = mapPinLayout(stacks, view, width, height);
  const points = layout.flatMap(({stack,x,y,label,labelWidth,center,labelTop}) => {
    const first = stack[0];
    const image = first.icon && iconFile(first.icon);
    marks.push(image
      ? `<image x="${x-19}" y="${y-15.5}" width="38" height="31" xlink:href="data:image/png;base64,${readFileSync(image).toString("base64")}"/>`
      : `<rect x="-9" y="-9" width="18" height="18" rx="3" transform="translate(${x} ${y}) rotate(45)" fill="#104c4b" stroke="#ffefb8" stroke-width="2"/>`);
    marks.push(`<rect x="${center-labelWidth/2}" y="${labelTop}" width="${labelWidth}" height="24" rx="5" fill="#171812" opacity=".91"/>` +
      `<text x="${center}" y="${labelTop+17}" text-anchor="middle" font-size="16" fill="#fff9e4">${escape(label)}</text>`);
    if (stack.length > 1 && !first.number) marks.push(badge(x+17, y-15, stack.length));
    const previewPosition = { leftPercent: 100*x/width, topPercent: 100*y/height, inside: true };
    return stack.map(({key,name,ref,x,y}) => ({key, name, ref, coordinates:{x,y}, previewPosition}));
  });
  return { canvas: {width, height}, points };
}

export function areaMapImage(image: string, map: {
  canvas: {width: number; height: number};
  points: {name?: string | null; key?: string | null; coordinates?: {x: number; y: number}; previewPosition?: {inside: boolean}}[];
}) {
  const { width, height } = map.canvas;
  const pins = map.points.flatMap(({name,key,coordinates,previewPosition}, i) => {
    if (!coordinates || !previewPosition?.inside) return [];
    const position = { x: coordinates.x / 100, y: coordinates.y / 100 };
    return [{ object: {position}, number:i+1, name:name || key || "" }];
  });
  const stacks = transferStacks(pins).map(group => group.map(({object,name,number}) => ({...object.position,name,number})));
  const marks: string[] = [];
  transferOverlay(stacks, {scale:100,tx:width/2,ty:height/2}, width, height, () => undefined, marks);
  const background = readFileSync(image).toString("base64");
  return raster(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}">` +
    `<image width="${width}" height="${height}" preserveAspectRatio="none" xlink:href="data:image/png;base64,${background}"/>${marks.join("")}</svg>`);
}

async function panel(
  choice: PreviewChoice,
  layers: SceneLayer[],
  sprites: Map<string, Sprite>,
  missing: string[],
  width: number,
  height: number,
  detail: boolean,
  number: number,
  terms: string[],
  panorama: boolean,
  lighting: ReturnType<typeof roomLighting> | undefined,
  edits?: PreviewEdits,
  oldLayers: SceneLayer[] = [],
) {
  const drawable = placeLayers(layers, sprites, missing);
  const outlines = edits && editOutlines(edits.objects, placeLayers(oldLayers,sprites,[]), drawable);
  const points = drawable.flatMap((o) => o.p.corners);
  const framePoints = outlines?.frames.flatMap(({bounds:b}) => [[b.left,b.bottom],[b.right,b.top]]) ?? [];
  const stacks = choice.transfer?.stacks;
  if (stacks) for (const [pin] of stacks) points.push([pin.x, pin.y]);
  const bounds = boundsOf(points) ?? boundsOf(framePoints);
  if (!bounds) return;
  const header = panorama ? 0 : 38;
  const view = stacks ? sceneViewport(points,width,height) : viewport(bounds,width,height,header);
  const {scale,tx,ty} = view;
  const ids = new Map<string, string>(),
    defs: string[] = [],
    marks: string[] = [],
    art: string[] = [];
  const objects: {
    number: number;
    key: string;
    node: string;
    ref?: string;
    source: string;
    x: number;
    y: number;
    preview: string;
    spritePathId?: string;
  }[] = [];
  const marked: number[][] = [];
  for (const { layer, p, sprite } of drawable) {
    let imageId = ids.get(p.image);
    if (!imageId) {
      imageId = "s" + number + "_" + ids.size;
      ids.set(p.image, imageId);
      defs.push(
        `<image id="${imageId}" width="${p.width}" height="${p.height}" xlink:href="data:image/png;base64,${readFileSync(p.image).toString("base64")}"/>`,
      );
    }
    let filter = "";
    if (layer.tint.some((v) => v !== 1)) {
      const tintId = "t" + number + "_" + art.length;
      defs.push(
        `<filter id="${tintId}" color-interpolation-filters="sRGB"><feComponentTransfer>${layer.tint.map((v, i) => `<feFunc${"RGB"[i]} type="linear" slope="${v}"/>`).join("")}</feComponentTransfer></filter>`,
      );
      filter = ` filter="url(#${tintId})"`;
    }
    art.push(
      `<use xlink:href="#${imageId}" transform="matrix(${p.matrix.join(" ")})" opacity="${layer.alpha}"${filter}/>`,
    );
    if (layer.background) continue;
    const index = objects.length + 1;
    objects.push({
      number: index,
      key: layer.sceneSprite.resourceKey ?? sprite.sprite ?? layer.key,
      node: layer.node,
      ref: layer.ref,
      source: layer.source,
      x: rounded(layer.matrix[4]),
      y: rounded(layer.matrix[5]),
      preview: p.image,
      spritePathId: sprite.pathId,
    });
    if (detail) {
      const x = tx + scale * p.center[0],
        y = ty - scale * p.center[1];
      let bx = x,
        by = y;
      for (let step = 0; step < 240; step++) {
        const radius = 3 * Math.sqrt(step) * 2,
          angle = step * 2.4;
        bx = Math.max(12, Math.min(width - 12, x + radius * Math.cos(angle)));
        by = Math.max(48, Math.min(height - 12, y + radius * Math.sin(angle)));
        if (marked.every(([cx, cy]) => Math.hypot(bx - cx, by - cy) > 19)) break;
      }
      marked.push([bx, by]);
      marks.push(`<path d="M${x} ${y}L${bx} ${by}" stroke="#ffe3a3"/>` + badge(bx, by, index));
    }
  }
  const mapPreview = stacks && transferOverlay(stacks, view, width, height, key => {
    const file = sprites.get(spriteIdentity(placeIcon(choice.root,key)))?.preview?.image;
    if (!file) missing.push("1012:" + key);
    return file;
  }, marks);
  const title = escape(choice.name || choice.scene || choice.roomId);
  const heading = (detail ? "" : number + ". ") + title + "  /  Branch " + choice.branch;
  const caption = panorama ? "" : `<rect width="${width}" height="36" fill="#101722"/><text x="12" y="25" font-size="19" fill="white">${heading}</text>`;
  async function scene(v: typeof view) {
    const draw = (start: number, end: number) =>
      `<defs>${defs.join("")}</defs><g transform="translate(${v.tx} ${v.ty}) scale(${v.scale} ${-v.scale})">${art.slice(start,end).join("")}</g>`;
    const content = lighting ? await lighting.render(
      drawable.map(o => o.layer.group), { ...v, w: width, h: height }, draw,
      source => sprites.get(spriteIdentity(source))?.preview?.image,
    ) : draw(0, art.length);
    return `<rect width="${width}" height="${height}" fill="#1d2330"/>${content}${marks.join("")}${caption}`;
  }
  const compareBounds = framePoints.length ? boundsOf([...points, ...framePoints]) : undefined;
  const compareView = compareBounds && viewport(compareBounds, width, height, header);
  const hits = objects.filter((o) =>
    terms.some((t) => (o.key + " " + o.node.split("/").at(-1)).toLowerCase().includes(t)),
  );
  return {
    svg:await scene(view),
    mapPreview,
    editSvg:compareView && outlines ? await scene(compareView) + outlineSvg(outlines.frames, compareView) : undefined,
    unseen:outlines?.unseen,
    objects,
    hits: [...new Set(hits.map((o) => o.key))],
    rendered: drawable.length,
    resources: drawable.map((o) => o.p.image),
    signature: createHash("sha256")
      .update(JSON.stringify(drawable.map(({ p, layer }) => [p.image, p.matrix, layer.alpha, layer.tint])))
      .digest("hex"),
  };
}

export function localRoomSprite(type:number, preview:Preview, w:number, h:number):Sprite {
  // ResourceLibraryData creates both character frames and scenery at 64 pixels per unit.
  const nativeSize = type === 1018 || type === 1021;
  return {preview, local:!nativeSize && type !== 1020, geometry:{
    width:w,height:h,rectWidth:w,rectHeight:h,ppu:nativeSize?64:100,
    pivotX:0.5,pivotY:type===1018?0:0.5,offsetX:0,offsetY:0
  }};
}

export async function roomSprites(assets: string | undefined, layerGroups: SpriteSource[][], roots:string[], missing:string[], projectCatalog?:ReturnType<typeof previewCatalog>, spriteNames?:Map<string, Set<string>>) {
  const read = (file: string) => parseCompatibleEs3(readFileSync(file, "utf8"));
  const types = [...new Set(layerGroups.flatMap(layers => layers.map(s => s.sceneSprite.resourceType ?? 1021)))];
  const catalog = projectCatalog ?? previewCatalog(roots, read, types);
  const resources = projectCatalog && dirname(roots.at(-1)!);
  const sprites = new Map<string, Sprite>(),
    jobs = [];
  for (const layers of layerGroups)
    for (const l of layers) {
      const id = spriteIdentity(l);
      if (sprites.has(id)) continue;
      if (l.sceneSprite.prefabPicture) {
        sprites.set(id, l.sceneSprite.prefabPicture);
        continue;
      }
      const target: Sprite = { preview: null };
      sprites.set(id, target);
      const key = l.sceneSprite.resourceKey;
      const type = l.sceneSprite.resourceType ?? 1021;
      const file = key && projectCatalog?.effective.get(type + ":" + key);
      if (file && (!file.toLowerCase().endsWith(".png") || !existsSync(file))) continue;
      // Check the selected project texture here instead of walking the entire asset library.
      if (file && resources && file.startsWith(resources + sep) &&
          (!lstatSync(file).isFile() || !realpathSync(file).startsWith(realpathSync(resources) + sep))) continue;
      const registered = file ? { image: file, source: file } : !projectCatalog && key && catalog.find(l.root, { ReferenceType: type, Key: key });
      if (registered && registered.source.toLowerCase().endsWith(".png")) {
        const bytes = readFileSync(registered.image);
        if (bytes.length < 24 || bytes.readUInt32BE() !== 0x89504e47) continue;
        const w = bytes.readUInt32BE(16),
          h = bytes.readUInt32BE(20);
        Object.assign(target,localRoomSprite(type,registered,w,h));
      } else jobs.push({ key: l.key, scene:l.sceneSprite, target });
    }
  if (assets) await fillGamePreviews(assets, jobs, missing, true, undefined, spriteNames);
  // Different prefabs can share a single decoded shadow.
  for (const layers of layerGroups)
    for (const l of layers) {
      const picture = l.sceneSprite.bundleSprite?.picture;
      if (picture) Object.assign(picture, sprites.get(spriteIdentity(l)));
    }
  return sprites;
}

// Render the shipped template on its background's native grid, without editor labels or badges.
export async function sceneStyle(assets: string, scene: string) {
  const file = officialFile(join(assets, "Game", "SceneTemplate", scene + ".txt"));
  const { layers } = roomLayers(assets, {
    root: assets, file, template: true, branch: 0, name: scene, roomId: scene, exact: true, matches: 1,
  });
  const art = layers.filter(l => !/mask|frame|mapedge|遮罩/i.test(l.key));
  const sprites = await roomSprites(assets, [art], [assets], []);
  const drawable = placeLayers(art, sprites, []);
  const bg = drawable.find(d => d.layer.group === "BG" && d.layer.background);
  if (!bg) return;
  const { width, height, center } = bg.p;
  const x = width / 2 - center[0] * 64, y = height / 2 + center[1] * 64;
  const images = drawable.map(({ layer, p }) =>
    `<image width="${p.width}" height="${p.height}" transform="matrix(${p.matrix.join(" ")})" opacity="${layer.alpha}" xlink:href="data:image/png;base64,${readFileSync(p.image).toString("base64")}"/>`
  );
  return raster(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#191820"/><g transform="translate(${x} ${y}) scale(64 -64)">${images.join("")}</g></svg>`);
}

export async function buildRoomPreviews(
  assets = "",
  choices: PreviewChoice[],
  terms: string[],
  detail: boolean,
  projectConfig?: string,
  edits?: PreviewEdits,
) {
  const layouts = [],
    seen = new Set<string>(),
    missing: string[] = [];
  const inactiveNpcs: InactiveNpc[] = [];
  const roots = projectConfig ? roomConfigRoots(assets, projectConfig) : shippedConfigs(assets);
  const read = (file: string) => parseCompatibleEs3(readFileSync(file, "utf8"));
  const projectCatalog = projectConfig ? previewCatalog(roots, read, "scene") : undefined;
  const models = assets && projectCatalog ? npcModelResolver(assets, roots, projectCatalog.effective) : undefined;
  let oldLayers: SceneLayer[] = [];
  const tracked = edits && {refs:new Set(edits.objects.map(o => o.ref))};
  try {
    for (const choice of choices) {
      if (edits?.original && tracked) {
        const record = parseCompatibleEs3(edits.original);
        if (record) oldLayers = roomLayers(projectConfig ?? assets, {...choice,sceneFile:undefined,scene:undefined},
          models, [], {...tracked,record}).layers.filter(l => l.editRefs?.length);
      }
      const records = choice.records ?? (projectConfig ? {
        record: read(choice.file), shared: choice.sceneFile ? read(choice.sceneFile) : undefined,
      } : undefined);
      const lighting = records?.record && !choice.transfer ? roomLighting(records.record, records.shared, choice.branch, choice.root) : undefined;
      const layout = roomLayers(projectConfig ?? assets, choice, models, projectConfig ? inactiveNpcs : undefined, tracked, records),
        layers = layout.layers;
      missing.push(...layout.missing);
      if (!layers.length && !detail && !oldLayers.length && !choice.transfer?.stacks.length) continue;
      const signature = createHash("sha256")
        .update(JSON.stringify(layers.map(({ node, source, ref, sceneSprite, ...appearance }) =>
          ({ ...appearance, sceneSprite: spriteReference(sceneSprite) }))))
        .digest("hex");
      if (seen.has(signature)) continue;
      seen.add(signature);
      layouts.push({ choice, layers, lighting, missing: layout.missing });
      if (layouts.length === 3 || detail) break;
    }
  } finally {
    models?.close();
  }
  if (!layouts.length) return { rooms: [], missing, inactiveNpcs, unseen: edits?.objects };
  const layerGroups: SpriteSource[][] = [...layouts.flatMap(l => [l.layers, l.lighting?.lightSprites ?? []]), oldLayers];
  for (const {choice} of layouts) {
    if (choice.transfer) layerGroups.push(choice.transfer.stacks.flatMap(([p]) => p.icon ? [placeIcon(choice.root,p.icon)] : []));
  }
  const sprites = await roomSprites(assets, layerGroups, roots, missing, projectCatalog);
  const w = detail || projectConfig ? 1200 : 460,
    h = detail || projectConfig ? 860 : 390,
    rooms = [],
    panels = [],
    resources = new Set<string>(),
    renderedLayouts = new Set<string>();
  let editImage: string | undefined, unseen = edits?.objects;
  for (const layout of layouts) {
    const { choice, layers } = layout,
      n: number = rooms.length + 1;
    const p = await panel(choice, layers, sprites, layout.missing, w, h, detail, n, terms, !!projectConfig, layout.lighting, edits, oldLayers);
    if (p?.editSvg) editImage = await raster(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">${p.editSvg}</svg>`);
    if (p?.unseen) unseen = p.unseen;
    missing.push(...layout.missing);
    if (!p && !detail) continue;
    if (p && renderedLayouts.has(p.signature)) continue;
    if (p) renderedLayouts.add(p.signature);
    for (const asset of p?.resources ?? []) resources.add(asset);
    rooms.push({
      number: n,
      roomId: choice.roomId,
      name: choice.name,
      branch: choice.branch,
      source: configSource(assets || choice.root, choice.file),
      template: choice.sceneFile && configSource(assets || choice.root, choice.sceneFile),
      rendered: p?.rendered ?? 0,
      mapPreview: p?.mapPreview,
      lightCounts: layout.lighting?.lightCounts,
      matchedObjects: p?.hits ?? [],
      ...(detail ? { objects: p?.objects ?? [] } : { objectKeys: [...new Set(p?.objects.map(o => o.key))] }),
    });
    if (p) panels.push(`<g transform="translate(${(n - 1) * w} 0)">${p.svg}</g>`);
  }
  const image = panels.length
    ? await raster(
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w * rooms.length}" height="${h}">${panels.join("")}</svg>`,
      )
    : undefined;
  return { image, editImage, unseen, rooms, resourceMatches: resources.size, missing: [...new Set(missing)], inactiveNpcs };
}
