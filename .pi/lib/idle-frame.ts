import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

type Frame = NonNullable<ReturnType<typeof readRgbaPng>>;

export function bottomGap({ width, height, rgba }: Frame, minAlpha = 1) {
  let bottom = width * height - 1;
  while (bottom >= 0 && rgba[bottom * 4 + 3] < minAlpha) bottom--;
  if (bottom < 0) throw new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");
  return height - 1 - Math.floor(bottom / width);
}

function positionFrame(image: Frame, offsetY: number, expandScale?: number) {
  if (!expandScale && !offsetY) return image;
  const width = expandScale ? 128 * expandScale : image.width;
  const height = expandScale ? 96 * expandScale : image.height;
  const left = (width - image.width) / 2;
  const top = height - image.height + offsetY;
  const rgba = Buffer.alloc(width * height * 4);
  const stride = image.width * 4;
  for (let y = 0; y < image.height - offsetY; y++) {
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

export function videoFrame(original: Frame, floating: boolean, expandScale?: number) {
  // Match AOTA's binary alpha cutoff before measuring the baseline, so a faint fringe
  // cannot move the feet. Only the decoded video copy is modified.
  const gap = bottomGap(original, 128);
  const rawOffsetY = floating ? 0 : gap;
  const key = videoKey(original.rgba);
  const frame = positionFrame(original, rawOffsetY, expandScale);
  for (let i = 0; i < frame.rgba.length; i += 4) {
    if (frame.rgba[i + 3] < 128) frame.rgba.writeUInt32BE(key * 256 + 255, i);
    else frame.rgba[i + 3] = 255;
  }
  const chromaKey = "#" + key.toString(16).padStart(6, "0").toUpperCase();
  return { hires: writeRgbaPng(frame), chromaKey, rawOffsetY };
}

export function prepareIdleFrames(raw: Buffer, reduced: Buffer, factor: number, expand: boolean, floating: boolean) {
  const image = readRgbaPng(reduced);
  if (!image) throw new Error("Invalid game frame.");
  const gap = bottomGap(image);
  // Measure each baseline independently. Unfake can round away a partial pixel at the feet.
  const original = readRgbaPng(raw);
  if (!original) throw new Error("Invalid original frame.");
  const game = expand || (!floating && gap) ? groundedFrame(image, gap, expand ? 1 : undefined) : reduced;
  return {
    game, width: expand ? 128 : image.width, height: expand ? 96 : image.height,
    ...videoFrame(original, floating, expand ? factor : undefined),
  };
}
