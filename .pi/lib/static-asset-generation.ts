import { fitReference } from "./mod-asset-fit.ts";
import { artPrompt, recipeFor, type OriginalStyleReference } from "./static-art.ts";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { applyWrites } from "./copy-room.ts";
import { AssetGenerationError } from "./asset-generation-error.ts";
import { resolveUserPath } from "./game-paths.ts";
import { prepareIdleFrames } from "./idle-frame.ts";
import { idleFramePage } from "./idle-frame-page.ts";
import { idleFrameMetadata } from "./idle-animation-input.ts";
import { idleVisiblePalette } from "./idle-animation-color.ts";
import { encodeStartingPalette } from "./starting-palette.ts";
import { findUnfake, runUnfake } from "./static-asset-unfake.ts";
import { preparePng, pngInfo, readRgbaPng } from "./mod-asset-image.ts";
import { boundProjectParent, projectParent } from "./native-project.ts";
import { frameIconForUnfake, outlineItemIcon } from "./static-icon-framing.ts";

import { planStaticAsset, type AssetPlan, type GenerationType, type ImageSize } from "./static-asset-plan.ts";
export { generationTypes, planStaticAsset, staticAssetTypes, type AssetPlan, type ImageSize, type StaticAssetType } from "./static-asset-plan.ts";
export type AssetGenerationInput = { prompt: string; plan: AssetPlan; references: Buffer[] };
type AssetRequest = {
  modDir: string;
  type?: GenerationType;
  floating?: boolean;
  grounded?: boolean;
  modelName?: string;
  background?: "opaque" | "transparent";
  prompt?: string;
  size?: string;
  playerReference?: string;
  gameReference?: string;
};
type AssetServices = {
  extractIdle: (mod: string, modelName: string, signal?: AbortSignal) => ReturnType<typeof import("./current-idle-input.ts").currentIdleInput>;
  resolveIdleReference: (model: string, size?: string, signal?: AbortSignal) => Promise<Awaited<ReturnType<typeof import("./idle-reference.ts").prepareReference>>>;
  resolveDefaultStyle: (reference: OriginalStyleReference, signal?: AbortSignal) => Promise<string | undefined>;
  confirm: () => Promise<boolean>;
  generate: (input: AssetGenerationInput, signal?: AbortSignal) => Promise<Buffer>;
  findUnfake: () => Promise<string>;
  unfake: typeof runUnfake;
};


export { AssetGenerationError };

const maxReferenceBytes = 16 * 1024 * 1024;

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

function invalidReference(role: "player" | "game" | "style") {
  return new AssetGenerationError("ASSET_REFERENCE_INVALID",
    role === "style" ? "Could not load the built-in style image. Check the game directory with try_set_game_dir and verify the game files." :
    "Use a readable local " + role + " reference image that can be sent as a PNG up to 16 MiB.");
}

async function readReference(cwd: string, input: string, role: "player" | "game" | "style", signal?: AbortSignal, scale = 1) {
  // Limit relative paths to this workspace. Absolute local paths can be used for attachments or installed art.
  if (!input.trim() || /[\x00-\x1f]|^[\\/]{2}|^[a-z][a-z\d+.-]*:\/\//i.test(input) ||
    process.platform === "win32" && /^[a-z]:(?![\\/])/i.test(input)) throw invalidReference(role);
  try {
    const file = resolveUserPath(cwd, input);
    const fromWorkspace = portable(cwd, file);
    if (!isAbsolute(input) && !/^~[\\/]/.test(input) &&
      (fromWorkspace === ".." || fromWorkspace.startsWith("../") || isAbsolute(fromWorkspace))) throw invalidReference(role);
    if (!(await lstat(file)).isFile()) throw invalidReference(role);
    const bytes = await fitReference(await preparePng(file, signal), signal, scale);
    if (bytes.length > maxReferenceBytes) throw invalidReference(role);
    return bytes;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AssetGenerationError && error.code === "UNFAKE_REQUIRED") throw error;
    throw invalidReference(role);
  }
}

async function readDefaultStyle(cwd: string, reference: OriginalStyleReference, services: AssetServices, scale: number, signal?: AbortSignal) {
  let file: string | undefined;
  try {
    file = await services.resolveDefaultStyle(reference, signal);
  } catch {
    signal?.throwIfAborted();
    throw invalidReference("style");
  }
  signal?.throwIfAborted();
  if (!file) throw invalidReference("style");
  return readReference(cwd, file, "style", signal, scale);
}

function containsSize(image: ImageSize, target: ImageSize) {
  return image.width === target.width && image.height === target.height;
}

type Picture = { file: string; bytes: Buffer };

async function deliverFrame(
  workspace: string, dir: string, id: string, game: Picture, high: Buffer, chromaKey: string,
  generated: { raw: Picture; reduced: Picture; expand: boolean; references: Buffer[] } | undefined, signal?: AbortSignal,
) {
  const frame = readRgbaPng(game.bytes);
  if (!frame) throw new AssetGenerationError("IDLE_INPUT_INVALID", "Use a sprite model with a readable first frame in idle or its default action.");
  const hires = { file: join(dir, "asset-video-" + id + ".png"), bytes: high };
  const command = await findUnfake();
  const colors = await idleVisiblePalette(command, frame, signal).catch(() => {
    signal?.throwIfAborted();
    throw new AssetGenerationError("IDLE_VIDEO_PALETTE", "Unfake could not derive the starting frame palette.");
  });
  const palette = { file: join(dir, "asset-video-" + id + ".gpl"), bytes: encodeStartingPalette(colors) };
  const references = [...(generated?.references ?? [])];
  if (references[1]) {
    // Share only the decoded player image, never its ancillary PNG chunks or source path.
    references[1] = await runUnfake(command, references[1], { factor: 1, maxOutputBytes: 64 * 1024 * 1024 }, signal);
  }
  const page = {
    file: join(dir, "idle-" + id + ".modpage.html"),
    bytes: idleFramePage(game, generated?.raw ?? game, generated?.reduced ?? game, hires, chromaKey,
      generated?.expand ?? false, { file: palette.file, colors }, references, !generated),
  };
  await checkPreviewDirectory(dir, true);
  await applyWrites([...(game === generated?.reduced ? [] : [game]), hires, palette,
    idleFrameMetadata(game, hires, chromaKey, palette.bytes), page], signal);
  return { pagePath: portable(workspace, page.file), previewPath: portable(workspace, game.file),
    width: frame.width, height: frame.height, firstFramePath: portable(workspace, hires.file),
    palettePath: portable(workspace, palette.file), chromaKey };
}

export async function generateStaticAsset(
  cwd: string, entries: readonly unknown[], request: AssetRequest, services: AssetServices, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const workspace = await realpath(cwd);
  const dir = join(parent, ".preview");
  await checkPreviewDirectory(dir);
  const recipe = recipeFor(request.type ?? "general");
  if (request.prompt === undefined && request.type === "idleFrame" && request.modelName?.trim() &&
      [request.size, request.background, request.floating, request.grounded, request.playerReference, request.gameReference].every(v => v === undefined)) {
    const { game, first, info } = await services.extractIdle(parent, request.modelName, signal).catch(() => {
      signal?.throwIfAborted();
      throw new AssetGenerationError("IDLE_INPUT_INVALID", "Use a sprite model with a readable first frame in idle or its default action.");
    });
    const id = randomUUID();
    const picture = { file: join(dir, "asset-expanded-" + id + ".png"), bytes: game };
    return { modelName: request.modelName, processing: "extracted",
      ...await deliverFrame(workspace, dir, id, picture, first, info.chromaKey, undefined, signal) };
  }
  if ((!request.prompt?.trim() && !(recipe && request.playerReference)) || (request.prompt?.length ?? 0) > 12_000)
    throw new AssetGenerationError("ASSET_PROMPT_INVALID", "Provide a nonblank image prompt of at most 12000 characters.");
  const type = request.type ?? "general";
  const { modelName, grounded, floating } = request;
  if (type !== "idleFrame" && (modelName !== undefined || grounded !== undefined || floating !== undefined)) {
    throw new AssetGenerationError("IDLE_FRAME_INVALID", "Use modelName and grounded only with idleFrame.");
  }
  // Existing calls can still supply an extracted gameReference and the legacy floating flag.
  if (type === "idleFrame" && (request.background === "opaque" ||
      (modelName === undefined ? !request.gameReference : !modelName.trim() || request.gameReference !== undefined) ||
      (floating !== undefined && (modelName !== undefined || grounded !== undefined || floating && !request.size)))) {
    throw new AssetGenerationError("IDLE_FRAME_INVALID", "For idleFrame, supply modelName and omit gameReference, floating and opaque backgrounds.");
  }
  if (request.size !== undefined && modelName) planStaticAsset(type, request.size);
  const reference = modelName ? await services.resolveIdleReference(modelName, request.size, signal) : undefined;
  signal?.throwIfAborted();
  const plan = planStaticAsset(type, recipe?.size ? undefined : reference?.size ?? request.size, request.background);
  const references: Buffer[] = [];
  if (reference) {
    if (reference.bytes.length > maxReferenceBytes) throw invalidReference("game");
    references.push(Buffer.from(reference.bytes));
  } else if (!recipe && request.gameReference !== undefined) {
    references.push(await readReference(cwd, request.gameReference, "game", signal, type === "general" ? plan.factor : 1));
  }
  if (request.playerReference !== undefined)
    references.push(await readReference(cwd, request.playerReference, "player", signal));
  if (recipe) references.push(await readDefaultStyle(cwd, recipe.reference, services, plan.factor, signal));
  const prompt = artPrompt(type, request.prompt ?? "", !!request.playerReference);
  const scene = recipe && "scene" in recipe.reference;
  const command = scene || type === "npc" || plan.factor > 1 ? await services.findUnfake() : undefined;
  if (!await services.confirm() || signal?.aborted) {
    signal?.throwIfAborted();
    throw new AssetGenerationError("ARK_GENERATION_NOT_CONFIRMED", "Ark image generation was not confirmed.");
  }
  const bytes = await services.generate({ prompt, plan, references }, signal);
  signal?.throwIfAborted();
  let source: ImageSize;
  try { source = pngInfo(bytes); }
  catch { throw new AssetGenerationError("ARK_IMAGE_INVALID", "Ark did not return a valid PNG."); }
  const matches = containsSize(source, plan.source);
  const id = randomUUID();
  const stem = join(dir, (scene ? "scene-" : "asset-generated-") + id);
  const rawFile = stem + (command || !matches ? ".raw.png" : ".png");
  const rawPath = portable(workspace, rawFile);
  await checkPreviewDirectory(dir, true);
  await applyWrites([{ file: rawFile, bytes }], signal);
  if (!matches) throw new AssetGenerationError("ARK_IMAGE_SIZE_MISMATCH", "Ark returned a different source canvas.", rawPath);

  let reduced = { file: rawFile, bytes };
  if (command) {
    let prepared: Buffer;
    try {
      const input = recipe?.frameIcon ? frameIconForUnfake(bytes) ?? rawFile : rawFile;
      const reduction = scene ? { ...plan, maxColors: 128 } : type === "myth-entry" ? { ...plan, maxColors: 64 } : plan;
      prepared = await services.unfake(command, input, reduction, signal);
      if (!containsSize(pngInfo(prepared), plan.output)) throw new Error("Unexpected output dimensions.");
      if (type === "item" || type === "myth-entry") prepared = outlineItemIcon(prepared);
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
    const expand = reference?.expand ?? (request.size === undefined);
    const preserveSpace = grounded === false || floating === true;
    const targetGap = grounded === undefined ? reference?.bottomGap ?? 0 : 0;
    const frame = prepareIdleFrames(bytes, reduced.bytes, plan.factor, expand, preserveSpace, targetGap);
    const base = join(dir, (expand ? "asset-expanded-" : "asset-grounded-") + id);
    const game = frame.game === reduced.bytes ? reduced : { file: base + ".png", bytes: frame.game };
    return {
      ...result, ...await deliverFrame(workspace, dir, id, game, frame.hires, frame.chromaKey,
        { raw: { file: rawFile, bytes }, reduced, expand, references }, signal),
      ...(reference && { modelName, referenceFrame: reference.frame, gameReference: reference.gameReference,
        size: reference.size, referenceBottomGap: reference.bottomGap, bottomGap: frame.bottomGap }),
      ...(command ? { unfakePath: result.previewPath } : {}),
    };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AssetGenerationError) throw error;
    if (error instanceof Error && error.message.startsWith("IDLE_FRAME_INVALID: The reference bottom margin"))
      throw new AssetGenerationError("IDLE_FRAME_INVALID", error.message.slice("IDLE_FRAME_INVALID: ".length), rawPath);
    throw new AssetGenerationError("IDLE_FRAME_FAILED", "Check the generated PNGs before retrying.", rawPath);
  }
}
