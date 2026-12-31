import { isIdleMagenta } from "./idle-frame.ts";
import { writeRgbaPng } from "./mod-asset-image.ts";
import { runUnfakePalette } from "./static-asset-unfake.ts";

type Rgb = readonly [number, number, number];
type RgbaFrame = { width: number; height: number; rgba: Buffer };

function rgb(hex: string): Rgb {
  const bytes = Buffer.from(hex.slice(1), "hex");
  return [bytes[0], bytes[1], bytes[2]];
}

export function idleKeyColor(chromaKey: string, approved: RgbaFrame) {
  if (!/^#[0-9a-f]{6}$/i.test(chromaKey)) throw new Error("IDLE_VIDEO_CHROMA_KEY: Invalid background color.");
  const [rKey, gKey, bKey] = rgb(chromaKey);
  const magenta = chromaKey.toLowerCase() === "#ff00ff";
  let nearest = 255;
  for (let i = 0; i < approved.rgba.length; i += 4) {
    if (approved.rgba[i + 3] < 128) continue;
    const r = approved.rgba[i], g = approved.rgba[i + 1], b = approved.rgba[i + 2];
    if (magenta && isIdleMagenta(r, g, b)) {
      throw new Error("IDLE_VIDEO_CHROMA_KEY: Magenta overlaps the approved sprite colors.");
    }
    nearest = Math.min(nearest, Math.max(Math.abs(r - rKey), Math.abs(g - gKey), Math.abs(b - bKey)));
  }
  if (nearest === 0) throw new Error("IDLE_VIDEO_CHROMA_KEY: The background color overlaps the approved sprite colors.");
  const tolerance = Math.min(32, Math.floor((nearest - 1) / 2));
  return {
    key: [rKey, gKey, bKey] as Rgb,
    isBackground: magenta ? isIdleMagenta : (r: number, g: number, b: number) =>
      Math.max(Math.abs(r - rKey), Math.abs(g - gKey), Math.abs(b - bKey)) <= tolerance,
  };
}

export function cleanIdleAlpha({ rgba }: RgbaFrame, isBackground?: (r: number, g: number, b: number) => boolean) {
  let visible = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128 || isBackground?.(rgba[i], rgba[i + 1], rgba[i + 2])) rgba.fill(0, i, i + 4);
    else {
      rgba[i + 3] = 255;
      visible++;
    }
  }
  return visible;
}

export async function idleVisiblePalette(unfake: string, approved: RgbaFrame, signal?: AbortSignal) {
  const visible = Buffer.alloc(approved.rgba.length);
  let length = 0;
  for (let i = 0; i < approved.rgba.length; i += 4) {
    if (approved.rgba[i + 3] === 0) continue;
    approved.rgba.copy(visible, length, i, i + 4);
    length += 4;
  }
  if (!length) throw new Error("IDLE_VIDEO_PALETTE: The approved game preview has no visible pixels.");
  return fitPalette(unfake, visible.subarray(0, length), 64, signal);
}

// Reserve the starting colors. Only pixels well outside that palette compete for the eight action colors.
export async function idleActionPalette(unfake: string, base: readonly Rgb[], frames: readonly RgbaFrame[], signal?: AbortSignal) {
  const pixels = Buffer.alloc(frames.reduce((sum, frame) => sum + frame.rgba.length, 0));
  let length = 0;
  for (const { rgba } of frames) {
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) continue;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      if (base.some(([x, y, z]) => (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2 <= 70 ** 2)) continue;
      rgba.copy(pixels, length, i, i + 4);
      length += 4;
    }
  }
  if (!length) return base;
  return base.concat(await fitPalette(unfake, pixels.subarray(0, length), 8, signal));
}

async function fitPalette(unfake: string, pixels: Buffer, maxColors: number, signal?: AbortSignal) {
  try {
    const width = Math.min(pixels.length / 4, 32768);
    const height = Math.ceil(pixels.length / 4 / width);
    const rgba = Buffer.alloc(width * height * 4);
    pixels.copy(rgba);
    const palette = await runUnfakePalette(unfake, writeRgbaPng({ width, height, rgba }), signal, maxColors);
    return palette.map(rgb);
  } catch {
    signal?.throwIfAborted();
    throw new Error("IDLE_VIDEO_PALETTE: Unfake could not derive the approved sprite palette.");
  }
}

function distanceToTransparency({ width, height, rgba }: RgbaFrame) {
  const distance = new Uint8Array(width * height);
  for (let i = 0; i < distance.length; i++) distance[i] = rgba[i * 4 + 3] ? 255 : 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (distance[i]) distance[i] = Math.min(distance[i], 1 + Math.min(x ? distance[i - 1] : 255, y ? distance[i - width] : 255));
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (distance[i]) distance[i] = Math.min(distance[i], 1 + Math.min(
        x < width - 1 ? distance[i + 1] : 255, y < height - 1 ? distance[i + width] : 255));
    }
  }
  return distance;
}

function spillIsPlausible(key: Rgb, r: number, g: number, b: number) {
  if (key[0] === 255 && key[1] === 0 && key[2] === 255) return r - g >= 5 && b - g >= 5;
  let low = 255, high = 0;
  const channels = [r, g, b];
  for (let i = 0; i < 3; i++) {
    if (key[i] === 255) low = Math.min(low, channels[i]);
    else if (key[i] === 0) high = Math.max(high, channels[i]);
  }
  return low - high >= 5;
}

// Search inward without crossing transparent gaps. Only sample pixels that
// despill won't modify, so the result does not depend on scan order.
function localColor(image: RgbaFrame, distance: Uint8Array, i: number, radius: number, key: Rgb) {
  const { width, height, rgba } = image;
  const x = i % width, y = Math.floor(i / width);
  let closest = Infinity, sample = -1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    for (let step = 1; step <= 2 * radius; step++) {
      const nx = x + step * dx, ny = y + step * dy;
      const d = step * step * (dx * dx + dy * dy);
      if (d >= closest || nx < 0 || nx >= width || ny < 0 || ny >= height) break;
      const j = ny * width + nx;
      if (!distance[j]) break;
      const p = j * 4;
      if (spillIsPlausible(key, rgba[p], rgba[p + 1], rgba[p + 2])) continue;
      closest = d;
      sample = p;
    }
  }
  return sample;
}

// Snap only likely spill near transparency to an approved color.
export function despillIdleEdges(image: RgbaFrame, palette: readonly Rgb[], key: Rgb, radius: number) {
  const { rgba } = image;
  const distance = distanceToTransparency(image);
  const source = { ...image, rgba: Buffer.from(rgba) };
  const cache = new Map<number, number>();
  const candidates = palette.map(([r, g, b]) => {
    const dr = key[0] - r, dg = key[1] - g, db = key[2] - b;
    return { r, g, b, dr, dg, db, squared: dr * dr + dg * dg + db * db, rgb: (r << 16) + (g << 8) + b };
  }).filter(color => color.squared > 0);
  for (let i = 0; i < distance.length; i++) {
    if (!distance[i] || distance[i] > radius) continue;
    const offset = i * 4;
    const r = rgba[offset], g = rgba[offset + 1], b = rgba[offset + 2];
    if (!spillIsPlausible(key, r, g, b)) continue;
    const original = rgba.readUIntBE(offset, 3);
    const near = localColor(source, distance, i, radius, key);
    const cacheKey = original * 0x1000001 + (near < 0 ? 0 : 1 + source.rgba.readUIntBE(near, 3));
    let corrected = cache.get(cacheKey);
    if (corrected === undefined) {
      let best = Infinity, bestFit = Infinity, plain = Infinity, mix = 0;
      corrected = original;
      for (const color of candidates) {
        const dr = r - color.r, dg = g - color.g, db = b - color.b;
        plain = Math.min(plain, dr * dr + dg * dg + db * db);
        const amount = Math.max(0, Math.min(0.85, (color.dr * dr + color.dg * dg + color.db * db) / color.squared));
        const local = near < 0 ? 0 : (source.rgba[near] - color.r) ** 2 +
          (source.rgba[near + 1] - color.g) ** 2 + (source.rgba[near + 2] - color.b) ** 2;
        // Keep spill detection independent of the local color preference.
        const fit = (dr - color.dr * amount) ** 2 + (dg - color.dg * amount) ** 2 +
          (db - color.db * amount) ** 2 + 270 * amount * amount;
        if (fit < bestFit) {
          bestFit = fit;
          mix = amount;
        }
        // A nearby clean foreground sample is more reliable than the mixed edge.
        const score = fit + 9 * local;
        if (score < best) {
          best = score;
          corrected = color.rgb;
        }
      }
      if (mix < 0.027 || plain - bestFit < 65) corrected = original;
      cache.set(cacheKey, corrected);
    }
    rgba.writeUIntBE(corrected, offset, 3);
  }
}
