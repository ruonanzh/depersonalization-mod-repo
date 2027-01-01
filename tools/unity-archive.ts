import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import type { UnityPointer } from "./scene-sprite-references.ts";

export const unity = createRequire(import.meta.url)("../.pi/vendor/unity-preview/dist/reader.cjs");
export type ObjectInfo = { pathId: bigint, classId: number, byteStart: number, byteSize: number };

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

export function openUnityArchive(dir: string) {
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
  function fileFor(ptr: UnityPointer, from: { fileName: string }): string | undefined {
    return ptr.m_FileID === 0
      ? from.fileName
      : index(from.fileName).metadata.externals[ptr.m_FileID - 1]?.fileName;
  }
  function locate(ptr: UnityPointer, from: { fileName: string }) {
    const name = fileFor(ptr, from);
    const info = name && ptr.m_PathID ? index(name).byId.get(ptr.m_PathID) : undefined;
    return name && info ? { name, info } : undefined;
  }
  // Consecutive atlas entries share one texture. Preserve its reader identity
  // for the decoder's cache without retaining all the textures in a scene.
  let texture: { info: ObjectInfo; reader: ReturnType<typeof object> } | undefined;
  const env = {
    resolve(ptr: UnityPointer, from: { fileName: string }) {
      if (!ptr.m_PathID) return { status: "null" };
      const hit = locate(ptr, from);
      if (hit && hit.info.classId === unity.ClassID.Texture2D) {
        if (texture?.info !== hit.info) texture = { info: hit.info, reader: object(hit.name, hit.info) };
        return { status: "found", object: texture.reader };
      }
      if (hit) return { status: "found", object: object(hit.name, hit.info) };
      const name = fileFor(ptr, from);
      return name ? { status: "objectNotFound", fileName: name } : { status: "fileIdOutOfRange" };
    },
  };
  return { index, object, locate, env, close() { for (const fd of handles.values()) closeSync(fd); } };
}
