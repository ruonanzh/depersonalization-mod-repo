import { readFileSync } from "node:fs";
import { configSource } from "./shipped-configs.ts";
import { createHash } from "node:crypto";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { sceneSprite, type SceneSprite } from "./scene-sprite-references.ts";
import { defaultShadow, prefabSprite, type npcModelResolver } from "./room-npc-model.ts";

export type RoomChoice = {
  roomId: string;
  name: string;
  file: string;
  root: string;
  template: boolean;
  branch: number;
  scene?: string;
  sceneFile?: string;
  sceneRoot?: string;
  exact: boolean;
  matches: number;
};
export type Matrix = [number, number, number, number, number, number];
type Vector2 = { x: number; y: number };
type Vector3 = Vector2 & { z: number };
type Es3Ref = { _ES3Ref?: string };
type LocalizedText = { InputText?: string | null };
type RoomTag = { TipTitle?: string | null; Config?: { Localization_ButtonName?: LocalizedText | null } };

// Fields read by the room walkers. Prefab nodes need not have an ES3 reference.
export type RoomNode = Es3Ref & {
  name: string;
  active?: boolean;
  components?: RoomComponent[];
  children?: RoomNode[];
};
export type RoomComponent = Es3Ref & {
  DefaultLight?: Es3Ref | null;
  __type?: string;
  localPosition?: Vector3;
  localRotation?: Vector3 & { w: number };
  localScale?: Vector3;
  Branchs?: Es3Ref[];
  BranchDatas?: { Node?: Es3Ref | null; Index: number }[];
  [prefabSprite]?: SceneSprite;
  [defaultShadow]?: RoomComponent;
  sprite?: Es3Ref | null;
  enabled?: boolean;
  forceRenderingOff?: boolean;
  sortingLayerName?: string;
  sortingOrder?: number;
  spriteSortPoint?: number;
  color?: { r: number; g: number; b: number; a: number };
  flipX?: boolean;
  flipY?: boolean;
  size?: Vector2;
  drawMode?: number;
  maskInteraction?: number;
  Config?: {
    SpriteTexture?: Parameters<typeof sceneSprite>[0];
    MaskSprite?: Parameters<typeof sceneSprite>[0];
    EffectSetConfig?: boolean;
    IsCustomPivot?: boolean;
    SpritePivot?: Vector2;
    StartSpriteSize?: Vector2;
    RenderDrawMode?: number;
  };
  ResPath?: string;
  RoleKey?: string | null;
  RoleConfigId?: number;
  Model?: Es3Ref | null;
  ModelRes?: { Key?: string | null } | null;
  OverrideModelName?: string | null;
  InitAnim?: { SpriteAnimName?: string | null } | null;
  OriginDir?: number;
  IsHideCreate?: boolean;
  IsPartner?: boolean;
  IsHeroNpc?: boolean;
  LibraryRoleKey?: string;
  Key?: string | null;
  NodeName?: LocalizedText;
  UseCustomPoint?: boolean;
  TarUIPos?: Vector2;
  BindNpc?: string | null;
  IsBornNode?: boolean;
  isTrigger?: boolean;
  EventData?: {
    Tags?: { Tags?: RoomTag[] | null } | null;
    Triggers?: unknown[] | null;
  } | null;
};
export type RoomAncestors = readonly (RoomComponent | null | undefined)[];
export type SceneLayer = {
  sceneSprite: SceneSprite;
  key: string;
  node: string;
  source: string;
  ref?: string;
  editRefs?: string[];
  trail?:string;
  root: string;
  matrix: Matrix;
  defaultShadow?: Matrix;
  z: number;
  order: number;
  group: string;
  alpha: number;
  tint: number[];
  background: boolean;
  flipX: boolean;
  flipY: boolean;
  pivot?: Vector2;
  sortCenter?: boolean;
  size?: Vector2;
  drawMode: number;
  masked: boolean;
  maskSource?: boolean;
  clip?: boolean;
  inactive?: boolean;
};

// Whole-object operations must not copy or remove other components with a guide.
export function independentGuide(node: {children?: unknown[];components?: Record<string,any>[]}) {
  if (node.children?.length) return false;
  const parts = (node.components ?? []).filter(c=>c.__type?.split(",")[0] !== "Transform");
  const types = parts.map(c=>c.__type?.split(",")[0]);
  if (parts.length === 1 && ["UnityEngine.BoxCollider2D","UnityEngine.PolygonCollider2D"].includes(types[0])) return true;
  const light = parts[types.indexOf("UnityEngine.Rendering.Universal.Light2D")];
  return !!light && light.m_LightType !== 4 &&
    (parts.length === 1 || (parts.length === 2 && types.includes("CustomLight2D")));
}

// MapRoomLightRoot resolves the component reference first, then a direct child by name.
export function backupLight(root: RoomNode) {
  const ref = root.components?.find(c => c.__type?.split(",")[0] === "MapRoomLightRoot")?.DefaultLight?._ES3Ref;
  const isLight = (c: RoomComponent) => c.__type?.split(",")[0] === "UnityEngine.Rendering.Universal.Light2D";
  if (ref && ref !== "0") {
    const pending = [root];
    while (pending.length) {
      const node = pending.pop()!;
      const light = node.components?.find(c => c._ES3Ref === ref && isLight(c));
      if (light) return light;
      pending.push(...(node.children ?? []));
    }
  }
  return root.children?.find(n => n.name === "DefaultGlobalLight")?.components?.find(isLight);
}

// Church hall doors store the same local pose on a RectTransform.
export function findSceneTransform(parts: RoomComponent[]) {
  return parts.find(c => {
    const type = c.__type?.split(",")[0];
    return type === "Transform" || type === "UnityEngine.RectTransform";
  });
}

export function sceneRef(node: { _ES3Ref?:string;components?:RoomComponent[] }) {
  return node._ES3Ref ?? findSceneTransform(node.components ?? [])?._ES3Ref;
}
// MODHelper.GetActiveBranchSceneName only falls back to the first template in exploration rooms.
export function branchScene(branches: {BranchId:number; BranchSceneKey?:string}[] | undefined, branchId:number, transfer = false) {
  return branches?.find(b=>b.BranchId===branchId)?.BranchSceneKey || (transfer ? undefined : branches?.[0]?.BranchSceneKey);
}

export function roomIdentity(assets: string, file: string, branch: number) {
  const key = configSource(assets, file).replaceAll("\\", "/") + "#" + branch;
  return createHash("sha256").update(key).digest("hex").slice(0, 24);
}

// Unity local TRS, applied from the immediate parent up to the root.
export function positionInRoot(local: Vector3 | undefined, ancestors: RoomAncestors) {
  if (!local) return undefined;
  let { x, y, z } = local;
  for (let i = ancestors.length - 1; i >= 1; i--) {
    const t = ancestors[i];
    if (!t?.localPosition || !t.localRotation || !t.localScale) return undefined;
    x *= t.localScale.x;
    y *= t.localScale.y;
    z *= t.localScale.z;
    const q = t.localRotation;
    const dx = 2 * (q.y * z - q.z * y);
    const dy = 2 * (q.z * x - q.x * z);
    const dz = 2 * (q.x * y - q.y * x);
    x += q.w * dx + q.y * dz - q.z * dy + t.localPosition.x;
    y += q.w * dy + q.z * dx - q.x * dz + t.localPosition.y;
    z += q.w * dz + q.x * dy - q.y * dx + t.localPosition.z;
  }
  return ancestors.length ? { x, y, z } : { x: 0, y: 0, z: 0 };
}

function layerTransform(hierarchy: RoomAncestors) {
  const o = positionInRoot({ x: 0, y: 0, z: 0 }, hierarchy);
  const x = positionInRoot({ x: 1, y: 0, z: 0 }, hierarchy);
  const y = positionInRoot({ x: 0, y: 1, z: 0 }, hierarchy);
  if (!o || !x || !y) return;
  return { matrix: [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y] as Matrix, z: o.z };
}

export type InactiveNpc = { roleKey: string; node: string; inactiveNode: string };

// Invert the same parent transforms used by positionInRoot for preview coordinates.
export function positionInParent(point: Vector3, ancestors: RoomAncestors) {
  let { x, y, z } = point;
  for (const t of ancestors.slice(1)) {
    const p = t?.localPosition, q = t?.localRotation, s = t?.localScale;
    if (!p || !q || !s || !s.x || !s.y || !s.z) return;
    x -= p.x;
    y -= p.y;
    z -= p.z;
    // Unity serializes rotation as a unit quaternion. Apply its conjugate, then undo scaling.
    const dx = 2 * (q.z * y - q.y * z);
    const dy = 2 * (q.x * z - q.z * x);
    const dz = 2 * (q.y * x - q.x * y);
    x = (x + q.w * dx - q.y * dz + q.z * dy) / s.x;
    y = (y + q.w * dy - q.z * dx + q.x * dz) / s.y;
    z = (z + q.w * dz - q.x * dy + q.y * dx) / s.z;
  }
  if ([x, y, z].every(Number.isFinite)) return { x, y, z };
}

// Use scene units on both map canvases. Manual area points are stored in UI pixels.
export function areaPoint(object: {position?: Vector2}, c: RoomComponent) {
  if (!c.UseCustomPoint) return object.position;
  const p = c.TarUIPos;
  if (p) return { x: p.x / 100, y: p.y / 100 };
}

// ActiveBranch selects the last Transform registered for the chosen index.
export function designBranches(design: RoomComponent | undefined, branch: number, inherited: Map<string, { index: number; selected: boolean }>) {
  if (!design) return inherited;
  const refs = [
    ...(design.Branchs ?? []).map((v, i) => [v?._ES3Ref, i] as const),
    ...(design.BranchDatas ?? []).map(v => [v?.Node?._ES3Ref, v?.Index] as const),
  ];
  const branches = new Map(inherited);
  for (const [ref, index] of refs) if (ref) branches.set(ref, { index, selected: false });
  const selected = refs.filter(([ref, index]) => ref && index === branch).at(-1);
  if (selected?.[0]) branches.set(selected[0], { index: branch, selected: true });
  return branches;
}

// Only use this on the preview's private copy. Keep individual children as saved.
export function activatePreviewRoots(data: Record<string, any>, sceneFile?: string) {
  const disabled = (sceneFile ? ["Design"] : ["Design", "Art"]).filter(key => data[key]?.value?.active === false);
  for (const key of disabled) data[key].value.active = true;
  return disabled.length > 0;
}

// MODHelper.LoadRoom and LoadSceneTemplate activate these roots without changing their saved flags.
export function loadedRoomRoot(key: string, root: RoomNode | undefined) {
  return (key === "Design" || key === "SceneTemplate") && root?.active === false ? { ...root, active: true } : root;
}

// Use the same source in the canvas, the Agent's room search and prop copies.
export function sceneSpriteFromParts(parts: RoomComponent[], renderer: RoomComponent | undefined,
  config: RoomComponent["Config"], mask?: Parameters<typeof sceneSprite>[0]): SceneSprite {
  if (renderer?.[prefabSprite]) return renderer[prefabSprite];
  const ref = sceneSprite(mask ?? config?.SpriteTexture, renderer?.sprite?._ES3Ref, config?.EffectSetConfig);
  if (!ref.resourceKey && !mask) {
    const path = parts.find(c => c.__type?.startsWith("EasySave_Sprite,"))?.ResPath;
    if (typeof path === "string" && path) ref.resourcePath = path;
  }
  return ref;
}

export function roomLayers(assets: string, choice: RoomChoice, models?: ReturnType<typeof npcModelResolver>, inactiveNpcs?: InactiveNpc[],
  edit?: {refs: Set<string>; record?: Record<string, any>; shared?: Record<string, any>; animations?: Map<string, boolean>},
  records: Pick<NonNullable<typeof edit>, "record" | "shared"> | undefined = edit) {
  const layers: SceneLayer[] = [],
    missing: string[] = [];
  function collect(file: string, template: boolean) {
    const data: Record<string, any> | undefined = (file===choice.file ? records?.record : records?.shared) || parseCompatibleEs3(readFileSync(file, "utf8"));
    const source = configSource(assets, file);
    // ActiveBranch selects one referenced Transform and leaves the Common subtree active.
    function walk(n: RoomNode | undefined, path: string[], ancestors: RoomAncestors, activeBranch: ReturnType<typeof designBranches>, inactiveParent?: string, editRefs?: string[], trail=path[0]) {
      if (!n) return;
      const ref=sceneRef(n);
      if (!template && ref !== undefined && edit?.refs.has(ref)) editRefs = [...(editRefs ?? []), ref];
      const parts = n.components ?? [];
      const transform = findSceneTransform(parts);
      const branch = transform?._ES3Ref ? activeBranch.get(transform._ES3Ref)?.selected : undefined;
      if (branch === false) return;
      const animated = edit?.animations?.has(trail);
      // With scene sorting off the animation replaces the object's local scale.
      const hierarchy = [...ancestors, animated && !edit?.animations?.get(trail)
        ? { ...transform, localScale: { x: 1, y: 1, z: 1 } } : transform],
        names = [...path, n.name];
      const node = names.join("/");
      const npc = parts.find(c => c.__type?.startsWith("MOD_Data_Npc,"));
      const inactiveNode = inactiveParent ?? (branch !== true && n.active === false ? node : undefined);
      if (inactiveNode && !inactiveNpcs) return;
      if (inactiveNode && npc) inactiveNpcs?.push({ roleKey: npc.RoleKey || n.name, node, inactiveNode });
      const mask = edit?.record && parts.find(c=>c.Config?.MaskSprite)?.Config?.MaskSprite;
      const r = parts.find((c) => c.__type?.includes(mask ? "UnityEngine.SpriteMask" : "SpriteRenderer"));
      const cfg = parts.find((c) => c.Config?.SpriteTexture)?.Config;
      const reference = sceneSpriteFromParts(parts, r, cfg, mask);
      const direct = reference.unitySprite || reference.bundleSprite || reference.prefabPicture;
      const key = animated ? n.name || "Custom_FrameAnim" :
        reference.resourceKey || reference.resourcePath?.split("/").at(-1) || ((reference.spriteRef || direct) && n.name);
      if ((!inactiveNode || animated) && r && key && r.enabled !== false && !r.forceRenderingOff) {
        const pose = layerTransform(hierarchy);
        const after = edit?.record && transform?.[defaultShadow];
        const color = r.color ?? { r: 1, g: 1, b: 1, a: 1 };
        if (!pose) missing.push(node);
        else if (color.a > 0 || (edit?.record && color.a === 0 && !npc && !mask))
          layers.push({
            key,
            sceneSprite:reference,
            node,
            source,
            root: choice.root,
            ref,
            ...(edit?.record && {trail}),
            ...(inactiveNode && {inactive: true}),
            ...(editRefs && {editRefs}),
            ...pose,
            ...(after && { defaultShadow: layerTransform([...ancestors, after])?.matrix }),
            group: r.sortingLayerName ?? "Default",
            order: r.sortingOrder ?? 0,
            sortCenter: r.spriteSortPoint === 0 && !cfg && !r[prefabSprite],
            background: /(?:^|[_ -])(?:bg|background)(?:$|[_ -])|背景/i.test(key),
            flipX: !!r.flipX,
            flipY: !!r.flipY,
            pivot: !reference.resourcePath && cfg?.IsCustomPivot ? cfg.SpritePivot : undefined,
            size: cfg?.StartSpriteSize ?? r.size,
            drawMode: cfg?.RenderDrawMode ?? r.drawMode ?? 0,
            masked: !!r.maskInteraction,
            ...(mask && {maskSource:true}),
            ...(edit?.record && r.maskInteraction === 1 && {clip:true}),
            alpha: color.a,
            tint: [color.r, color.g, color.b],
          });
      }
      const design = parts.find((c) => c.__type?.startsWith("MapRoomDesignRoot,"));
      activeBranch = designBranches(design, choice.branch, activeBranch);
      const children = n.children ?? [];
      const rendered = !inactiveNode && npc && models ? models.children(npc, children, missing, node) : children;
      for (const [i,child] of rendered.entries())
        walk(child, names, hierarchy, activeBranch, inactiveNode, editRefs, npc?trail:trail+"/"+i);
    }
    const sections = template ? ["SceneTemplate"] : choice.sceneFile ? ["Design"] : ["Art", "Design"];
    if (edit?.record && !template) sections.push("Light", "BattleLight");
    for (const key of sections)
      walk(loadedRoomRoot(key, data?.[key]?.value), [key], [], new Map());
  }
  if (choice.sceneFile) collect(choice.sceneFile, true);
  else if (choice.scene) missing.push(choice.scene);
  collect(choice.file, choice.template);
  layers.sort((a,b) => compareSceneDepth(a,b,a.matrix[5],b.matrix[5]));
  return { layers, missing };
}

// Shipped TagManager and 2DSceneRender custom axis (0, 3, 10), back to front.
type Depth = Pick<SceneLayer, "group" | "order" | "z">;
export function compareSceneDepth(a: Depth, b: Depth, ay: number, by: number) {
  const groups = ["Default", "BG", "Chara", "Front", "SceneUI", "UI"];
  return groups.indexOf(a.group) - groups.indexOf(b.group) ||
    a.order - b.order || 3 * (by - ay) + 10 * (b.z - a.z);
}
