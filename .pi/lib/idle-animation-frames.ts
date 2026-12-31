import type { VideoAnimationType } from "./idle-animation-job.ts";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanIdleAlpha, despillIdleEdges, idleActionPalette, idleKeyColor, idleVisiblePalette } from "./idle-animation-color.ts";
import { decodeIdleFrameGroup, inspectIdleVideo, sampleIdleFrameIndices, type IdleVideoDecoder } from "./idle-animation-decode.ts";
import { imageLimit, readRgbaPng, writeRgbaApng, writeRgbaPng } from "./mod-asset-image.ts";
import { runUnfake } from "./static-asset-unfake.ts";
import { sampleMovementCycle, selectMovementCycle } from "./movement-cycle.ts";

export { findIdleVideoDecoder } from "./idle-animation-decode.ts";

type Frame = NonNullable<ReturnType<typeof readRgbaPng>>;
type IdleAnimationFrameOptions = {
  type?: VideoAnimationType;
  palette?: [number, number, number][];
  decoder: IdleVideoDecoder;
  unfake: string;
  videoPath: string;
  outputDir: string;
  frameDurationsMs: readonly number[];
  loop: boolean;
  gameWidth: number;
  gameHeight: number;
  scale: number;
  chromaKey: string;
  gamePreview: Buffer;
  signal?: AbortSignal;
};

const maxGameAnimationBytes = 256 * 1024 * 1024;
export const decodeBatchBytes = 48 * 1024 * 1024;
export const animationPreviewFile = "preview.png";

function pixelDifference(a: Frame, b: Frame) {
  let comparedPixels = 0, changedAlphaPixels = 0, changedPixels = 0, visibleChangedPixels = 0, sum = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    if (!a.rgba[i + 3] && !b.rgba[i + 3]) continue;
    comparedPixels++;
    const alpha = Math.abs(a.rgba[i + 3] - b.rgba[i + 3]);
    if (alpha) changedAlphaPixels++;
    const delta = Math.max(alpha, Math.abs(a.rgba[i] - b.rgba[i]), Math.abs(a.rgba[i + 1] - b.rgba[i + 1]),
      Math.abs(a.rgba[i + 2] - b.rgba[i + 2]));
    if (delta) changedPixels++;
    if (delta > 25) visibleChangedPixels++;
    sum += delta;
  }
  return { comparedPixels, changedAlphaPixels, changedPixels, visibleChangedPixels,
    silhouetteChangePercent: Number((100 * changedAlphaPixels / comparedPixels).toFixed(2)),
    meanChannelDelta: Number((sum / comparedPixels).toFixed(2)) };
}

function apngDurationsMs(durations: readonly number[]) {
  if (durations.length < 1 || durations.length > 256 || durations.some(delay => !Number.isFinite(delay) || delay <= 0)) {
    throw new Error("IDLE_VIDEO_OUTPUT_TIMING: Choose 1 to 256 frames with positive durations.");
  }
  let elapsed = 0;
  return durations.map(delay => {
    const start = Math.round(elapsed);
    const ms = Math.round(elapsed += delay) - start;
    if (ms < 1 || ms > 65535) throw new Error("IDLE_VIDEO_OUTPUT_TIMING: APNG delays must be from 1 to 65535 ms.");
    return ms;
  });
}

export function validateIdleAnimationFramePlan({ frameDurationsMs, gameWidth, gameHeight, scale }: Pick<
  IdleAnimationFrameOptions, "frameDurationsMs" | "gameWidth" | "gameHeight" | "scale"
>) {
  const delays = apngDurationsMs(frameDurationsMs);
  const width = gameWidth * scale, height = gameHeight * scale;
  if (![gameWidth, gameHeight, scale].every(value => Number.isSafeInteger(value) && value >= 1) ||
      width * height * 4 > decodeBatchBytes || gameWidth * gameHeight * 4 * delays.length > maxGameAnimationBytes) {
    throw new Error("IDLE_VIDEO_OUTPUT_SIZE: The canvas or frame count exceeds the animation processing limit.");
  }
  return { width, height, delays };
}

export async function renderIdleAnimationFrames(options: IdleAnimationFrameOptions) {
  const { decoder, unfake, videoPath, outputDir, frameDurationsMs,
    gameWidth, gameHeight, scale, chromaKey, gamePreview, signal } = options;
  signal?.throwIfAborted();
  const { width, height, delays } = validateIdleAnimationFramePlan(options);
  const approved = readRgbaPng(gamePreview);
  if (approved?.width !== gameWidth || approved.height !== gameHeight) {
    throw new Error("IDLE_VIDEO_APPROVED_FRAME: The approved transparent preview must match the game canvas.");
  }
  const { key, isBackground } = idleKeyColor(chromaKey, approved);
  const { timestamps, ...source } = await inspectIdleVideo(decoder, videoPath, { width, height }, signal);
  // Only resumed jobs created before starting palettes shipped lack a snapshot.
  const basePalette = options.palette ?? await idleVisiblePalette(unfake, approved, signal);
  const factor = Math.min(1, 160 / Math.max(gameWidth, gameHeight));
  const previewWidth = Math.max(1, Math.round(gameWidth * factor));
  const previewHeight = Math.max(1, Math.round(gameHeight * factor));
  let tailFrame = source.frameCount - 1;
  let sampledFrames: number[];
  if (options.type === "move" || options.type === "walk" || options.type === "run") {
    const candidates = [...new Set(sampleIdleFrameIndices(timestamps, Array(Math.min(96, tailFrame)).fill(1)))];
    if (candidates.length < 8) {
      sampledFrames = sampleMovementCycle(timestamps, frameDurationsMs, 1, tailFrame);
    } else {
      const previews = await decodeIdleFrameGroup(decoder, videoPath, candidates, previewWidth, previewHeight, signal);
      const [start, end] = selectMovementCycle(previews.map(image => {
        cleanIdleAlpha(image, isBackground);
        return image.rgba;
      }));
      tailFrame = candidates[end];
      sampledFrames = sampleMovementCycle(timestamps, frameDurationsMs, candidates[start], tailFrame);
    }
  } else {
    sampledFrames = sampleIdleFrameIndices(timestamps, frameDurationsMs, options.type === "once");
  }
  // Fit once across the selected poses. A diagnostic loop tail must not add colors.
  const selected = [...new Set(sampledFrames)];
  const samples = await decodeIdleFrameGroup(decoder, videoPath, selected, previewWidth, previewHeight, signal, { ...source, key });
  for (const image of samples) {
    cleanIdleAlpha(image, isBackground);
    despillIdleEdges(image, basePalette, key, 1);
  }
  const palette = await idleActionPalette(unfake, basePalette, samples, signal);
  const used = selected.includes(tailFrame) ? selected : [...selected, tailFrame];
  const reduced = new Map<number, Frame>();
  const batchSize = Math.min(5, Math.floor(decodeBatchBytes / (width * height * 4)));
  const radius = Math.ceil(3 * width / source.width);
  for (let offset = 0; offset < used.length; offset += batchSize) {
    signal?.throwIfAborted();
    const indices = used.slice(offset, offset + batchSize);
    const images = await decodeIdleFrameGroup(decoder, videoPath, indices, width, height, signal, { ...source, key });
    for (const [i, image] of images.entries()) {
      cleanIdleAlpha(image, isBackground);
      despillIdleEdges(image, palette, key, radius);
      let frame: Frame | undefined;
      try {
        const bytes = await runUnfake(unfake, writeRgbaPng(image), {
          factor: scale, palette, maxOutputBytes: imageLimit,
        }, signal);
        frame = readRgbaPng(bytes);
      } catch {
        signal?.throwIfAborted();
      }
      if (frame?.width !== gameWidth || frame.height !== gameHeight) {
        throw new Error("IDLE_VIDEO_FRAME_REDUCTION: Unfake did not return the expected game canvas.");
      }
      const visible = cleanIdleAlpha(frame);
      if (visible === 0 || visible === gameWidth * gameHeight) {
        throw new Error(`IDLE_VIDEO_FRAME_ALPHA: Source frame ${indices[i]} has no visible sprite or no transparent background.`);
      }
      reduced.set(indices[i], frame);
    }
  }
  const frames = sampledFrames.map(index => reduced.get(index)!);
  const first = frames[0], last = frames[frames.length - 1];
  const qa = {
    uniqueFrames: new Set(frames.map(frame => createHash("sha256").update(frame.rgba).digest("hex"))).size,
    tailVsStart: pixelDifference(first, reduced.get(tailFrame)!),
    seam: pixelDifference(last, first),
  };
  const output = await writeAnimationFrames(outputDir, frames, delays, signal);
  return { width: gameWidth, height: gameHeight, ...output, sampledFrames, tailFrame, source, qa };
}

export async function writeAnimationFrames(outputDir: string, frames: Frame[], delays: number[], signal?: AbortSignal) {
  const dir = resolve(outputDir);
  await mkdir(dir, { recursive: true });
  const apngPath = resolve(dir, animationPreviewFile);
  const framePaths = [];
  const digits = Math.max(2, String(delays.length).length);
  for (const [index, frame] of frames.entries()) {
    signal?.throwIfAborted();
    const number = String(index + 1).padStart(digits, "0");
    const path = resolve(dir, `frame-${number}.png`);
    await writeFile(path, writeRgbaPng(frame), { signal });
    framePaths.push(path);
  }
  signal?.throwIfAborted();
  // Replay previews even for one-shots. The manifest controls playback in the game.
  await writeFile(apngPath, writeRgbaApng(frames, delays, true), { signal });
  return { frames, apngPath, framePaths };
}
