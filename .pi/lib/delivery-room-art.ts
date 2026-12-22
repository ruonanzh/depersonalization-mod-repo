import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { runAssetWorker } from "./asset-worker";
import { resolveEditorTexture } from "./editor-assets";
import { isGameType } from "./editor-types";
import { imageLimit, readRgbaPng } from "./mod-asset-image";
import { parseEs3 } from "./es3";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";
import { textRoomBackground } from "./text-room-background";

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

async function realFileInside(directory: string, file: string) {
  const root = await realpath(directory);
  const actual = await realpath(file);
  const suffix = relative(root, actual);
  if (!suffix || suffix === ".." || suffix.startsWith(".." + sep) || isAbsolute(suffix)) return;
  if ((await lstat(file)).isFile()) return actual;
}

function sameImage(actual: Buffer, expected: Buffer) {
  if (actual.equals(expected)) return true;
  const a = readRgbaPng(actual), b = readRgbaPng(expected);
  return !!a && !!b && a.width === b.width && a.height === b.height && a.rgba.equals(b.rgba);
}

async function matchesImage(directory: string, source: string, expected: Buffer, signal?: AbortSignal) {
  signal?.throwIfAborted();
  try {
    const inline = /^data:image\/png;base64,(.*)$/is.exec(source);
    if (inline) {
      const encoded = inline[1].replace(/\s/g, "");
      return encoded.length <= Math.ceil(imageLimit / 3) * 4 && sameImage(Buffer.from(encoded, "base64"), expected);
    }
    if (!/\.png$/i.test(source) || /[\\?#]/.test(source)) return false;
    const parts = source.replace(/^\.\//, "").split("/").map(part => decodeURIComponent(part));
    if (!parts.every(isSafeSegment)) return false;
    const file = await realFileInside(directory, join(directory, ...parts));
    return !!file && (await lstat(file)).size <= imageLimit && sameImage(await readFile(file, { signal }), expected);
  } catch {
    signal?.throwIfAborted();
    return false;
  }
}

async function readBackground(project: string, config: string, reference: { type: number; key: string }, gameAssets?: string, signal?: AbortSignal) {
  try {
    const source = await resolveEditorTexture(project, config, reference.type, reference.key, gameAssets);
    const file = source?.source === "project" && source.previewFile
      ? await realFileInside(project, source.previewFile)
      : gameAssets && (await runAssetWorker<{ previewFile: string } | undefined>({
        kind: "room-preview-texture", root: config, assets: gameAssets, reference,
      }, signal))?.previewFile;
    if (!file) return;
    const bytes = await readFile(file, { signal });
    if (bytes.subarray(0, pngSignature.length).equals(pngSignature)) return bytes;
  } catch {
    signal?.throwIfAborted();
  }
}

export async function checkDeliveryRoomArt(
  parent: string,
  roomConfigPath: string,
  preview: { sources: string[]; unavailable: boolean; fallbackSources?: string[] },
  gameAssets?: string,
  signal?: AbortSignal,
): Promise<"missing" | "mismatch" | "unverified" | undefined> {
  if (!/^GameModules\/[^/]+\/Room\/[^/]+\.txt$/.test(roomConfigPath) ||
      !roomConfigPath.split("/").every(isSafeSegment)) return;
  const project = join(parent, PROJECT_NAME);
  const config = join(project, configDir);
  let room: Record<string, unknown> | undefined;
  try {
    const file = await realFileInside(config, join(config, roomConfigPath));
    if (!file) return;
    const data = parseEs3(await readFile(file, { encoding: "utf8", signal }));
    room = object(object(data?.Room)?.value);
  } catch {
    signal?.throwIfAborted();
    return;
  }
  if (!room || !isGameType(room.__type, "TextRoomConfig")) return;
  const candidates = preview.sources.length || preview.unavailable ? preview.sources :
    preview.fallbackSources?.length === 1 ? preview.fallbackSources : [];
  const reference = textRoomBackground(room);
  const expected = reference ? await readBackground(project, config, reference, gameAssets, signal) : undefined;
  if (!expected) return preview.unavailable && !candidates.length ? undefined : "unverified";
  if (!candidates.length) return "missing";
  if (candidates.length !== 1 || preview.unavailable || !await matchesImage(join(parent, ".preview"), candidates[0], expected, signal))
    return "mismatch";
}
