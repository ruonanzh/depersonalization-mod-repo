import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { MAX_DOWNLOAD_BYTES } from "./download-body.ts";
import { matchesCanvas } from "./animation-ratio.ts";

const run = promisify(execFile);
const sourceDurationSeconds = 4;
const maxProbeBytes = 512 * 1024;
const localMov = ["-v", "error", "-protocol_whitelist", "file,pipe", "-f", "mov", "-threads", "1"];

export type IdleVideoDecoder = Readonly<{ ffmpeg: string; ffprobe: string }>;
type VideoStream = {
  codec_type?: string; codec_name?: string; width?: number; height?: number;
  avg_frame_rate?: string; duration?: string; sample_aspect_ratio?: string;
};

// Adapted from AOTA's bundled battle-video decoder. Check the native pair before running it.
async function bundledDecoder(names: IdleVideoDecoder, signal?: AbortSignal): Promise<IdleVideoDecoder | undefined> {
  const platform = process.platform === "darwin" && process.arch === "arm64" ? "macos-arm64"
    : process.platform === "win32" && process.arch === "x64" ? "windows-x64" : undefined;
  if (!platform) return;
  const directory = fileURLToPath(new URL(`../../vendor/ffmpeg/${platform}/`, import.meta.url));
  try {
    const data = await readFile(join(directory, "checksums.json"), { encoding: "utf8", signal });
    const hashes = JSON.parse(data) as Record<string, unknown> | null;
    const verified = await Promise.all(Object.values(names).map(async name => {
      const expected = hashes?.[name];
      if (typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) return false;
      const bytes = await readFile(join(directory, name), { signal });
      return createHash("sha256").update(bytes).digest("hex") === expected;
    }));
    if (verified.every(Boolean)) return { ffmpeg: join(directory, names.ffmpeg), ffprobe: join(directory, names.ffprobe) };
  } catch {
    signal?.throwIfAborted();
  }
}

async function available(binary: string, program: keyof IdleVideoDecoder, signal?: AbortSignal) {
  try {
    const { stdout } = await run(binary, ["-version"], { signal, windowsHide: true, timeout: 5000, maxBuffer: 64 * 1024 });
    return stdout.startsWith(`${program} version `);
  } catch {
    signal?.throwIfAborted();
    return false;
  }
}

export async function findIdleVideoDecoder(signal?: AbortSignal): Promise<IdleVideoDecoder> {
  signal?.throwIfAborted();
  const names = process.platform === "win32" ? { ffmpeg: "ffmpeg.exe", ffprobe: "ffprobe.exe" }
    : { ffmpeg: "ffmpeg", ffprobe: "ffprobe" };
  const bundled = await bundledDecoder(names, signal);
  const candidates = bundled ? [bundled, names] : [names];
  if (process.platform === "darwin") {
    for (const bin of ["/opt/homebrew/bin", "/usr/local/bin"]) {
      candidates.push({ ffmpeg: join(bin, names.ffmpeg), ffprobe: join(bin, names.ffprobe) });
    }
  }
  for (const candidate of candidates) {
    const checks = await Promise.all([available(candidate.ffmpeg, "ffmpeg", signal), available(candidate.ffprobe, "ffprobe", signal)]);
    if (checks.every(Boolean)) return candidate;
  }
  throw new Error("IDLE_VIDEO_DECODER_REQUIRED: Update the workspace or install native FFmpeg and ffprobe.");
}

async function probe<T>(decoder: IdleVideoDecoder, path: string, args: string[], signal?: AbortSignal) {
  try {
    const { stdout } = await run(decoder.ffprobe, [...localMov, ...args, "-of", "json", "-i", path],
      { signal, windowsHide: true, timeout: 60_000, maxBuffer: maxProbeBytes });
    return JSON.parse(stdout) as T;
  } catch {
    signal?.throwIfAborted();
    throw new Error("IDLE_VIDEO_PROBE_FAILED: The downloaded MP4 could not be read.");
  }
}

export async function inspectIdleVideo(decoder: IdleVideoDecoder, path: string, canvas?: { width: number; height: number },
  signal?: AbortSignal,
) {
  const video = await stat(path);
  if (!video.isFile() || !video.size || video.size > MAX_DOWNLOAD_BYTES) {
    throw new Error(`IDLE_VIDEO_SIZE: Expected a non-empty MP4 up to ${MAX_DOWNLOAD_BYTES / (1024 * 1024)} MiB.`);
  }
  const { streams } = await probe<{ streams?: VideoStream[] }>(decoder, path, [
    "-show_entries", "stream=codec_type,codec_name,width,height,avg_frame_rate,duration,sample_aspect_ratio",
  ], signal);
  const track = streams?.[0];
  if (streams?.length !== 1 || track?.codec_type !== "video" || track.codec_name !== "h264") {
    throw new Error("IDLE_VIDEO_TRACKS: Expected one H.264 video track without audio.");
  }
  const { width = 0, height = 0, sample_aspect_ratio } = track;
  if (width < 1 || height < 1 || width * height > 8_294_400 ||
      (canvas && !matchesCanvas(width, height, canvas.width, canvas.height)) ||
      (sample_aspect_ratio && !["1:1", "N/A", "0:1"].includes(sample_aspect_ratio))) {
    throw new Error("IDLE_VIDEO_GEOMETRY: The MP4 aspect ratio or pixel geometry differs from the approved frame.");
  }
  const [rate, divisor] = (track.avg_frame_rate ?? "").split("/").map(Number);
  const fps = rate / divisor;
  const duration = Number(track.duration);
  // Ark may include an extra decoded frame for the closing still.
  if (!Number.isFinite(fps) || fps < 1 || fps > 120 || !Number.isFinite(duration) ||
      Math.abs(duration - sourceDurationSeconds) > Math.max(0.1, 1 / fps)) {
    throw new Error("IDLE_VIDEO_TIMING: Expected a four-second source video.");
  }
  const { frames } = await probe<{ frames?: { best_effort_timestamp?: number }[] }>(decoder, path, [
    "-show_frames", "-show_entries", "frame=best_effort_timestamp",
  ], signal);
  const timestamps = frames?.map(frame => Number(frame.best_effort_timestamp)) ?? [];
  if (timestamps.length < 3 || timestamps.length > 500 || timestamps.some((timestamp, i) =>
    !Number.isSafeInteger(timestamp) || (i > 0 && timestamp <= timestamps[i - 1]))) {
    throw new Error("IDLE_VIDEO_FRAME_TIMESTAMPS: Expected increasing presentation timestamps in the MP4.");
  }
  return { width, height, fps, duration, frameCount: timestamps.length, timestamps };
}

export function sampleIdleFrameIndices(timestamps: readonly number[], durationsMs: readonly number[], includeTail = false): number[] {
  const first = timestamps[0];
  const tail = timestamps.length - 1;
  // A one-shot reaches the final pose before its last hold starts.
  if (includeTail && durationsMs.length > 1)
    return sampleIdleFrameIndices(timestamps, durationsMs.slice(0, -1)).concat(tail);
  const span = timestamps[tail] - first;
  const total = durationsMs.reduce((sum, delay) => sum + delay, 0);
  let elapsed = 0;
  let index = 0;
  return durationsMs.map(delay => {
    const target = first + elapsed * span / total;
    // Keep the closing still available for loop diagnostics. Ties round forward as in P1.
    while (index + 1 < tail && target - timestamps[index] >= timestamps[index + 1] - target) index++;
    elapsed += delay;
    return index;
  });
}

export async function decodeIdleFrameGroup(decoder: IdleVideoDecoder, path: string, indices: readonly number[],
  width: number, height: number, signal?: AbortSignal,
  source?: { width: number; height: number; key: readonly [number, number, number] },
) {
  const scale = source ? Math.min(width / source.width, height / source.height) : 1;
  const w = source ? Math.max(1, Math.round(source.width * scale)) : width;
  const h = source ? Math.max(1, Math.round(source.height * scale)) : height;
  const frameBytes = w * h * 4;
  const expectedBytes = indices.length * frameBytes;
  const select = indices.map(index => `eq(n,${index})`).join("+");
  const filters = `select='${select}',scale=${w}:${h}:flags=neighbor`;
  let pixels: Buffer;
  try {
    const { stdout } = await run(decoder.ffmpeg, [...localMov, "-nostdin", "-noautorotate", "-i", path,
      "-map", "0:v:0", "-an", "-vf", filters,
      "-fps_mode", "passthrough", "-threads", "1", "-pix_fmt", "rgba", "-f", "rawvideo", "pipe:1",
    ], { signal, encoding: "buffer", windowsHide: true, timeout: 120_000, maxBuffer: expectedBytes + 1024 });
    pixels = stdout;
  } catch {
    signal?.throwIfAborted();
    throw new Error("IDLE_VIDEO_DECODE_FAILED: FFmpeg could not decode the source frames.");
  }
  if (pixels.length !== expectedBytes) throw new Error("IDLE_VIDEO_DECODE_FRAMES: The MP4 did not contain all requested frames.");
  return indices.map((_, i) => {
    const frame = pixels.subarray(i * frameBytes, (i + 1) * frameBytes);
    if (!source || (w === width && h === height)) return { width, height, rgba: frame };
    // The bundled FFmpeg lacks the pad filter. Preserve the baseline and the exact key.
    const rgba = Buffer.alloc(width * height * 4, Buffer.from([...source.key, 255]));
    const left = Math.floor((width - w) / 2);
    for (let y = 0; y < h; y++) {
      frame.copy(rgba, ((height - h + y) * width + left) * 4, y * w * 4, (y + 1) * w * 4);
    }
    return { width, height, rgba };
  });
}
