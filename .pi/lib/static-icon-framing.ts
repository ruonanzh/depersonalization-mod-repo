import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

const targetCoverage = 0.9;

export function opaqueBounds({ width, height, rgba }: { width: number; height: number; rgba: Buffer }) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

export function frameIconForUnfake(bytes: Buffer): Buffer | undefined {
  const image = readRgbaPng(bytes);
  if (!image) return;
  const bounds = opaqueBounds(image);
  if (!bounds) return;
  const { width, height, rgba } = image;
  const { left, top, width: contentWidth, height: contentHeight } = bounds;
  const coverage = Math.max(contentWidth / width, contentHeight / height);
  if (coverage >= targetCoverage) return;

  const scale = targetCoverage / coverage;
  const scaledWidth = Math.round(contentWidth * scale);
  const scaledHeight = Math.round(contentHeight * scale);
  const outputLeft = Math.floor((width - scaledWidth) / 2);
  const outputTop = Math.floor((height - scaledHeight) / 2);
  const output = Buffer.alloc(rgba.length);
  // Nearest-neighbor enlargement keeps the generated pixel colors for Unfake.
  for (let y = 0; y < scaledHeight; y++) {
    const sy = top + Math.floor((y + 0.5) * contentHeight / scaledHeight);
    for (let x = 0; x < scaledWidth; x++) {
      const sx = left + Math.floor((x + 0.5) * contentWidth / scaledWidth);
      const source = (sy * width + sx) * 4;
      const target = ((outputTop + y) * width + outputLeft + x) * 4;
      output.writeUInt32BE(rgba.readUInt32BE(source), target);
    }
  }
  return writeRgbaPng({ width, height, rgba: output });
}

// tmodloader-mod-repo d49b2a6, styleFrames: one frame, block 1, palette null.
export function outlineItemIcon(bytes: Buffer): Buffer {
  const image = readRgbaPng(bytes);
  if (!image) return bytes;
  const { width, height, rgba } = image;
  const row = width * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const alpha = i + 3;
      if (!rgba[alpha]) continue;
      const edge =
        x === 0 || x === width - 1 || y === 0 || y === height - 1 ||
        !rgba[alpha - 4] || !rgba[alpha + 4] ||
        !rgba[alpha - row] || !rgba[alpha + row];
      if (edge) {
        for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(rgba[i + c] * 0.52);
      }
    }
  }
  return writeRgbaPng(image);
}
