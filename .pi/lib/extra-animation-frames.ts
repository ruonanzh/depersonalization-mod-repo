import { decodeIdleFrameGroup, inspectIdleVideo, sampleIdleFrameIndices, type IdleVideoDecoder } from "./idle-animation-decode.ts";
import { decodeBatchBytes, validateIdleAnimationFramePlan, writeAnimationFrames } from "./idle-animation-frames.ts";
import { nearest } from "./mod-asset-fit.ts";
import { imageLimit, readRgbaPng, resizeRgba, writeRgbaPng, writeRgbaApng } from "./mod-asset-image.ts";
import { link, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runUnfake, runUnfakePalette } from "./static-asset-unfake.ts";

type Frame = NonNullable<ReturnType<typeof readRgbaPng>>;
type Key = "#FF00FF" | "#00FF00";
type ExtraFrameOptions = {
  decoder: IdleVideoDecoder;
  unfake: string;
  videoPath: string;
  outputDir: string;
  frameDurationsMs: readonly number[];
  loop: boolean;
  gameWidth: number;
  gameHeight: number;
  chromaKey?: Key;
  signal?: AbortSignal;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const byte = (value: number) => Math.round(255 * clamp(value / 255));

// The video generator approximates the requested key. Sample the actual screen on all four sides.
export function removeExtraBackdrop({ width, height, rgba }: Frame, key: Key) {
  const channels: number[][] = [[], [], []];
  const sample = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    channels.forEach((values, c) => values.push(rgba[i + c]));
  };
  for (let x = 0; x < width; x += 4) { sample(x, 0); sample(x, height - 1); }
  for (let y = 0; y < height; y += 4) { sample(0, y); sample(width - 1, y); }
  const [r0, g0, b0] = channels.map(values => values.sort((a, b) => a - b)[values.length >> 1]);
  const green = key === "#00FF00";
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const delta = Math.max(Math.abs(r - r0), Math.abs(g - g0), Math.abs(b - b0));
    // Keep dark silhouettes and translucent glows. Do not treat a darker patch of green as a shadow.
    const opacity = green
      ? 1 - (g - Math.max(r, b)) / Math.max(1, g0 - Math.max(r0, b0)) * (g0 / Math.max(1, g))
      : Math.max(1 - r / Math.max(1, r0), 1 - b / Math.max(1, b0), (g - g0) / Math.max(1, 255 - g0));
    const alpha = clamp(opacity / 0.92) * clamp((delta - 7) / 15);
    if (alpha < 0.035) {
      rgba.fill(0, i, i + 4);
      continue;
    }
    rgba[i] = byte((r - (1 - alpha) * r0) / alpha);
    rgba[i + 1] = byte((g - (1 - alpha) * g0) / alpha);
    rgba[i + 2] = byte((b - (1 - alpha) * b0) / alpha);
    if (green) rgba[i + 1] = Math.min(rgba[i + 1], Math.max(rgba[i], rgba[i + 2]));
    rgba[i + 3] = byte(alpha * clamp((alpha - 0.04) / 0.18) * 255);
  }
}

function fitFrame(image: Frame, width: number, height: number, key?: Key) {
  if (!key) {
    // Center crop a full background when the requested size is between two video presets.
    const scale = Math.max(width / image.width, height / image.height);
    const w = Math.max(1, Math.round(width / scale)), h = Math.max(1, Math.round(height / scale));
    if (w === image.width && h === image.height) return resizeRgba(image, width, height);
    const left = Math.floor((image.width - w) / 2), top = Math.floor((image.height - h) / 2);
    const rgba = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      const start = ((y + top) * image.width + left) * 4;
      image.rgba.copy(rgba, y * w * 4, start, start + w * 4);
    }
    return resizeRgba({ width: w, height: h, rgba }, width, height);
  }
  removeExtraBackdrop(image, key);
  // One grid for every frame. Keep the margins, including wholly transparent frames.
  const scale = Math.min(width / image.width, height / image.height);
  const w = Math.max(1, Math.round(image.width * scale)), h = Math.max(1, Math.round(image.height * scale));
  const fitted = resizeRgba(image, w, h);
  return w === width && h === height ? fitted : { width, height, rgba: nearest(fitted, width, height, w, h) };
}

async function sharedPalette(frames: Frame[], options: ExtraFrameOptions) {
  const pixels = frames.length * frames[0].width * frames[0].height;
  const step = Math.ceil(pixels / (512 * 512));
  const rgba = Buffer.alloc((Math.ceil(pixels / step) + frames.length + 512) * 4);
  let offset = 0;
  for (const [n, frame] of frames.entries()) {
    for (let i = 4 * (n % step); i < frame.rgba.length; i += step * 4) {
      if (!frame.rgba[i + 3]) continue;
      rgba.writeUIntBE(frame.rgba.readUIntBE(i, 3), offset, 3);
      rgba[offset + 3] = 255;
      offset += 4;
    }
  }
  if (!offset) return [];
  const height = Math.ceil(offset / (512 * 4));
  const png = writeRgbaPng({ width: 512, height, rgba: rgba.subarray(0, height * 512 * 4) });
  const colors = await runUnfakePalette(options.unfake, png, options.signal, options.chromaKey ? 64 : 128);
  return colors.map(hex => [...Buffer.from(hex.slice(1), "hex")] as [number, number, number]);
}

export async function renderExtraAnimationFrames(options: ExtraFrameOptions) {
  const { decoder, videoPath, frameDurationsMs, loop, chromaKey, outputDir, signal } = options;
  const { width, height, delays } = validateIdleAnimationFramePlan({ ...options, scale: 1 });
  const { timestamps, ...source } = await inspectIdleVideo(decoder, videoPath, undefined, signal);
  const sampledFrames = sampleIdleFrameIndices(timestamps, frameDurationsMs, !loop);
  const selected = [...new Set(sampledFrames)];
  const batch = Math.floor(decodeBatchBytes / (source.width * source.height * 4));
  const reduced = new Map<number, Frame>();
  for (let i = 0; i < selected.length; i += batch) {
    signal?.throwIfAborted();
    const indices = selected.slice(i, i + batch);
    const group = await decodeIdleFrameGroup(decoder, videoPath, indices, source.width, source.height, signal);
    group.forEach((image, n) => reduced.set(indices[n], fitFrame(image, width, height, chromaKey)));
  }
  const palette = await sharedPalette([...reduced.values()], options);
  for (const frame of reduced.values()) {
    signal?.throwIfAborted();
    if (!palette.length) break;
    // Quantize RGB separately so Unfake cannot discard low-alpha pixels.
    const rgba = Buffer.from(frame.rgba);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = rgba[i] >= 7 ? 255 : 0;
    const bytes = await runUnfake(options.unfake, writeRgbaPng({ ...frame, rgba }), {
      factor: 1, outputPalette: palette, maxOutputBytes: imageLimit,
    }, signal);
    const mapped = readRgbaPng(bytes);
    if (mapped?.width !== width || mapped.height !== height) {
      throw new Error("IDLE_VIDEO_FRAME_REDUCTION: Unfake did not return the expected game canvas.");
    }
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i]) mapped.rgba[i] = frame.rgba[i];
      else mapped.rgba.fill(0, i - 3, i + 1);
    }
    frame.rgba = mapped.rgba;
  }
  const frames = sampledFrames.map(index => reduced.get(index)!);
  const output = await writeAnimationFrames(outputDir, frames, delays, loop, signal);
  // Mod Page reads PNGs by extension. Replay one-shots here even when their final frame is empty.
  const preview = join(outputDir, "preview.png");
  if (loop) await link(output.apngPath, preview);
  else await writeFile(preview, writeRgbaApng(frames, delays, true), { signal });
  return { width, height, ...output, sampledFrames, tailFrame: source.frameCount - 1, source, qa: { colors: palette.length } };
}
