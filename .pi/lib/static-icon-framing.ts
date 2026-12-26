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

// Walk only outside transparency so rings and other enclosed holes stay open.
export function outlineItemIcon(bytes: Buffer): Buffer {
  const image = readRgbaPng(bytes);
  if (!image) return bytes;
  const { width, height, rgba } = image;
  const output = Buffer.from(rgba);
  const exterior = new Set<number>();
  const visit = (i: number) => {
    if (rgba[i * 4 + 3] === 0) exterior.add(i);
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }

  let changed = false;
  for (const i of exterior) {
    const x = i % width;
    const neighbors = [];
    if (x > 0) neighbors.push(i - 1);
    if (x + 1 < width) neighbors.push(i + 1);
    if (i >= width) neighbors.push(i - width);
    if (i + width < width * height) neighbors.push(i + width);

    // Use the darkest adjacent solid pixel. Never extend an existing dark edge.
    let darkest = 256, source = -1;
    for (const n of neighbors) {
      visit(n);
      const j = n * 4;
      if (rgba[j + 3] !== 255) continue;
      const light = 0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2];
      if (light < darkest) {
        darkest = light;
        source = j;
      }
    }
    if (source < 0 || darkest < 65) continue;
    for (let c = 0; c < 3; c++) {
      output[i * 4 + c] = 9 + Math.round(rgba[source + c] * 0.16);
    }
    output[i * 4 + 3] = 255;
    changed = true;
  }
  return changed ? writeRgbaPng({ width, height, rgba: output }) : bytes;
}
