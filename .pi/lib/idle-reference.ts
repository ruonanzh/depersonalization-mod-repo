import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cachePng, type Preview } from "../../tools/asset-previews.ts";
import { fillGamePreviews, type SpriteGeometry } from "../../tools/game-sprites.ts";
import { sceneSprite } from "../../tools/scene-sprite-references.ts";
import { tableFiles } from "../../tools/shipped-configs.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { bottomGap, isInvestigator } from "./idle-frame.ts";
import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";
import { roleModelData } from "./role-model.ts";
import { object } from "./room-design.ts";
import { planStaticAsset } from "./static-asset-plan.ts";

const invalid = () => new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");
const missing = () => new Error("IDLE_REFERENCE_MISSING: Choose an original RoleModel with a readable idle first frame.");

export function renderReference(bytes: Buffer, geometry: SpriteGeometry, requested?: string, model = "") {
  const image = readRgbaPng(bytes);
  const { width, height, rectWidth, rectHeight } = geometry;
  const left = Math.round(geometry.offsetX);
  const top = rectHeight - height - Math.round(geometry.offsetY);
  if (!image || image.width !== width || image.height !== height ||
    ![rectWidth, rectHeight, left, top].every(Number.isSafeInteger) ||
    left < 0 || top < 0 || left + width > rectWidth || top + height > rectHeight) throw invalid();

  const investigator = isInvestigator(model);
  const size = requested ?? (investigator ? "48x64" : rectWidth + "x" + rectHeight);
  const { factor, source, output } = planStaticAsset("general", size, "transparent");
  // Unity's textureRectOffset starts at the bottom left. Fit the full rect,
  // including the transparent margins, without stretching on a different canvas.
  // Some investigators use a tight sprite rect. Preserve their relative heights.
  const native = investigator && output.width === 48 && output.height === 64;
  const scale = native ? 1 : Math.min(output.width / rectWidth, output.height / rectHeight);
  if (native && (rectWidth > output.width || rectHeight > output.height)) throw invalid();
  const x0 = (output.width - rectWidth * scale) / 2;
  const y0 = output.height - rectHeight * scale;
  const rgba = Buffer.alloc(source.width * source.height * 4);
  for (let y = 0; y < source.height; y++) {
    const sy = Math.floor((Math.floor(y / factor) + 0.5 - y0) / scale) - top;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < source.width; x++) {
      const sx = Math.floor((Math.floor(x / factor) + 0.5 - x0) / scale) - left;
      if (sx < 0 || sx >= width) continue;
      const color = image.rgba.readUInt32BE((sy * width + sx) * 4);
      rgba.writeUInt32BE(color, (y * source.width + x) * 4);
    }
  }
  const reference = { ...source, rgba };
  // The restored canvas includes both the atlas offset and transparent rows in the cropped sprite.
  const gap = bottomGap(reference) / factor;
  return {
    bytes: writeRgbaPng(reference), size, factor,
    bottomGap: investigator ? 0 : gap, expand: investigator && requested === undefined,
  };
}


export function restoreIdleSprite(bytes: Buffer, geometry: SpriteGeometry) {
  const image = readRgbaPng(bytes);
  const { width, height, rectWidth, rectHeight } = geometry;
  const left = Math.round(geometry.offsetX);
  const top = rectHeight - height - Math.round(geometry.offsetY);
  if (!image || image.width !== width || image.height !== height ||
    ![rectWidth, rectHeight, left, top].every(Number.isSafeInteger) ||
    left < 0 || top < 0 || left + width > rectWidth || top + height > rectHeight ||
    rectWidth * rectHeight > 8294400) throw invalid();
  const rgba = Buffer.alloc(rectWidth * rectHeight * 4);
  for (let y = 0; y < height; y++)
    image.rgba.copy(rgba, ((top + y) * rectWidth + left) * 4, y * width * 4, (y + 1) * width * 4);
  return writeRgbaPng({ width: rectWidth, height: rectHeight, rgba });
}

async function idleSpriteSource(assets: string, first: Record<string, unknown>) {
  const texture = object(first.AnimSprite);
  const ref = object(first.Sprite)?._ES3Ref;
  const scene = sceneSprite(
    typeof texture?.Key === "string" ? { Key: texture.Key, ReferenceType: Number(texture.ReferenceType ?? 1018) } : undefined,
    ref == null ? undefined : String(ref),
  );
  if (!scene.resourceKey && !scene.spriteRef) throw missing();
  const target: { preview: Preview | null; geometry?: SpriteGeometry } = { preview: null };
  await fillGamePreviews(assets, [{ key: scene.resourceKey || "", scene, target }], [], true);
  if (!target.preview?.image || !target.geometry) throw missing();
  return { bytes: readFileSync(target.preview.image), geometry: target.geometry, frame: scene.resourceKey || scene.spriteRef };
}

export async function gameIdleSprite(assets: string, first: Record<string, unknown>) {
  const source = await idleSpriteSource(assets, first);
  return restoreIdleSprite(source.bytes, source.geometry);
}

export async function prepareReference(assets: string, model: string, requested?: string) {
  const files = tableFiles(join(assets, "Game", "RoleModel"));
  const exact = join(assets, "Game", "RoleModel", model + ".txt");
  files.sort((a, b) => Number(b === exact) - Number(a === exact));
  for (const file of files) {
    const record = roleModelData(parseCompatibleEs3(readFileSync(file, "utf8"))?.Data);
    if (!record || record.ModelName !== model) continue;
    const animations = record.AnimationList;
    const idle = Array.isArray(animations) ? object(animations.find(a => object(a)?.Key === "idle")) : undefined;
    const first = Array.isArray(idle?.SpriteDatas) ? object(idle.SpriteDatas[0]) : undefined;
    if (!first) throw missing();
    const {bytes, geometry, frame} = await idleSpriteSource(assets, first);
    const rendered = renderReference(bytes, geometry, requested, model);
    return { model, frame, ...rendered, gameReference: cachePng(rendered.bytes) };
  }
  throw missing();
}
