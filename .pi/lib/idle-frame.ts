import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

type Frame = NonNullable<ReturnType<typeof readRgbaPng>>;

export function bottomGap({ width, height, rgba }: Frame) {
  let bottom = width * height - 1;
  while (bottom >= 0 && !rgba[bottom * 4 + 3]) bottom--;
  if (bottom < 0) throw new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");
  return height - 1 - Math.floor(bottom / width);
}

export function expandedFrame(image: Frame, k: number, offsetY: number) {
  const width = 128 * k, height = 96 * k;
  const left = (width - image.width) / 2;
  const top = height - image.height + offsetY;
  const rgba = Buffer.alloc(width * height * 4);
  const stride = image.width * 4;
  for (let y = 0; y < image.height - offsetY; y++) {
    image.rgba.copy(rgba, ((top + y) * width + left) * 4, y * stride, (y + 1) * stride);
  }
  return writeRgbaPng({ width, height, rgba });
}

export function groundedFrame({ rgba, width, height }: Frame, offsetY: number) {
  const shifted = Buffer.alloc(rgba.length);
  rgba.copy(shifted, offsetY * width * 4);
  return writeRgbaPng({ width, height, rgba: shifted });
}

export function prepareIdleFrames(raw: Buffer, reduced: Buffer, factor: number, expand: boolean, floating: boolean) {
  const image = readRgbaPng(reduced);
  if (!image) throw new Error("Invalid game frame.");
  const gap = bottomGap(image);
  if (!expand) {
    const game = floating || !gap ? reduced : groundedFrame(image, gap);
    return { game, width: image.width, height: image.height };
  }
  // Measure each baseline independently. Unfake can round away a partial pixel at the feet.
  const original = readRgbaPng(raw);
  if (!original) throw new Error("Invalid original frame.");
  return {
    game: expandedFrame(image, 1, gap), width: 128, height: 96,
    hires: expandedFrame(original, factor, bottomGap(original)),
  };
}
