import { lstat, open, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { textureOverrides } from "../.pi/lib/editor-assets.ts";
import type { SpriteGeometry } from "./game-sprites.ts";

export type RoomPreviewReference = { type: number; key: string };
export type FrameReference = RoomPreviewReference | { resourcePath: string };
export type RoomTexture = { geometry?: SpriteGeometry; source: "project" | "bundled" | "game"; previewFile: string };

async function registeredPng(config: string, path: string, extension: string) {
  const parts = path.split(/[/\\]/);
  if (parts.shift() !== "Resources" || !parts.length || !/^\.png$/i.test(extension) ||
      parts.some(part => !part || part === "." || part === ".." || /[:\x00-\x1f]/.test(part))) return;
  const resources = dirname(config);
  const file = join(resources, ...parts) + extension;
  try {
    if (!(await lstat(file)).isFile()) return;
    const target = await realpath(file);
    const rel = relative(await realpath(resources), target);
    if (!rel || rel.split(sep)[0] === ".." || isAbsolute(rel)) return;
    const handle = await open(target, "r");
    try {
      const header = Buffer.alloc(24);
      if ((await handle.read(header)).bytesRead === header.length &&
          header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
          header.readUInt32BE(16) && header.readUInt32BE(20)) return target;
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function resolveRoomPreviewTexture(config: string, reference: RoomPreviewReference, assets?: string): Promise<RoomTexture | undefined> {
  return (await resolveRoomPreviewTextures(config, [reference], assets))[0];
}

export async function resolveRoomPreviewTextures(config: string, refs: (FrameReference | undefined)[], assets?: string) {
  const keys = refs.filter((r): r is RoomPreviewReference => !!r && "key" in r);
  const rows = await textureOverrides(config, assets, keys);
  const images = new Array<RoomTexture | undefined>(refs.length).fill(undefined);
  const jobs = [];
  for (const [i, ref] of refs.entries()) {
    if (!ref) continue;
    const row = "key" in ref && rows.get(ref);
    if (row) {
      const previewFile = await registeredPng(row.root, row.path, row.extension);
      if (previewFile) images[i] = { previewFile, source: row.root === config ? "project" : "bundled" };
      continue;
    }
    const request = "key" in ref ? ref : { ...ref, type: 1023, key: ref.resourcePath };
    jobs.push({ ...request, i, source: "game" as const, previewFile: null as string | null, geometry: undefined as SpriteGeometry | undefined });
  }
  if (assets && jobs.length) {
    const { fillEditorTexturePreviews } = await import("./editor-texture-previews.ts");
    await fillEditorTexturePreviews(assets, jobs);
    for (const { i, previewFile, geometry } of jobs)
      if (previewFile) images[i] = { previewFile, source: "game", geometry };
  }
  return images;
}
