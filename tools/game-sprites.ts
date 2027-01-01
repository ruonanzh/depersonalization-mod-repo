import type { UnityPointer } from "./scene-sprite-references.ts";
import { existsSync, readFileSync, readSync } from "node:fs";
import { addressableLookup } from "./addressables.ts";
import { basename, dirname, join } from "node:path";
import { openUnityArchive, unity, type ObjectInfo } from "./unity-archive.ts";
import { cachePng, type Preview } from "./asset-previews.ts";
import { readGlobalSpriteRefs, readResourceContainer, registrationId, roomResourcePath, roomSpriteLibrary, sceneResourcePaths, templateSpriteNames, type SceneSprite } from "./scene-sprite-references.ts";


export type SpriteGeometry = { width: number, height: number, ppu: number, pivotX: number, pivotY: number,
  rectWidth: number, rectHeight: number, offsetX: number, offsetY: number };
type Target = { key: string, scene?: SceneSprite, registeredOnly?: boolean, target: { preview: Preview | null, geometry?: SpriteGeometry } };

function* resourceSprites(archive: ReturnType<typeof openUnityArchive>, path: string, refs: UnityPointer[]) {
  const { locate, object } = archive;
  for (const ref of refs) {
    const hit = locate(ref, { fileName: "globalgamemanagers" });
    if (!hit) continue;
    if (hit.info.classId === unity.ClassID.Sprite) yield hit;
    if (path !== roomSpriteLibrary || hit.info.classId !== unity.ClassID.MonoBehaviour) continue;
    const reader = object(hit.name, hit.info);
    if (reader.read().m_Name !== "RoomSprites") continue;
    // RoomSpriteLibrary.sprites is a serialized array of Unity sprite pointers.
    for (let n = reader.readInt32(); n > 0; n--) {
      const sprite = locate({ m_FileID: reader.readInt32(), m_PathID: reader.readInt64() }, { fileName: hit.name });
      if (sprite) yield sprite;
    }
  }
}

// Both the snapshot builder and explicit installed searches need names, never decoded textures.
export function sceneSpritePaths(assets: string, used: Map<string, string>,
  include: Pick<Set<string>, "has"> = used, casing?: Map<string, string>) {
  const paths = new Map<string, string>();
  const fileName = "globalgamemanagers";
  if (existsSync(join(dirname(assets), fileName))) {
    const archive = openUnityArchive(dirname(assets));
    try {
      const manager = [...archive.index(fileName).byId.values()].find(o => o.classId === unity.ClassID.ResourceManager);
      if (manager) for (const [key, refs] of readResourceContainer(archive.object(fileName, manager), include)) {
        const path = used.get(key) ?? casing?.get(key) ?? key;
        const names = Array.from(resourceSprites(archive, path, refs), hit =>
          archive.object(hit.name, hit.info).readAlignedString());
        for (const name of names)
          paths.set(names.length > 1 || path === roomSpriteLibrary ? path + ":" + name : path, name);
      }
    } finally {
      archive.close();
    }
  }
  // Several UI images used by rooms exist only in Addressables.
  const lookup = addressableLookup(assets);
  for (const [key, path] of used) {
    if (!include.has(key) || paths.has(path)) continue;
    const location = lookup(path, "UnityEngine.Sprite");
    if (location && existsSync(location.bundle)) paths.set(path, path.split("/").at(-1)!);
  }
  return paths;
}

export async function sceneLibraryPreviews(assets: string, keys: string[]) {
  const { sceneMaterials } = await import("../.pi/lib/scene-materials.ts");
  const paths = new Map(sceneMaterials().paths);
  const jobs: Target[] = [];
  for (const key of new Set(keys)) {
    if (!key || typeof key !== "string") continue;
    const resourcePath = key.startsWith("path:") ? key.slice(5) : undefined;
    if (resourcePath !== undefined && !paths.has(resourcePath)) continue;
    const typed = /^(1012|1020):(.+)$/.exec(key);
    const scene = resourcePath ? { resourcePath } : { resourceType: typed ? Number(typed[1]) : 1021, resourceKey: typed?.[2] ?? key };
    jobs.push({ key, scene, target: { preview: null }, registeredOnly: true });
  }
  await fillGamePreviews(assets, jobs, [], true);
  const result: Record<string, { previewFile: string; geometry?: SpriteGeometry }> = {};
  for (const { key, target } of jobs) {
    if (target.preview) result[key] = { previewFile: basename(target.preview.image), geometry: target.geometry };
  }
  return result;
}

function enlarge(image: { width: number, height: number, data: Uint8Array }) {
  const scale = Math.min(6, Math.floor(192 / Math.max(image.width, image.height)));
  if (scale <= 1) return image;
  const width = image.width * scale, height = image.height * scale;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = 4 * (Math.floor(y / scale) * image.width + Math.floor(x / scale));
    data.set(image.data.subarray(i, i + 4), 4 * (y * width + x));
  }
  return { width, height, data };
}

async function renderSprite(sprite: any, env: any, source: string, targets: Target[], naturalSize: boolean, decodedTextures?: WeakMap<object, unknown>) {
  sprite.position = 0;
  const spriteName = sprite.readAlignedString();
  sprite.position = 0;
  const image = await unity.decodeSprite(sprite, env, { tightMesh: true, decodedTextures });
  const path = cachePng(unity.encodePng(naturalSize ? image : enlarge(image)));
  let geometry: SpriteGeometry | undefined;
  if (naturalSize) {
    const data = sprite.read();
    let render = data.m_RD;
    if (data.m_SpriteAtlas?.m_PathID) {
      const atlas = env.resolve(data.m_SpriteAtlas, sprite).object?.read();
      const token = (k: unknown) => JSON.stringify(k, (_, v) => (typeof v === "bigint" ? String(v) : v));
      const key = token(data.m_RenderDataKey);
      render = atlas?.m_RenderDataMap?.find(([k]: [unknown, unknown]) => token(k) === key)?.[1] ?? render;
    }
    geometry = {
      width: image.width,
      height: image.height,
      ppu: data.m_PixelsToUnits,
      rectWidth: data.m_Rect.width,
      rectHeight: data.m_Rect.height,
      pivotX: data.m_Pivot?.x ?? 0.5,
      pivotY: data.m_Pivot?.y ?? 0.5,
      offsetX: render.textureRectOffset.x,
      offsetY: render.textureRectOffset.y,
    };
  }
  for (const m of targets) {
    m.target.preview = {
      image: path,
      source,
      sprite: spriteName,
      ...(m.scene ? { pathId: String(sprite.pathId) } : {}),
    };
    if (geometry) m.target.geometry = geometry;
  }
}

// ResourceLibraryData._LoadResByInternal calls LoadResAll when the path does
// not contain the key. It selects a named sub-sprite without using Addressables.
async function bundledPreviews(assets: string, jobs: Target[], paths: Map<string, string>, unreadable: string[],
  naturalSize: boolean, spriteName?: string) {
  const lookup = addressableLookup(assets);
  const groups = new Map<string, { atlas?: string; items: Map<string, Target[]> }>();
  const remaining: Target[] = [];
  for (const job of jobs) {
    const id = registrationId(job.scene);
    const path = id && paths.get(id);
    const entry = job.scene?.bundleSprite;
    if (entry && !path) {
      try {
        await unity.initTexture();
        await renderSprite(entry.reader, entry.env, entry.source, [job], naturalSize);
      } catch {
        unreadable.push(entry.source + "#" + entry.reader.pathId);
      }
      continue;
    }
    const key = job.scene?.resourceKey ?? job.key;
    const hit = path && !spriteName && !path.includes(":") && (job.scene?.resourcePath || path.includes(key)) && lookup(path, "UnityEngine.Sprite");
    if (!hit) { remaining.push(job); continue; }
    if (!groups.has(hit.bundle)) {
      // The localized logo stores its atlas in ext_resources instead of icon_atlas.
      const atlas = hit.dependencies.find(file => file !== hit.bundle && /_(icon_atlas|ext_resources)_/.test(basename(file)));
      groups.set(hit.bundle, { atlas, items: new Map() });
    }
    const { items } = groups.get(hit.bundle)!;
    if (!items.has(hit.internalId)) items.set(hit.internalId, []);
    items.get(hit.internalId)!.push(job);
  }
  for (const [bundle, { atlas, items }] of groups) {
    if (!existsSync(bundle)) {
      // The game falls back to Resources if the selected location cannot load.
      for (const targets of items.values()) remaining.push(...targets);
      continue;
    }
    try {
      const bytes = readFileSync(bundle);
      const env = unity.load(atlas && existsSync(atlas) ? [bytes, readFileSync(atlas)] : bytes);
      const file = env.objects.find((o: any) => o.type === unity.ClassID.AssetBundle);
      await unity.initTexture();
      const decodedTextures = new WeakMap();
      for (const [path, ref] of file.read().m_Container) {
        const targets = items.get(path);
        if (!targets) continue;
        const sprite = env.resolve(ref.asset, file).object;
        if (sprite?.type !== unity.ClassID.Sprite) continue;
        items.delete(path);
        try {
          await renderSprite(sprite, env, bundle, targets, naturalSize, decodedTextures);
        } catch {
          unreadable.push(bundle + "#" + sprite.pathId);
        }
      }
      for (const path of items.keys()) unreadable.push(bundle + "#" + path);
    } catch {
      unreadable.push(bundle);
    }
  }
  return remaining;
}

export async function fillGamePreviews(assets: string, missing: Target[], unreadable: string[], naturalSize = false, spriteName?: string, spriteNames?: Map<string, Set<string>>) {
  if (!missing.length) return;
  const resourceKeys = new Set<string>();
  for (const job of missing) {
    const id = registrationId(job.scene);
    if (id) resourceKeys.add(id);
  }
  let paths = new Map<string, string>();
  try {
    paths = sceneResourcePaths(assets, new Set([...resourceKeys].filter(id => !id.startsWith("path:"))));
  } catch {
    unreadable.push(join(assets, "InternalConfigure.txt"));
  }
  // EasySave_Sprite can store the Unity resource path directly.
  for (const id of resourceKeys) if (id.startsWith("path:")) paths.set(id, roomResourcePath(id.slice(5)));
  // The library must not fall back to an unrelated same-name sprite.
  missing = missing.filter(job => !job.registeredOnly || paths.has(registrationId(job.scene)!));
  if (!missing.length) return;
  if (paths.size || missing.some(job => job.scene?.bundleSprite))
    missing = await bundledPreviews(assets, missing, paths, unreadable, naturalSize, spriteName);
  if (!missing.length) return;
  const dir = dirname(assets), source = join(dir, "resources.assets");
  if (!existsSync(source)) return;
  const archive = openUnityArchive(dir);
  const { index, object, locate, env } = archive;
  function sceneIndex() {
    const refIds = new Set<string>();
    for (const job of missing) {
      if (job.scene?.spriteRef) refIds.add(job.scene.spriteRef);
    }
    const managers = "globalgamemanagers",
      globals = "es3/es3globalreferences";
    if ((!resourceKeys.size && !refIds.size) || !existsSync(join(dir, managers))) return;
    const manager = [...index(managers).byId.values()].find(
      (i) => i.classId === unity.ClassID.ResourceManager,
    );
    if (!manager) return;
    const wanted = new Set([...paths.values()].map(path => path.split(":")[0].toLowerCase()));
    if (refIds.size) wanted.add(globals);
    const container = readResourceContainer(object(managers, manager), wanted);
    const named = new Map<string, { name: string; info: ObjectInfo }>();
    for (const [id, resource] of paths) {
      const [path, part] = resource.split(":");
      const key = id.slice(id.indexOf(":") + 1);
      const matchName = spriteName ?? part ?? (!id.startsWith("path:") && !path.includes(key) ? key : undefined);
      for (const hit of resourceSprites(archive, path, container.get(path.toLowerCase()) ?? [])) {
        // _LoadResByInternal uses Load<Sprite>(path) or LoadAll<Sprite>(path).Find(name == key).
        if (matchName && object(hit.name, hit.info).readAlignedString() !== matchName) continue;
        named.set(id, hit);
        break;
      }
    }
    let emptyGlobalTable = false;
    const serialized = new Map<string, { name: string; info: ObjectInfo }>();
    for (const ptr of container.get(globals) ?? []) {
      const hit = locate(ptr, { fileName: managers });
      if (!hit || hit.info.classId !== unity.ClassID.MonoBehaviour) continue;
      try {
        const reader = object(hit.name, hit.info);
        if (reader.read().m_Name !== "ES3GlobalReferences") continue;
        const size = reader.length - reader.position;
        const pointers = readGlobalSpriteRefs(reader, refIds);
        emptyGlobalTable = size === 8;
        for (const [id, pointer] of pointers) {
          const sprite = locate(pointer, { fileName: hit.name });
          if (sprite && sprite.info.classId === unity.ClassID.Sprite) serialized.set(id, sprite);
        }
      } catch {
        unreadable.push(join(dir, hit.name) + "#" + hit.info.pathId);
      }
    }
    return { named, serialized, paths, emptyGlobalTable };
  }
  try {
    const file = index(basename(source));
    let refs: ReturnType<typeof sceneIndex>;
    try {
      refs = sceneIndex();
    } catch {
      unreadable.push(join(dir, "globalgamemanagers"));
    }
    const groups = new Map<string, { name: string; info: ObjectInfo; targets: Target[] }>();
    function enqueue(hit: { name: string; info: ObjectInfo }, job: Target) {
      const id = hit.name + ":" + hit.info.pathId;
      const group = groups.get(id);
      if (group) group.targets.push(job);
      else groups.set(id, { ...hit, targets: [job] });
    }
    const fallback: Target[] = [];
    for (const job of missing) {
      const key = registrationId(job.scene),
        id = job.scene?.spriteRef;
      const hit = (key && refs?.named.get(key)) || (id && refs?.serialized.get(id));
      if (hit) enqueue(hit, job);
      else if (job.scene?.unitySprite) {
        const { file, pathId } = job.scene.unitySprite;
        const info = index(file).byId.get(BigInt(pathId));
        if (info && info.classId === unity.ClassID.Sprite) enqueue({ name: file, info }, job);
      }
      else if (!key || !refs?.paths.has(key)) fallback.push(job);
    }
    const keys = new Set(fallback.map((m) => m.key));
    const ids = new Set<string>();
    if (refs?.emptyGlobalTable) {
      for (const job of fallback) {
        const id = job.scene?.spriteRef;
        if (id && /^[1-9]\d{0,18}$/.test(id)) ids.add(id);
      }
    }
    let aliases = new Map<string, Set<string>>();
    try {
      if (ids.size) aliases = templateSpriteNames(assets, ids, spriteNames);
    } catch {
      unreadable.push(join(assets, "Game", "SceneTemplate"));
    }
    for (const names of aliases.values()) for (const name of names) keys.add(name);
    const hits = new Map<string, ObjectInfo | null>();
    const prefix = Buffer.alloc(4 + Math.max(0, ...Array.from(keys, (key) => Buffer.byteLength(key))));
    for (const entry of file.byId.values()) {
      if (!keys.size) break;
      if (entry.classId !== unity.ClassID.Sprite) continue;
      const n = readSync(file.fd, prefix, 0, Math.min(prefix.length, entry.byteSize), entry.byteStart);
      if (n < 4) continue;
      const end = 4 + prefix.readUInt32LE(0);
      if (end > n) continue;
      const key = prefix.toString("utf8", 4, end);
      if (keys.has(key)) hits.set(key, hits.has(key) ? null : entry);
    }
    for (const job of fallback) {
      const candidates = [...(aliases.get(job.scene?.spriteRef ?? "") ?? [])].filter(name => hits.has(name));
      const info = candidates.length === 1 ? hits.get(candidates[0]) : candidates.length ? null : hits.get(job.key);
      if (info) enqueue({ name: basename(source), info }, job);
    }
    await unity.initTexture();
    const decodedTextures = new WeakMap();
    for (const { name, info, targets } of groups.values()) {
      try {
        const sprite = object(name, info);
        await renderSprite(sprite, env, join(dir, name), targets, naturalSize, decodedTextures);
      } catch {
        unreadable.push(join(dir, name) + "#" + info.pathId);
      }
    }
  } catch {
    unreadable.push(source);
  } finally {
    archive.close();
  }
}
