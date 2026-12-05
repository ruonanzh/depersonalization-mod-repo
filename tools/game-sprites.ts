import { closeSync, existsSync, fstatSync, openSync, readSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { createRequire } from "node:module";
import { cachePng, type Preview } from "./asset-previews.ts";

const unity = createRequire(import.meta.url)("../.pi/vendor/unity-preview/dist/reader.cjs");
type ObjectInfo = { pathId: bigint, classId: number, byteStart: number, byteSize: number };
type Pointer = { m_FileID: number, m_PathID: bigint };
export type SpriteGeometry = { width: number, height: number, ppu: number, pivotX: number, pivotY: number,
  rectWidth: number, rectHeight: number, offsetX: number, offsetY: number };
type Target = { key: string, target: { preview: Preview | null, geometry?: SpriteGeometry } };

function region(fd: number, offset: number, size: number): Buffer {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 ||
      size < 0 || size > 256 * 1024 * 1024 || offset + size > fstatSync(fd).size) {
    throw new Error("Invalid Unity data range.");
  }
  const bytes = Buffer.allocUnsafe(size);
  let pos = 0;
  while (pos < size) {
    const n = readSync(fd, bytes, pos, size - pos, offset + pos);
    if (!n) throw new Error("Incomplete Unity data range.");
    pos += n;
  }
  return bytes;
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

export async function fillGamePreviews(assets: string, missing: Target[], unreadable: string[], naturalSize = false) {
  if (!missing.length) return;
  const dir = dirname(assets), source = join(dir, "resources.assets");
  if (!existsSync(source)) return;
  const handles = new Map<string, number>();
  function open(name: string) {
    if (!name || name === "." || name === ".." || /[\\/:\0]/.test(name)) throw new Error("Invalid resource name.");
    let fd = handles.get(name);
    if (fd === undefined) { fd = openSync(join(dir, name), "r"); handles.set(name, fd); }
    return fd;
  }
  function readIndex(name: string) {
    const fd = open(name), header = region(fd, 0, 48);
    if (header.readUInt32BE(8) !== 22) throw new Error("Unsupported Unity serialized file format.");
    const metadata = unity.readSerializedFile(region(fd, 0, 48 + header.readUInt32BE(20)));
    const byId = new Map<bigint, ObjectInfo>();
    for (const entry of metadata.objects as ObjectInfo[]) byId.set(entry.pathId, entry);
    return { fd, metadata, byId };
  }
  const files = new Map<string, ReturnType<typeof readIndex>>();
  function index(name: string) {
    const cached = files.get(name);
    if (cached) return cached;
    const result = readIndex(name);
    files.set(name, result);
    return result;
  }
  function object(name: string, info: ObjectInfo) {
    const file = index(name), bytes = region(file.fd, info.byteStart, info.byteSize);
    const reader = new unity.ObjectReader(bytes, file.metadata, { ...info, byteStart: 0 }, name);
    if (info.classId === unity.ClassID.Texture2D) {
      reader.read = () => {
        reader.position = 0;
        const texture = unity.readTexture2D(reader);
        let imageData = texture["image data"];
        const stream = texture.m_StreamData;
        if (!imageData.length && stream?.path) {
          imageData = region(open(stream.path), Number(stream.offset), stream.size);
        }
        return { ...texture, imageData, platform: reader.platform };
      };
    }
    return reader;
  }
  const env = { resolve(ptr: Pointer, from: { fileName: string }) {
    if (!ptr.m_PathID) return { status: "null" };
    const name = ptr.m_FileID === 0 ? from.fileName : index(from.fileName).metadata.externals[ptr.m_FileID - 1]?.fileName;
    if (!name) return { status: "fileIdOutOfRange" };
    const info = index(name).byId.get(ptr.m_PathID);
    return info ? { status: "found", object: object(name, info) } : { status: "objectNotFound", fileName: name };
  } };
  try {
    const file = index(basename(source));
    const keys = new Set(missing.map(m => m.key));
    const hits = new Map<string, ObjectInfo | null>();
    const prefix = Buffer.alloc(4 + Math.max(...Array.from(keys, key => Buffer.byteLength(key))));
    for (const entry of file.byId.values()) {
      if (entry.classId !== unity.ClassID.Sprite) continue;
      const n = readSync(file.fd, prefix, 0, Math.min(prefix.length, entry.byteSize), entry.byteStart);
      if (n < 4) continue;
      const end = 4 + prefix.readUInt32LE(0);
      if (end > n) continue;
      const key = prefix.toString("utf8", 4, end);
      if (keys.has(key)) hits.set(key, hits.has(key) ? null : entry);
    }
    await unity.initTexture();
    for (const [key, info] of hits) {
      if (!info) continue; // A name alone cannot distinguish duplicate sprites.
      try {
        const sprite = object(basename(source), info);
        const image = await unity.decodeSprite(sprite, env, { tightMesh: true });
        const path = cachePng(unity.encodePng(naturalSize ? image : enlarge(image)));
        let geometry: SpriteGeometry | undefined;
        if (naturalSize) {
          const data = sprite.read();
          let render = data.m_RD;
          if (data.m_SpriteAtlas?.m_PathID) {
            const atlas = env.resolve(data.m_SpriteAtlas, sprite).object?.read();
            const token = (k) => JSON.stringify(k, (_, v) => typeof v === "bigint" ? String(v) : v);
            render = atlas?.m_RenderDataMap?.find(([k]) => token(k) === token(data.m_RenderDataKey))?.[1] ?? render;
          }
          geometry = { width: image.width, height: image.height, ppu: data.m_PixelsToUnits,
            rectWidth: data.m_Rect.width, rectHeight: data.m_Rect.height, pivotX: data.m_Pivot?.x ?? 0.5,
            pivotY: data.m_Pivot?.y ?? 0.5, offsetX: render.textureRectOffset.x, offsetY: render.textureRectOffset.y };
        }
        for (const m of missing) if (m.key === key) {
          m.target.preview = { image: path, source, sprite: key };
          if (geometry) m.target.geometry = geometry;
        }
      } catch { unreadable.push(source + "#" + key); }
    }
  } catch { unreadable.push(source); }
  finally { for (const fd of handles.values()) closeSync(fd); }
}
