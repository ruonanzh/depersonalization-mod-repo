import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { modelKey, pointGroup } from "../.pi/lib/role-model.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { addressableLookup } from "./addressables.ts";
import { openUnityArchive, unity } from "./unity-archive.ts";
import type { RoomComponent, RoomNode } from "./room-layout.ts";
import { readResourceContainer, sceneResourcePaths, sceneSprite, type PrefabPicture, type SceneSprite, type UnityPointer } from "./scene-sprite-references.ts";
import { officialFile } from "../.pi/lib/game-config-files.ts";
import { tableFiles } from "./shipped-configs.ts";

export const prefabSprite = Symbol("prefab sprite");
export const defaultShadow = Symbol("default pose shadow");

type PrefabEnv = ReturnType<typeof openUnityArchive>["env"];
type Reader = { fileName: string; pathId: bigint; type: number; read(): Record<string, any> };
type Prefab = {
  name: string;
  active: boolean;
  components: (RoomComponent & { picture?: PrefabPicture })[];
  children: Prefab[];
};
export type NpcPrefabs = Map<string, { bundle: string; modified: number; tree: Prefab; shared: boolean }>;
type ModelConfig = {
  ModelName?: string;
  DefaultName?: string;
  AnimationList?: { Key: string; SpriteDatas?: {
    AnimSprite?: Parameters<typeof sceneSprite>[0]; Sprite?: { _ES3Ref?: string };
  }[] }[];
  ShadowSize?: { x: number; y: number };
  ShadowPos?: { x: number; y: number };
  PointPosDatas?: { AnimKeys: string[]; Shadow_Pos: { x: number; y: number }; Shadow_Size: { x: number; y: number } }[];
};
export function npcShadow(config?: ModelConfig, action?: string) {
  // RoleModel applies idle on creation. An action without a group keeps those points.
  const points = pointGroup(config, action) ?? pointGroup(config, "idle");
  return { pos: points?.Shadow_Pos ?? config?.ShadowPos, size: points?.Shadow_Size ?? config?.ShadowSize };
}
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

function openPrefabBundle(source: string) {
  const env = unity.load(readFileSync(source));
  const bundle = env.objects.find((o: Reader) => o.type === unity.ClassID.AssetBundle);
  if (!bundle) return;
  const prefabs = new Map<string, Reader>();
  // A container key may also name a mesh. Only the GameObject is the root.
  for (const [path, { asset }] of bundle.read().m_Container) {
    if (!path.endsWith(".prefab")) continue;
    const hit = env.resolve(asset, bundle);
    if (hit.status === "found" && hit.object.type === unity.ClassID.GameObject) prefabs.set(path, hit.object);
  }
  return { env, prefabs };
}

function prefabTree(env: PrefabEnv, prefab: Reader, configuredModel: boolean, source?: string) {
  const child = (asset: Reader, ptr: UnityPointer) => {
    const hit = env.resolve(ptr, asset);
    return hit.status === "found" ? hit.object : undefined;
  };
  const root = prefab.read();
  const first = child(prefab, root.m_Component[0].component);
  if (!first || first.type !== unity.ClassID.Transform) return;
  const visited = new Set<string>();
  function walk(asset: Reader): Prefab | undefined {
    const id = asset.fileName + "#" + asset.pathId;
    if (visited.has(id)) throw Error("Repeated prefab transform");
    visited.add(id);
    const tr = asset.read(), go = child(asset, tr.m_GameObject);
    if (!go) return;
    const obj = go.read(), name = obj.m_Name;
    const components: Prefab["components"] = [{ __type: "Transform", localPosition: tr.m_LocalPosition,
      localRotation: tr.m_LocalRotation, localScale: tr.m_LocalScale }];
    for (const { component } of obj.m_Component) {
      const c = child(go, component);
      if (!c || c.type !== unity.ClassID.SpriteRenderer) continue;
      const r = rendererFields(c);
      const sprite = child(c, r.m_Sprite);
      const reference: SceneSprite = {};
      if (sprite && sprite.type === unity.ClassID.Sprite && !(configuredModel && name === "Sprite_Render")) {
        if (source) reference.bundleSprite = { reader: sprite, env, source,
          picture: obj.m_IsActive && r.m_Enabled ? { preview: null } : undefined };
        else reference.unitySprite = { file: sprite.fileName, pathId: String(sprite.pathId) };
      }
      // Worker messages omit symbol keys. Carry only the resolved PNG path and geometry across previews.
      components.push({ __type: "UnityEngine.SpriteRenderer", [prefabSprite]: reference, picture: reference.bundleSprite?.picture,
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

function picturesReady(node: Prefab): boolean {
  return node.components.every(c => !c.picture || (c.picture.preview
    ? existsSync(c.picture.preview.image)
    : !!c[prefabSprite]?.bundleSprite)) &&
    node.children.every(picturesReady);
}

// A branch can use the same prefab with a different character, frame and shadow.
function pose(tree: Prefab, config: ModelConfig | undefined, configuredModel: boolean, action?: string) {
  const frame = npcFirstFrame(config?.AnimationList, action);
  const shadow = npcShadow(config, action);
  function apply(node: Prefab): Prefab {
    const [tr, ...renderers] = node.components;
    const components: RoomComponent[] = [{ ...tr }];
    for (const r of renderers) {
      const reference = r.picture?.preview ? { prefabPicture: r.picture } : r[prefabSprite];
      const sprite = node.name === "Sprite_Render" ? sceneSprite(frame?.AnimSprite, frame?.Sprite?._ES3Ref) : {};
      components.push({ ...r, [prefabSprite]: { ...sprite, ...reference } });
    }
    if (configuredModel && node.name === "Sprite_Shadow" && shadow.size && shadow.pos) {
      components[0].localPosition = { ...tr.localPosition!, ...shadow.pos };
      components[0].localScale = { ...tr.localScale!, ...shadow.size };
      const next = action && pointGroup(config, config?.DefaultName);
      if (next && next.Shadow_Pos !== shadow.pos) {
        components[0][defaultShadow] = {
          localRotation: tr.localRotation,
          localPosition: { ...tr.localPosition!, ...next.Shadow_Pos },
          localScale: { ...tr.localScale!, ...next.Shadow_Size },
        };
      }
    }
    return { ...node, components, children: node.children.map(apply) };
  }
  return apply(tree);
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
        if (!scene?.unitySprite && !scene?.bundleSprite) continue;
        const { fillGamePreviews } = await import("./game-sprites.ts");
        const target: { preview: import("./asset-previews.ts").Preview | null } = { preview: null };
        await fillGamePreviews(assets, [{ key: "", scene, target }], [], true);
        return target.preview?.image;
      }
    }
  } finally { resolver.close(); }
}

export function npcModelResolver(assets: string, roots: string[], registrations: Map<string, string>, npcPrefabs?: NpcPrefabs) {
  const archive = openUnityArchive(dirname(assets));
  const bundles = new Map<string, ReturnType<typeof openPrefabBundle>>();
  let lookup: ReturnType<typeof addressableLookup> | undefined;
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
  const modelPaths = () => paths ??= sceneResourcePaths(assets, 10002);
  function load(key: string, byName: boolean, action?: string) {
    const config = configFor(key);
    if (byName && !config) return;
    const managers = "globalgamemanagers", template = "Prefabs/Model_Template";
    const path = byName ? template : modelPaths().get("10002:" + key);
    if (!path) return;
    lookup ??= addressableLookup(assets);
    const hit = lookup("hybrid-res/" + path + ".prefab", "UnityEngine.GameObject");
    const info = hit && statSync(hit.bundle, { throwIfNoEntry: false });
    if (hit && info) {
      // Named characters share a template. Direct models can override the prefab's own sprite.
      const frame = byName ? undefined : npcFirstFrame(config?.AnimationList, action);
      const image = frame?.AnimSprite;
      const hints = image?.Key && registrations.has(image.ReferenceType + ":" + image.Key) ? undefined : npcPrefabs;
      const id = JSON.stringify([hit.internalId, byName, image?.ReferenceType, image?.Key, frame?.Sprite?._ES3Ref]);
      const cached = hints?.get(id);
      if (cached && cached.bundle === hit.bundle && cached.modified === info.mtimeMs && picturesReady(cached.tree))
        return pose(cached.tree, config, byName, action);
      if (!bundles.has(hit.bundle)) {
        // Avoid decompressing a corrupt bundle again for every NPC in this room.
        bundles.set(hit.bundle, undefined);
        bundles.set(hit.bundle, openPrefabBundle(hit.bundle));
      }
      const bundle = bundles.get(hit.bundle);
      if (!bundle) return;
      const prefab = bundle.prefabs.get(hit.internalId);
      const tree = prefab && prefabTree(bundle.env, prefab, byName, hit.bundle);
      if (!tree) return;
      hints?.set(id, { bundle: hit.bundle, modified: info.mtimeMs, tree, shared: byName });
      return pose(tree, config, byName, action);
    }
    if (!container) {
      const manager = [...archive.index(managers).byId.values()].find(o => o.classId === unity.ClassID.ResourceManager);
      if (!manager) return;
      const wanted = new Set([...modelPaths().values()].map(p => p.toLowerCase()));
      wanted.add(template.toLowerCase());
      container = readResourceContainer(archive.object(managers, manager), wanted);
    }
    for (const ptr of container.get(path.toLowerCase()) ?? []) {
      const asset = archive.env.resolve(ptr, { fileName: managers }).object;
      if (asset?.type === unity.ClassID.GameObject) {
        const tree = prefabTree(archive.env, asset, byName);
        return tree && pose(tree, config, byName, action);
      }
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
  function close() {
    models.clear();
    bundles.clear();
    archive.close();
  }
  return { close, children(npc: RoomComponent, children: RoomNode[], missing: string[], node: string): RoomNode[] {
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
