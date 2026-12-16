import { randomUUID } from "node:crypto";
import { lstat, mkdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { applyWrites } from "./copy-room.ts";
import { AssetGenerationError } from "./asset-generation-error.ts";
import { resolveUserPath } from "./game-paths.ts";
import { prepareIdleFrames } from "./idle-frame.ts";
import { idleFramePage } from "./idle-frame-page.ts";
import { idleFrameMetadata } from "./idle-animation-input.ts";
import { preparePng, pngInfo } from "./mod-asset-image.ts";
import { boundProjectParent, projectParent } from "./native-project.ts";
import { frameItemForUnfake } from "./static-item-framing.ts";

export const staticAssetTypes = ["general", "item", "magic", "npc", "npc-icon", "shop", "cover"] as const;
export type StaticAssetType = typeof staticAssetTypes[number];
export const generationTypes = [...staticAssetTypes, "idleFrame"] as const;
type GenerationType = typeof generationTypes[number];
export type ImageSize = { width: number; height: number };
export type AssetPlan = {
  source: ImageSize;
  output: ImageSize;
  factor: number;
  background: "opaque" | "transparent" | "auto";
};
export type AssetGenerationInput = { prompt: string; plan: AssetPlan; references: Buffer[] };
type AssetRequest = {
  modDir: string;
  type?: GenerationType;
  floating?: boolean;
  background?: "opaque" | "transparent";
  prompt: string;
  size?: string;
  playerReference?: string;
  gameReference?: string;
};
type AssetServices = {
  resolveDefaultStyle: (reference: OriginalStyleReference, signal?: AbortSignal) => Promise<string | undefined>;
  confirm: () => Promise<boolean>;
  generate: (input: AssetGenerationInput, signal?: AbortSignal) => Promise<Buffer>;
  findUnfake: () => Promise<string>;
  unfake: (command: string, input: string | Buffer, plan: AssetPlan, signal?: AbortSignal) => Promise<Buffer>;
};

type OriginalStyleReference = { type: number; key: string };
const originalStyleReferences: Record<Exclude<StaticAssetType, "general">, OriginalStyleReference> = {
  item: { type: 1004, key: "icon_item_luosidao" },
  magic: { type: 1008, key: "icon_magic_kuweishu" },
  npc: { type: 1011, key: "priesthood_npc_figure" },
  "npc-icon": { type: 1001, key: "icon_head_feilipu_diff_01" },
  shop: { type: 1019, key: "zhahuodian_role_1" },
  cover: { type: 1009, key: "icon_module_03" },
};

export { AssetGenerationError };

const seedreamMinPixels = 921_600;
const seedreamMaxPixels = 8_294_400;
const maxReferenceBytes = 16 * 1024 * 1024;
const presets: Record<GenerationType, { size: ImageSize; background: AssetPlan["background"] }> = {
  idleFrame: { size: { width: 48, height: 64 }, background: "transparent" },
  general: { size: { width: 2048, height: 2048 }, background: "auto" },
  item: { size: { width: 25, height: 25 }, background: "transparent" },
  magic: { size: { width: 102, height: 113 }, background: "opaque" },
  npc: { size: { width: 336, height: 505 }, background: "transparent" },
  "npc-icon": { size: { width: 64, height: 64 }, background: "transparent" },
  shop: { size: { width: 640, height: 360 }, background: "opaque" },
  cover: { size: { width: 126, height: 177 }, background: "opaque" },
};

export function planStaticAsset(type: GenerationType = "general", size?: string, requestedBackground?: AssetRequest["background"]): AssetPlan {
  const preset = presets[type];
  if (!preset) throw new AssetGenerationError("ASSET_TYPE_INVALID", "Select a supported image type.");
  const dimensions = size === undefined ? undefined : /^([1-9]\d{0,4})x([1-9]\d{0,4})$/i.exec(size);
  if (dimensions === null)
    throw new AssetGenerationError("ASSET_SIZE_INVALID", "Use a final canvas in WIDTHxHEIGHT pixels.");
  const output = dimensions ? { width: Number(dimensions[1]), height: Number(dimensions[2]) } : preset.size;
  const { width, height } = output;
  const pixels = width * height;
  if (pixels > seedreamMaxPixels || Math.max(width, height) / Math.min(width, height) > 16) {
    throw new AssetGenerationError("ASSET_SIZE_INVALID", "Choose a canvas within the Seedream area and aspect ratio limits.");
  }
  // An integer grid covers the whole canvas and keeps Unfake from cropping either edge.
  const factor = Math.ceil(Math.sqrt(seedreamMinPixels / pixels));
  const background = type === "general" && requestedBackground ? requestedBackground : preset.background;
  return { source: { width: width * factor, height: height * factor }, output, factor, background };
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const portable = (cwd: string, file: string) => relative(cwd, file).replaceAll("\\", "/");

async function checkPreviewDirectory(dir: string, create = false) {
  try {
    if ((await lstat(dir)).isDirectory()) return;
  } catch (error) {
    if (missing(error)) {
      if (!create) return;
      try { await mkdir(dir); }
      catch (mkdirError) { if ((mkdirError as NodeJS.ErrnoException).code !== "EEXIST") throw mkdirError; }
      return checkPreviewDirectory(dir);
    }
    throw error;
  }
  throw new AssetGenerationError("ASSET_PREVIEW_INVALID", ".preview must be a real directory in the bound mod.");
}

function invalidReference(role: "player" | "game") {
  return new AssetGenerationError("ASSET_REFERENCE_INVALID",
    "Use a readable local " + role + " reference image that can be sent as a PNG up to 16 MiB.");
}

async function readReference(cwd: string, input: string, role: "player" | "game", signal?: AbortSignal) {
  // Limit relative paths to this workspace. Absolute local paths can be used for attachments or installed art.
  if (!input.trim() || /[\x00-\x1f]|^[\\/]{2}|^[a-z][a-z\d+.-]*:\/\//i.test(input) ||
    process.platform === "win32" && /^[a-z]:(?![\\/])/i.test(input)) throw invalidReference(role);
  try {
    const file = resolveUserPath(cwd, input);
    const fromWorkspace = portable(cwd, file);
    if (!isAbsolute(input) && !/^~[\\/]/.test(input) &&
      (fromWorkspace === ".." || fromWorkspace.startsWith("../") || isAbsolute(fromWorkspace))) throw invalidReference(role);
    if (!(await lstat(file)).isFile()) throw invalidReference(role);
    const { bytes } = await preparePng(file, signal);
    if (bytes.length > maxReferenceBytes) throw invalidReference(role);
    return bytes;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AssetGenerationError && error.code === "UNFAKE_REQUIRED") throw error;
    throw invalidReference(role);
  }
}

async function readDefaultStyle(cwd: string, reference: OriginalStyleReference, services: AssetServices, signal?: AbortSignal) {
  let file: string | undefined;
  try {
    file = await services.resolveDefaultStyle(reference, signal);
  } catch {
    signal?.throwIfAborted();
    throw invalidReference("game");
  }
  signal?.throwIfAborted();
  if (!file) throw invalidReference("game");
  return readReference(cwd, file, "game", signal);
}

function containsSize(image: ImageSize, target: ImageSize) {
  return image.width === target.width && image.height === target.height;
}

export async function generateStaticAsset(
  cwd: string, entries: readonly unknown[], request: AssetRequest, services: AssetServices, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const workspace = await realpath(cwd);
  const dir = join(parent, ".preview");
  await checkPreviewDirectory(dir);
  if (!request.prompt.trim() || request.prompt.length > 12_000)
    throw new AssetGenerationError("ASSET_PROMPT_INVALID", "Provide a nonblank image prompt of at most 12000 characters.");
  const type = request.type ?? "general";
  if ((type === "idleFrame" && request.background === "opaque") ||
      (request.floating && (type !== "idleFrame" || request.size === undefined))) {
    throw new AssetGenerationError("IDLE_FRAME_INVALID", "Use a transparent background for idleFrame. Use floating only with idleFrame and an explicit size.");
  }
  const plan = planStaticAsset(type, request.size, request.background);
  const references: Buffer[] = [];
  if (request.gameReference !== undefined) {
    references.push(await readReference(cwd, request.gameReference, "game", signal));
  } else if (type !== "general" && type !== "idleFrame") {
    references.push(await readDefaultStyle(cwd, originalStyleReferences[type], services, signal));
  }
  if (request.playerReference !== undefined) references.push(await readReference(cwd, request.playerReference, "player", signal));
  const command = type === "npc" || plan.factor > 1 ? await services.findUnfake() : undefined;
  if (!await services.confirm() || signal?.aborted) {
    signal?.throwIfAborted();
    throw new AssetGenerationError("ARK_GENERATION_NOT_CONFIRMED", "Ark image generation was not confirmed.");
  }
  const bytes = await services.generate({ prompt: request.prompt, plan, references }, signal);
  signal?.throwIfAborted();
  let source: ImageSize;
  try { source = pngInfo(bytes); }
  catch { throw new AssetGenerationError("ARK_IMAGE_INVALID", "Ark did not return a valid PNG."); }
  const matches = containsSize(source, plan.source);
  const id = randomUUID();
  const stem = join(dir, "asset-generated-" + id);
  const rawFile = stem + (command || !matches ? ".raw.png" : ".png");
  const rawPath = portable(workspace, rawFile);
  await checkPreviewDirectory(dir, true);
  await applyWrites([{ file: rawFile, bytes }], signal);
  if (!matches) throw new AssetGenerationError("ARK_IMAGE_SIZE_MISMATCH", "Ark returned a different source canvas.", rawPath);

  let reduced = { file: rawFile, bytes };
  if (command) {
    let prepared: Buffer;
    try {
      const input = type === "item" ? frameItemForUnfake(bytes) ?? rawFile : rawFile;
      prepared = await services.unfake(command, input, plan, signal);
      if (!containsSize(pngInfo(prepared), plan.output)) throw new Error("Unexpected output dimensions.");
    } catch {
      signal?.throwIfAborted();
      throw new AssetGenerationError("UNFAKE_FAILED", "Unfake did not produce the requested game canvas. The raw PNG is available.", rawPath);
    }
    const finalFile = stem + ".png";
    await checkPreviewDirectory(dir);
    await applyWrites([{ file: finalFile, bytes: prepared }], signal);
    reduced = { file: finalFile, bytes: prepared };
  }
  const result = {
    previewPath: portable(workspace, reduced.file), rawPath, width: plan.output.width, height: plan.output.height,
    sourceWidth: source.width, sourceHeight: source.height, processing: command ? "unfake" : "none",
  };
  if (type !== "idleFrame") return result;

  try {
    const expand = request.size === undefined;
    const frame = prepareIdleFrames(bytes, reduced.bytes, plan.factor, expand, !!request.floating);
    const base = join(dir, (expand ? "asset-expanded-" : "asset-grounded-") + id);
    const game = frame.game === reduced.bytes ? reduced : { file: base + ".png", bytes: frame.game };
    const hires = { file: join(dir, "asset-video-" + id + ".png"), bytes: frame.hires };
    const page = {
      file: join(dir, "idle-" + id + ".modpage.html"),
      bytes: idleFramePage(game, { file: rawFile, bytes }, reduced, hires, frame.chromaKey, expand),
    };
    await checkPreviewDirectory(dir);
    await applyWrites([...(game === reduced ? [] : [game]), hires, idleFrameMetadata(game, hires, frame.chromaKey), page], signal);
    return {
      pagePath: portable(workspace, page.file), ...result,
      previewPath: portable(workspace, game.file), width: frame.width, height: frame.height,
      ...(command ? { unfakePath: result.previewPath } : {}),
      firstFramePath: portable(workspace, hires.file), chromaKey: frame.chromaKey,
    };
  } catch {
    signal?.throwIfAborted();
    throw new AssetGenerationError("IDLE_FRAME_FAILED", "Check the generated PNGs before retrying.", rawPath);
  }
}
