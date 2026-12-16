import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

type Frame = NonNullable<ReturnType<typeof readRgbaPng>>;

export const isInvestigator = (name: string) => /^Model_Custom_00[0-7]$/.test(name);

export function bottomGap({ width, height, rgba }: Frame, minAlpha = 1) {
  let bottom = width * height - 1;
  while (bottom >= 0 && rgba[bottom * 4 + 3] < minAlpha) bottom--;
  if (bottom < 0) throw new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");
  return height - 1 - Math.floor(bottom / width);
}

export function padIdleFrame(image: Frame, width: number, height: number) {
  if (width < image.width || height < image.height) throw new Error("IDLE_FRAME_INVALID");
  return positionFrame(image, 0, undefined, 1, width, height);
}

function positionFrame(image: Frame, offsetY: number, expandScale?: number, minAlpha = 1,
  width = expandScale ? 128 * expandScale : image.width,
  height = expandScale ? 96 * expandScale : image.height) {
  if (width === image.width && height === image.height && !offsetY) return image;
  const left = Math.floor((width - image.width) / 2);
  const top = height - image.height + offsetY;
  const rgba = Buffer.alloc(width * height * 4);
  const stride = image.width * 4;
  const firstRow = Math.max(0, -top);
  // Moving up may discard transparent margin, never visible artwork.
  for (let i = 3; i < firstRow * stride; i += 4) {
    if (image.rgba[i] >= minAlpha)
      throw new Error("IDLE_FRAME_INVALID: The reference bottom margin would crop the sprite. Leave more room above it or set grounded to false.");
  }
  for (let y = firstRow; y < Math.min(image.height, height - top); y++) {
    image.rgba.copy(rgba, ((top + y) * width + left) * 4, y * stride, (y + 1) * stride);
  }
  return { width, height, rgba };
}

export function groundedFrame(image: Frame, offsetY: number, expandScale?: number) {
  return writeRgbaPng(positionFrame(image, offsetY, expandScale));
}

// AOTA keys a range of magentas. Check the actual sprite since DP has no locked palette.
function overlapsMagenta(rgba: Buffer) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    if (isIdleMagenta(r, g, b)) return true;
  }
  return false;
}

export function isIdleMagenta(r: number, g: number, b: number) {
  return r - g > 55 && b - g > 50 && r > 115 && b > 100;
}

function videoKey(rgba: Buffer) {
  if (!overlapsMagenta(rgba)) return 0xff00ff;
  // Pick the alternative whose closest foreground pixel is farthest away.
  let best = 0, distance = -1;
  for (const key of [0x00ff00, 0x00ffff, 0x0000ff, 0xffff00, 0xff0000]) {
    const r = key >> 16, g = (key >> 8) & 255, b = key & 255;
    let nearest = 255;
    for (let i = 0; i < rgba.length && nearest > distance; i += 4) {
      if (rgba[i + 3] < 128) continue;
      nearest = Math.min(nearest, Math.max(Math.abs(rgba[i] - r), Math.abs(rgba[i + 1] - g), Math.abs(rgba[i + 2] - b)));
    }
    if (nearest > distance) { best = key; distance = nearest; }
  }
  if (distance <= 32) throw new Error("No distinct video key.");
  return best;
}

export function videoFrame(original: Frame, floating: boolean, expandScale?: number, targetGap = 0) {
  // Match AOTA's binary alpha cutoff before measuring the baseline, so a faint fringe
  // cannot move the feet. Only the decoded video copy is modified.
  const gap = bottomGap(original, 128);
  const rawOffsetY = floating ? 0 : gap - targetGap;
  const key = videoKey(original.rgba);
  const frame = positionFrame(original, rawOffsetY, expandScale, 128);
  for (let i = 0; i < frame.rgba.length; i += 4) {
    if (frame.rgba[i + 3] < 128) frame.rgba.writeUInt32BE(key * 256 + 255, i);
    else frame.rgba[i + 3] = 255;
  }
  const chromaKey = "#" + key.toString(16).padStart(6, "0").toUpperCase();
  return { hires: writeRgbaPng(frame), chromaKey, rawOffsetY };
}

export function prepareIdleFrames(raw: Buffer | Frame, reduced: Buffer, factor: number, expand: boolean, floating: boolean, bottomGapPx = 0) {
  const image = readRgbaPng(reduced);
  if (!image) throw new Error("Invalid game frame.");
  if (!Number.isSafeInteger(bottomGapPx) || bottomGapPx < 0 || bottomGapPx >= (expand ? 96 : image.height))
    throw new Error("IDLE_FRAME_INVALID: The bottom margin must fit the game canvas.");
  const gap = bottomGap(image);
  const offsetY = floating ? 0 : gap - bottomGapPx;
  // Measure each baseline independently. Unfake can round away a partial pixel at the feet.
  const original = Buffer.isBuffer(raw) ? readRgbaPng(raw) : raw;
  if (!original) throw new Error("Invalid original frame.");
  const game = expand || offsetY ? groundedFrame(image, offsetY, expand ? 1 : undefined) : reduced;
  return {
    game, width: expand ? 128 : image.width, height: expand ? 96 : image.height, bottomGap: gap - offsetY,
    ...videoFrame(original, floating, expand ? factor : undefined, bottomGapPx * factor),
  };
}
