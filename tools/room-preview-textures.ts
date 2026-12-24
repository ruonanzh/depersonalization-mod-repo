import { lstat, open, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { resourceRegistration } from "../.pi/lib/editor-assets.ts";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";
import type { SpriteGeometry } from "./game-sprites.ts";
import { roomConfigRoots } from "./shipped-configs.ts";

export type RoomPreviewReference = { type: number; key: string };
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
  const roots = assets ? roomConfigRoots(assets, config).reverse() : [config];
  const row = await resourceRegistration(roots, reference.type, reference.key);
  if (row && row.root !== assets) {
    const previewFile = await registeredPng(row.root, row.path, row.extension);
    if (previewFile) return { previewFile, source: row.root === config ? "project" : "bundled" };
    return;
  }
  if (assets) {
    const request = { ...reference, source: "game" as const, previewFile: null as string | null, geometry: undefined as SpriteGeometry | undefined };
    await fillEditorTexturePreviews(assets, [request]);
    if (request.previewFile) return { previewFile: request.previewFile, source: "game", geometry: request.geometry };
  }
}
