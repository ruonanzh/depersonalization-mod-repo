import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

const targetCoverage = 0.9;

export function frameIconForUnfake(bytes: Buffer): Buffer | undefined {
  const image = readRgbaPng(bytes);
  if (!image) return;
  const { width, height, rgba } = image;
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
  const contentWidth = right - left + 1;
  const contentHeight = bottom - top + 1;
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
