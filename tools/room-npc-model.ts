import { existsSync, readFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { modelKey } from "../.pi/lib/role-model.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { openUnityArchive, unity } from "./unity-archive.ts";
import type { RoomComponent, RoomNode } from "./room-layout.ts";
import { readResourceContainer, sceneResourcePaths, sceneSprite, type SceneSprite, type UnityPointer } from "./scene-sprite-references.ts";
import { officialFile } from "../.pi/lib/game-config-files.ts";
import { tableFiles } from "./shipped-configs.ts";

export const prefabSprite = Symbol("prefab sprite");

type Archive = ReturnType<typeof openUnityArchive>;
type Asset = NonNullable<ReturnType<Archive["locate"]>>;
type Prefab = RoomNode & { components: RoomComponent[] };
type ModelConfig = {
  ModelName?: string;
  AnimationList?: { Key: string; SpriteDatas?: {
    AnimSprite?: Parameters<typeof sceneSprite>[0]; Sprite?: { _ES3Ref?: string };
  }[] }[];
  ShadowSize?: { x: number; y: number };
  ShadowPos?: { x: number; y: number };
};
export function npcFirstFrame(clips: ModelConfig["AnimationList"], key?: string) {
  const first = (name: string) => clips?.find(a => a.Key === name)?.SpriteDatas?.[0];
  return (key && first(key)) || first("idle");
}
type RendererReader = {
  serializedType: { nodes?: unknown[] };
  bytes: Uint8Array;
  unityVersion: string;
  read(): ReturnType<typeof strippedRenderer>;
};

function rendererFields(reader: RendererReader) {
  return reader.serializedType.nodes?.length ? reader.read() : strippedRenderer(reader);
}

function strippedRenderer(reader: RendererReader) {
  // Unity 6000.0 release SpriteRenderer with stripped type trees. Renderer has
  // a variable-length material array; its subclass has a fixed 64-byte tail.
  const b = Buffer.from(reader.bytes);
  if (!reader.unityVersion.startsWith("6000.0.") || b.length < 188 ||
      b.length !== 188 + 12 * b.readUInt32LE(72)) throw Error("Unsupported SpriteRenderer layout");
  const p = b.length - 64;
  return {
    m_Enabled: b[12] !== 0, m_SortingOrder: b.readInt16LE(p - 2),
    m_Sprite: { m_FileID: b.readInt32LE(p), m_PathID: b.readBigInt64LE(p + 4) },
    m_Color: { r: b.readFloatLE(p + 12), g: b.readFloatLE(p + 16), b: b.readFloatLE(p + 20), a: b.readFloatLE(p + 24) },
    m_FlipX: !!b[p + 28], m_FlipY: !!b[p + 29], m_DrawMode: b.readInt32LE(p + 32),
    m_Size: { x: b.readFloatLE(p + 36), y: b.readFloatLE(p + 40) }, m_MaskInteraction: b.readInt32LE(p + 56),
  };
}

function prefabTree(archive: Archive, prefab: Asset, config: ModelConfig | undefined, configuredModel: boolean, action?: string) {
  const read = (asset: Asset) => archive.object(asset.name, asset.info).read();
  const child = (asset: Asset, ptr: UnityPointer) => archive.locate(ptr, { fileName: asset.name });
  const root = read(prefab);
  const first = child(prefab, root.m_Component[0].component);
  if (!first || first.info.classId !== unity.ClassID.Transform) return;
  const frame = npcFirstFrame(config?.AnimationList, action);
  const visited = new Set<string>();
  function walk(asset: Asset): Prefab | undefined {
    const id = asset.name + "#" + asset.info.pathId;
    if (visited.has(id)) throw Error("Repeated prefab transform");
    visited.add(id);
    const tr = read(asset), go = child(asset, tr.m_GameObject);
    if (!go) return;
    const obj = read(go), name = obj.m_Name;
    const components: RoomComponent[] = [{ __type: "Transform", localPosition: tr.m_LocalPosition,
      localRotation: tr.m_LocalRotation, localScale: tr.m_LocalScale }];
    for (const { component } of obj.m_Component) {
      const c = child(go, component);
      if (!c || c.info.classId !== unity.ClassID.SpriteRenderer) continue;
      const r = rendererFields(archive.object(c.name, c.info));
      const sprite = child(c, r.m_Sprite);
      const reference: SceneSprite = name === "Sprite_Render" ? sceneSprite(frame?.AnimSprite, frame?.Sprite?._ES3Ref) : {};
      if (sprite && sprite.info.classId === unity.ClassID.Sprite && !(configuredModel && name === "Sprite_Render")) {
        reference.unitySprite = { file: sprite.name, pathId: String(sprite.info.pathId) };
      }
      if (configuredModel && name === "Sprite_Shadow" && config?.ShadowSize && config.ShadowPos) {
        components[0].localPosition = { ...tr.m_LocalPosition, ...config.ShadowPos };
        components[0].localScale = { ...tr.m_LocalScale, ...config.ShadowSize };
      }
      components.push({ __type: "UnityEngine.SpriteRenderer", [prefabSprite]: reference,
        enabled: r.m_Enabled, sortingLayerName: "Chara", sortingOrder: r.m_SortingOrder, color: r.m_Color,
        flipX: r.m_FlipX, flipY: r.m_FlipY, size: r.m_Size, drawMode: r.m_DrawMode, maskInteraction: r.m_MaskInteraction });
    }
    const children: Prefab[] = [];
    if (obj.m_IsActive) for (const ptr of tr.m_Children) {
      const nested = child(asset, ptr);
      const tree = nested && walk(nested);
      if (!tree) return;
      children.push(tree);
    }
    return { name, active: obj.m_IsActive, components, children };
  }
  return walk(first);
}

// Use only the character renderer. Shadows and accessory sprites are separate.
export async function previewPrefab(assets: string, key: string) {
  const resolver = npcModelResolver(assets, [], new Map());
  try {
    const nodes = resolver.children({ ModelRes: { Key: key } }, [], [], "preview");
    for (const node of nodes) {
      nodes.push(...node.children ?? []);
      if (node.name !== "Sprite_Render") continue;
      for (const component of node.components ?? []) {
        const scene = (component as { [prefabSprite]?: SceneSprite })[prefabSprite];
        if (!scene?.unitySprite) continue;
        const { fillGamePreviews } = await import("./game-sprites.ts");
        const target: { preview: import("./asset-previews.ts").Preview | null } = { preview: null };
        await fillGamePreviews(assets, [{ key: "", scene, target }], [], true);
        return target.preview?.image;
      }
    }
  } finally { resolver.close(); }
}

export function npcModelResolver(assets: string, roots: string[], registrations: Map<string, string>) {
  const archive = openUnityArchive(dirname(assets));
  const models = new Map<string, Prefab | undefined>();
  const configFiles = new Map<string, ModelConfig | undefined>();
  const game = <T>(file: string) => (parseCompatibleEs3(readFileSync(file, "utf8"))?.Data as { value?: T } | undefined)?.value;
  function configFor(key: string) {
    for (const root of roots.toReversed()) {
      const files = tableFiles(join(root, "Game/RoleModel")).sort((a, b) =>
        Number(basename(b, ".txt") === key) - Number(basename(a, ".txt") === key));
      for (const file of files) {
        if (!configFiles.has(file)) configFiles.set(file, game<ModelConfig>(file));
        const data = configFiles.get(file);
        if (data?.ModelName === key) return data;
      }
    }
  }
  let paths: Map<string, string>, container: Map<string, UnityPointer[]>;
  function load(key: string, byName: boolean, action?: string) {
    const config = configFor(key);
    if (byName && !config) return;
    const managers = "globalgamemanagers", template = "prefabs/model_template";
    if (!container) {
      const manager = [...archive.index(managers).byId.values()].find(o => o.classId === unity.ClassID.ResourceManager);
      if (!manager) return;
      paths = sceneResourcePaths(assets, 10002);
      const wanted = new Set([...paths.values()].map(p => p.toLowerCase()));
      wanted.add(template);
      container = readResourceContainer(archive.object(managers, manager), wanted);
    }
    const path = byName ? template : paths.get("10002:" + key)?.toLowerCase();
    if (!path) return;
    for (const ptr of container.get(path) ?? []) {
      const asset = archive.locate(ptr, { fileName: managers });
      if (asset && asset.info.classId === unity.ClassID.GameObject) return prefabTree(archive, asset, config, byName, action);
    }
  }
  function model(key: string, byName: boolean, action?: string) {
    const id = JSON.stringify([byName, key, action]);
    if (!models.has(id)) {
      try { models.set(id, load(key, byName, action)); }
      catch { models.set(id, undefined); }
    }
    return models.get(id);
  }
  return { close: archive.close, children(npc: RoomComponent, children: RoomNode[], missing: string[], node: string): RoomNode[] {
    const others = children.filter(n => !n.components?.some(c => c.__type?.startsWith("RoleModel,")));
    if (npc.IsHideCreate) return others;
    if (npc.Model?._ES3Ref && String(npc.Model._ES3Ref) !== "0") {
      if (others.length === children.length) missing.push(node + ": " + npc.Model._ES3Ref);
      return children;
    }
    const action = npc.InitAnim?.SpriteAnimName || undefined;
    let key = npc.OverrideModelName || npc.ModelRes?.Key;
    let tree = npc.OverrideModelName && model(npc.OverrideModelName, true, action);
    if (!npc.OverrideModelName && npc.ModelRes?.Key) {
      key = npc.ModelRes.Key;
      if (registrations.has("10002:" + key)) {
        // A registered external prefab shadows the built-in model of the same name.
        missing.push(node + ": " + key);
        return others;
      }
      tree = model(key, false, action);
    }
    if (!tree && Number.isInteger(npc.RoleConfigId) && npc.RoleConfigId !== 0) {
      for (const root of roots.toReversed()) {
        const file = officialFile(join(root, "Game", npc.IsPartner ? "PartnerData" : "Charator", npc.RoleConfigId + ".txt"));
        if (!existsSync(file)) continue;
        const char = game<Record<string, unknown>>(file);
        const fallback = char && modelKey(char);
        if (fallback) { key = fallback; tree = model(fallback, true, action); }
        break;
      }
    }
    if (!tree) {
      if (key || npc.RoleConfigId || npc.IsHeroNpc) {
        missing.push(node + ": " + (key || npc.LibraryRoleKey || npc.RoleConfigId));
        return others;
      }
      return children;
    }
    const transform = { ...tree.components[0], localPosition: { x: 0, y: 0, z: 0 } };
    if (npc.OriginDir !== 2) transform.localRotation = { x: 0, y: npc.OriginDir === 1 ? 0 : 1, z: 0, w: npc.OriginDir === 1 ? 1 : 0 };
    return [...others, { ...tree, components: [transform, ...tree.components.slice(1)] }];
  } };
}
