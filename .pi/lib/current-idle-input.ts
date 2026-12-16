import { join } from "node:path";
import { runAssetWorker } from "./asset-worker.ts";
import { resolveEditorTexture } from "./editor-assets.ts";
import { currentIdle } from "./idle-animation-input.ts";
import { boundedFile, checksum, IdleAnimationError } from "./idle-animation-job.ts";
import { videoFrame } from "./idle-frame.ts";
import { readRgbaPng } from "./mod-asset-image.ts";
import { configDir, PROJECT_NAME } from "./native-project.ts";
import { object } from "./room-design.ts";
import { planStaticAsset } from "./static-asset-plan.ts";

export async function currentIdleInput(
  mod: string,
  assets: string | undefined,
  name: string,
  signal?: AbortSignal,
) {
  const { anim, root } = await currentIdle(mod, assets, name);
  const sprite = Array.isArray(anim.SpriteDatas) ? object(anim.SpriteDatas[0]) : undefined;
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
  const image = game && readRgbaPng(game);
  if (!game || !image) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  const { width, height, rgba } = image;
  const { factor: scale, source } = planStaticAsset("idleFrame", width + "x" + height);
  const high = Buffer.alloc(source.width * source.height * 4);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const index = Math.floor(y / scale) * width + Math.floor(x / scale);
      high.writeUInt32BE(rgba.readUInt32BE(index * 4), (y * source.width + x) * 4);
    }
  }
  const { hires: first, chromaKey } = videoFrame({ ...source, rgba: high }, true);
  return {
    first,
    game,
    info: {
      firstFramePath: "first-frame.png",
      gameFramePath: "game-frame.png",
      gameWidth: width,
      gameHeight: height,
      scale,
      chromaKey,
      sha256: checksum(first),
      gameSha256: checksum(game),
    },
  };
}
