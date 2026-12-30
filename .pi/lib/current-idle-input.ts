import { join } from "node:path";
import { runAssetWorker } from "./asset-worker.ts";
import { resolveEditorTexture } from "./editor-assets.ts";
import { currentIdle } from "./idle-animation-input.ts";
import { startingClip } from "./movement-defaults.ts";
import { boundedFile, checksum, IdleAnimationError } from "./idle-animation-job.ts";
import { isInvestigator, padIdleFrame, prepareIdleFrames } from "./idle-frame.ts";
import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";
import { configDir, PROJECT_NAME } from "./native-project.ts";
import { object } from "./room-design.ts";
import { planStaticAsset } from "./static-asset-plan.ts";

export async function currentIdleInput(
  mod: string,
  assets: string | undefined,
  name: string,
  signal?: AbortSignal,
) {
  const { root, model } = await currentIdle(mod, assets, name);
  const sprite = object(startingClip(model)?.SpriteDatas[0]);
  if (!sprite) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  const texture = object(sprite.AnimSprite);
  const project = join(mod, PROJECT_NAME);
  const config = join(project, configDir);
  const type = Number(texture?.ReferenceType ?? 1018);
  let game: Buffer | undefined;
  if (typeof texture?.Key === "string" && texture.Key) {
    const local = await resolveEditorTexture(project, config, type, texture.Key);
    if (local?.previewFile) game = await boundedFile(mod, local.previewFile, 16 * 1024 * 1024, signal);
    if (!game && root !== config && root !== assets) {
      const bundled = await resolveEditorTexture(join(root, "../../.."), root, type, texture.Key);
      if (bundled?.previewFile && assets)
        game = await boundedFile(assets, bundled.previewFile, 16 * 1024 * 1024, signal);
    }
  }
  if (!game && assets) {
    game = Buffer.from(await runAssetWorker<Uint8Array>({ kind: "current-idle", assets, first: sprite }, signal));
  }
  if (!game) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  return prepareCurrentFrame(game, name);
}

export function prepareCurrentFrame(game: Buffer, name: string) {
  const original = readRgbaPng(game);
  if (!original) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  const expand = isInvestigator(name) && original.width <= 48 && original.height <= 64;
  // Keep original margins for non-investigators. Pad extreme aspect ratios before video submission.
  const width = expand ? 48 : Math.max(original.width, Math.ceil(original.height / 2.5));
  const height = expand ? 64 : Math.max(original.height, Math.ceil(original.width / 2.5));
  const { factor: scale, source } = planStaticAsset("idleFrame", width + "x" + height);
  const image = padIdleFrame(original, width, height);
  if (image !== original) game = writeRgbaPng(image);
  const { rgba } = image;
  const high = Buffer.alloc(source.width * source.height * 4);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const index = Math.floor(y / scale) * width + Math.floor(x / scale);
      high.writeUInt32BE(rgba.readUInt32BE(index * 4), (y * source.width + x) * 4);
    }
  }
  const frames = prepareIdleFrames({ ...source, rgba: high }, game, scale, expand, !expand);
  const { hires: first, chromaKey } = frames;
  game = frames.game;
  return {
    first,
    game,
    info: {
      firstFramePath: "first-frame.png",
      gameFramePath: "game-frame.png",
      gameWidth: frames.width,
      gameHeight: frames.height,
      scale,
      chromaKey,
      sha256: checksum(first),
      gameSha256: checksum(game),
    },
  };
}
