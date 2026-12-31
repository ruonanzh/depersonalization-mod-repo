import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { cleanIdleAlpha, despillIdleEdges, idleActionPalette, idleKeyColor, idleVisiblePalette } from "../.pi/lib/idle-animation-color.ts";
import { inspectIdleVideo, sampleIdleFrameIndices } from "../.pi/lib/idle-animation-decode.ts";
import { findIdleVideoDecoder, renderIdleAnimationFrames, validateIdleAnimationFramePlan } from "../.pi/lib/idle-animation-frames.ts";
import { readRgbaPng, writeRgbaApng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { findUnfake } from "../.pi/lib/static-asset-unfake.ts";

const run = promisify(execFile);
const vendor = new URL("../vendor/ffmpeg/", import.meta.url);
const fixture = name => fileURLToPath(new URL(`./fixtures/${name}.mp4`, import.meta.url));
const supported = (process.platform === "win32" && process.arch === "x64") ||
  (process.platform === "darwin" && process.arch === "arm64");

function apngControls(bytes) {
  const delays = [];
  let plays;
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const chunk = bytes.toString("ascii", offset + 4, offset + 8);
    if (chunk === "acTL") plays = bytes.readUInt32BE(offset + 12);
    if (chunk === "fcTL") delays.push(1000 * bytes.readUInt16BE(offset + 28) / bytes.readUInt16BE(offset + 30));
    offset += size + 12;
  }
  return { plays, delays };
}

test("Win x64 and macOS arm64 vendored decode pairs match their recorded hashes", async () => {
  for (const platform of ["windows-x64", "macos-arm64"]) {
    const checksums = JSON.parse(await readFile(new URL(`${platform}/checksums.json`, vendor), "utf8"));
    assert.equal(Object.keys(checksums).length, 2);
    for (const [name, expected] of Object.entries(checksums)) {
      const bytes = await readFile(new URL(`${platform}/${name}`, vendor));
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected);
    }
  }
});

test("source sampling uses timestamp phases and keeps the last decoded frame out of the sequence", () => {
  assert.deepEqual(sampleIdleFrameIndices([0, 1, 4, 5, 6, 11, 12], [0.75, 0.25, 1, 1]), [0, 2, 2, 4]);
  assert.deepEqual(sampleIdleFrameIndices([0, 1, 2, 3, 4], [1, 999, 1, 1]), [0, 0, 3, 3]);
  assert.deepEqual(sampleIdleFrameIndices(Array.from({ length: 97 }, (_, i) => i * 512), Array(16).fill(250)),
    Array.from({ length: 16 }, (_, i) => i * 6));
});

test("one-shot sampling includes both poses and holds the end without shortening the motion", () => {
  const timestamps = [0, 1, 4, 5, 6, 11, 12];
  assert.deepEqual(sampleIdleFrameIndices(timestamps, [100, 200, 1000], true), [0, 2, 6]);
  assert.deepEqual(sampleIdleFrameIndices(timestamps, [100, 100], true), [0, 6]);
});

test("animation palette fits 64 foreground colors and ignores transparent padding", { skip: !supported }, async () => {
  const unfake = await findUnfake();
  const rgba = Buffer.alloc(256 * 4);
  for (let i = 0; i < 256; i++) rgba.set([i, 255 - i, i ^ 91, 255], i * 4);
  const palette = await idleVisiblePalette(unfake, { width: 16, height: 16, rgba });
  assert.equal(new Set(palette.map(c => c.join(","))).size, 64);
  const padded = Buffer.concat([rgba, Buffer.alloc(rgba.length, Buffer.from([255, 0, 255, 0]))]);
  assert.deepEqual(await idleVisiblePalette(unfake, { width: 16, height: 32, rgba: padded }), palette);
});

test("one action shares up to eight new colors without changing the starting palette", { skip: !supported }, async () => {
  const unfake = await findUnfake();
  const base = Array.from({ length: 64 }, (_, i) => [i, i, i]);
  const sample = (...pixels) => ({ width: pixels.length, height: 1, rgba: Buffer.from(pixels.flat()) });
  const unchanged = sample([255, 0, 255, 0], [63, 63, 63, 255], [133, 63, 63, 255]);
  const gold = sample([211, 175, 77, 255]);
  const colors = await idleActionPalette(unfake, base, [unchanged, gold]);
  assert.deepEqual(colors, [...base, [211, 175, 77]]);
  const many = Array.from({ length: 3 }, (_, i) => sample(...Array.from({ length: 6 }, (_, j) =>
    [255, j * 40, i * 80, 255])));
  const shared = await idleActionPalette(unfake, base, many);
  assert.equal(shared.length, 72);
  assert.deepEqual(shared.slice(0, 64), base);
  assert.equal(base.length, 64);
  assert.deepEqual(await idleActionPalette(unfake, base, [unchanged]), base);
});

test("identical magenta fringe pixels follow the adjacent fabric on each side of a gap", () => {
  const brown = [62, 37, 29], green = [75, 90, 57];
  for (const pair of [[brown, green], [green, brown]]) {
    const image = { width: 13, height: 7, rgba: Buffer.alloc(13 * 7 * 4) };
    const at = x => (3 * 13 + x) * 4;
    for (let y = 1; y <= 5; y++) for (let x = 1; x <= 11; x++) {
      if (x !== 6) image.rgba.set([...pair[Number(x > 6)], 255], (y * 13 + x) * 4);
    }
    for (const x of [5, 7]) image.rgba.writeUInt32BE(0x773c6cff, at(x));
    despillIdleEdges(image, [brown, green], [255, 0, 255], 1);
    assert.equal(image.rgba.readUInt32BE(at(6)), 0);
    for (const [j, x] of [5, 7].entries())
      assert.deepEqual([...image.rgba.subarray(at(x), at(x) + 4)], [...pair[j], 255]);
  }
});

test("C despill corrects magenta contamination at the edge while preserving alpha and the interior", () => {
  const rgba = Buffer.alloc(7 * 7 * 4);
  const clean = [30, 50, 70], spill = [98, 35, 126];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) rgba.set(x === 0 || y === 0 || x === 6 || y === 6 ? [255, 0, 255, 255] : [...spill, 255],
      (y * 7 + x) * 4);
  }
  const image = { width: 7, height: 7, rgba };
  const approved = { width: 1, height: 1, rgba: Buffer.from([...clean, 255]) };
  const { key, isBackground } = idleKeyColor("#FF00FF", approved);
  assert.equal(cleanIdleAlpha(image, isBackground), 25);
  despillIdleEdges(image, [clean], key, 1);
  const pixel = (x, y) => [...rgba.subarray((y * 7 + x) * 4, (y * 7 + x + 1) * 4)];
  assert.deepEqual(pixel(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(pixel(1, 3), [...clean, 255]);
  assert.deepEqual(pixel(2, 3), [...spill, 255]);
  assert.deepEqual(pixel(3, 3), [...spill, 255]);
});

test("APNG delay rounding preserves the complete duration and supports one-frame non-looping output", () => {
  const geometry = { gameWidth: 2, gameHeight: 2, scale: 2 };
  const { delays } = validateIdleAnimationFramePlan({ ...geometry, frameDurationsMs: Array(18).fill(5200 / 18) });
  assert.equal(delays.reduce((sum, delay) => sum + delay, 0), 5200);
  assert.deepEqual([...new Set(delays)].sort(), [288, 289]);
  assert.throws(() => validateIdleAnimationFramePlan({ ...geometry, frameDurationsMs: [NaN] }), /IDLE_VIDEO_OUTPUT_TIMING/);
  assert.throws(() => validateIdleAnimationFramePlan({ ...geometry, frameDurationsMs: [0.05] }), /IDLE_VIDEO_OUTPUT_TIMING/);
  const one = { width: 1, height: 1, rgba: Buffer.from([0, 0, 0, 0]) };
  assert.deepEqual(apngControls(writeRgbaApng([one], [123], false)), { plays: 1, delays: [123] });
});

test("native video renders matching timed APNG and PNG frames, and rejects audio", { skip: !supported }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "dp-animation-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const [decoder, unfake] = await Promise.all([findIdleVideoDecoder(), findUnfake()]);
  assert.match(decoder.ffmpeg, /[\\/]vendor[\\/]ffmpeg[\\/]/);
  assert.match(decoder.ffprobe, /[\\/]vendor[\\/]ffmpeg[\\/]/);
  const videoPath = fixture("idle-animation");
  const gameWidth = 80, gameHeight = 68, scale = 3;
  const rgba = Buffer.alloc(gameWidth * gameHeight * 4);
  for (let y = 32; y < 50; y++) rgba.fill(Buffer.from([17, 24, 39, 255]),
    (y * gameWidth + 32) * 4, (y * gameWidth + 44) * 4);
  const options = { decoder, unfake, videoPath, outputDir: dir,
    frameDurationsMs: [500, 750, 1250, 2500], loop: true, gameWidth, gameHeight, scale, chromaKey: "#FF00FF",
    gamePreview: writeRgbaPng({ width: gameWidth, height: gameHeight, rgba }),
  };
  const result = await renderIdleAnimationFrames(options);
  assert.deepEqual(result.sampledFrames, [0, 5, 12, 24]);
  assert.equal(result.tailFrame, 47);
  assert.equal(result.source.frameCount, 48);
  assert.equal(result.framePaths.length, 4);
  assert.equal(result.apngPath, join(dir, "preview.png"));
  assert.ok(!(await readdir(dir)).includes("idle.apng"));
  assert.deepEqual(apngControls(await readFile(result.apngPath)), { plays: 0, delays: [500, 750, 1250, 2500] });
  const { stdout } = await run(decoder.ffmpeg, ["-v", "error", "-f", "apng", "-ignore_loop", "1", "-i", result.apngPath,
    "-fps_mode", "passthrough", "-pix_fmt", "rgba", "-f", "rawvideo", "pipe:1"], { encoding: "buffer" });
  assert.deepEqual(stdout, Buffer.concat(result.frames.map(frame => frame.rgba)));
  for (const [i, path] of result.framePaths.entries()) assert.deepEqual(readRgbaPng(await readFile(path)), result.frames[i]);
  assert.equal(result.frames[0].rgba.readUInt32BE(0), 0);
  for (const { rgba } of result.frames) {
    for (let p = 0; p < rgba.length; p += 4) {
      if (rgba[p + 3]) assert.equal(rgba.readUInt32BE(p), 0x111827ff);
    }
  }
  assert(result.qa.uniqueFrames >= 1 && result.qa.uniqueFrames <= 4);
  assert(result.qa.tailVsStart.comparedPixels > 0);
  const once = await renderIdleAnimationFrames({ ...options, type: "once", loop: false, outputDir: join(dir, "once") });
  assert.deepEqual(once.sampledFrames, [0, 9, 24, 47]);
  assert.deepEqual(apngControls(await readFile(once.apngPath)), { plays: 0, delays: options.frameDurationsMs });
  const loop = await renderIdleAnimationFrames({ ...options, type: "loop", outputDir: join(dir, "loop") });
  assert.deepEqual(loop.sampledFrames, result.sampledFrames);
  assert.deepEqual(await readFile(loop.apngPath), await readFile(result.apngPath));
  // This clip has a dark blue foreground. A pale starting palette alone would erase it.
  const action = await renderIdleAnimationFrames({ ...options, type: "once", palette: [[240, 240, 240]],
    frameDurationsMs: [1, 999, 100], loop: false, outputDir: join(dir, "action") });
  assert.deepEqual(action.sampledFrames, [0, 0, 47]);
  for (const { rgba } of action.frames) {
    const i = rgba.findIndex((value, offset) => offset % 4 === 3 && value) - 3;
    assert.ok(i >= 0 && rgba[i] < 40 && rgba[i + 2] > rgba[i], "preserve the blue foreground");
  }
  await assert.rejects(inspectIdleVideo(decoder, fixture("idle-animation-audio"), { width: 240, height: 204 }), /IDLE_VIDEO_TRACKS/);
  await assert.rejects(inspectIdleVideo(decoder, videoPath, { width: 500, height: 500 }), /IDLE_VIDEO_GEOMETRY/);
});
