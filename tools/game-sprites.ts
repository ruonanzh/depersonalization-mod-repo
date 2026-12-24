import { existsSync, readSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { openUnityArchive, unity, type ObjectInfo } from "./unity-archive.ts";
import { cachePng, type Preview } from "./asset-previews.ts";
import { readGlobalSpriteRefs, readResourceContainer, registrationId, sceneResourcePaths, templateSpriteNames, type SceneSprite } from "./scene-sprite-references.ts";


export type SpriteGeometry = { width: number, height: number, ppu: number, pivotX: number, pivotY: number,
  rectWidth: number, rectHeight: number, offsetX: number, offsetY: number };
type Target = { key: string, scene?: SceneSprite, target: { preview: Preview | null, geometry?: SpriteGeometry } };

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

export async function fillGamePreviews(assets: string, missing: Target[], unreadable: string[], naturalSize = false, spriteName?: string) {
  if (!missing.length) return;
  const dir = dirname(assets), source = join(dir, "resources.assets");
  if (!existsSync(source)) return;
  const archive = openUnityArchive(dir);
  const { index, object, locate, env } = archive;
  function sceneIndex() {
    const resourceKeys = new Set<string>(),
      refIds = new Set<string>();
    for (const job of missing) {
      const id = registrationId(job.scene);
      if (id) resourceKeys.add(id);
      if (job.scene?.spriteRef) refIds.add(job.scene.spriteRef);
    }
    const managers = "globalgamemanagers",
      globals = "es3/es3globalreferences";
    if ((!resourceKeys.size && !refIds.size) || !existsSync(join(dir, managers))) return;
    const manager = [...index(managers).byId.values()].find(
      (i) => i.classId === unity.ClassID.ResourceManager,
    );
    if (!manager) return;
    let paths = new Map<string, string>();
    try {
      paths = sceneResourcePaths(assets, resourceKeys);
    } catch {
      unreadable.push(join(assets, "InternalConfigure.txt"));
    }
    // EasySave_Sprite stores the Unity resource path directly, outside the registration tables.
    for (const id of resourceKeys) if (id.startsWith("path:")) paths.set(id, id.slice(5));
    const wanted = new Set([...paths.values()].map((path) => path.toLowerCase()));
    if (refIds.size) wanted.add(globals);
    const container = readResourceContainer(object(managers, manager), wanted);
    const named = new Map<string, { name: string; info: ObjectInfo }>();
    for (const [id, path] of paths) {
      const key = id.slice(id.indexOf(":") + 1);
      for (const ptr of container.get(path.toLowerCase()) ?? []) {
        const hit = locate(ptr, { fileName: managers });
        if (!hit || hit.info.classId !== unity.ClassID.Sprite) continue;
        // _LoadResByInternal uses Load<Sprite>(path) or LoadAll<Sprite>(path).Find(name == key).
        if ((spriteName || !path.includes(key)) && object(hit.name, hit.info).readAlignedString() !== (spriteName ?? key)) continue;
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
      aliases = templateSpriteNames(assets, ids);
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
    for (const { name, info, targets } of groups.values()) {
      try {
        const sprite = object(name, info);
        const spriteName = sprite.readAlignedString();
        sprite.position = 0;
        const image = await unity.decodeSprite(sprite, env, { tightMesh: true });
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
            source: join(dir, name),
            sprite: spriteName,
            ...(m.scene ? { pathId: String(info.pathId) } : {}),
          };
          if (geometry) m.target.geometry = geometry;
        }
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
