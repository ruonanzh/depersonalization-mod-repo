import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { removeExtraBackdrop, renderExtraAnimationFrames } from "../.pi/lib/extra-animation-frames.ts";
import { findIdleVideoDecoder } from "../.pi/lib/idle-animation-decode.ts";
import { readRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { findUnfake } from "../.pi/lib/static-asset-unfake.ts";

test("ExtraAnim samples the actual screen, keeps blank endpoints and preserves translucent light", () => {
  for (const [key, background, center] of [
    ["#FF00FF", [141, 0, 104], [0, 255, 255]],
    ["#00FF00", [88, 210, 80], [112, 45, 225]],
  ]) {
    const rgba = Buffer.alloc(9 * 9 * 4, Buffer.from([...background, 255]));
    const blank = Buffer.from(rgba);
    removeExtraBackdrop({ width: 9, height: 9, rgba: blank }, key);
    assert.ok(blank.every(x => !x));
    const p = 40 * 4;
    rgba.set(center, p);
    rgba.set(center.map((c, i) => Math.round(c * 0.3 + background[i] * 0.7)), p + 4);
    if (key === "#00FF00") rgba.set([66, 158, 60], p + 8);
    removeExtraBackdrop({ width: 9, height: 9, rgba }, key);
    assert.deepEqual([...rgba.subarray(p, p + 4)], [...center, 255]);
    assert.ok(rgba[p + 7] > 0 && rgba[p + 7] < 255);
    assert.equal(rgba[p + 11], 0, "a dimmer patch of the same green screen stays transparent");
    assert.equal(rgba[3], 0);
  }
});

const supported = (process.platform === "win32" && process.arch === "x64") ||
  (process.platform === "darwin" && process.arch === "arm64");

test("one video yields a keyed one-shot or a full opaque background with the requested size and timing", { skip: !supported }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "dp-extra-animation-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = {
    decoder: await findIdleVideoDecoder(), unfake: await findUnfake(),
    videoPath: fileURLToPath(new URL("./fixtures/idle-animation.mp4", import.meta.url)),
    gameWidth: 65, gameHeight: 65, frameDurationsMs: [100, 200, 300],
  };
  for (const loop of [true, false]) {
    const outputDir = join(dir, loop ? "background" : "effect");
    const result = await renderExtraAnimationFrames({ ...options, loop, outputDir, chromaKey: loop ? undefined : "#FF00FF" });
    assert.deepEqual(result.sampledFrames, loop ? [0, 8, 24] : [0, 16, 47]);
    assert.equal(result.tailFrame, 47);
    assert.equal(result.framePaths.length, 3);
    for (const path of result.framePaths) {
      const { width, height, rgba } = readRgbaPng(await readFile(path));
      assert.deepEqual([width, height], [65, 65]);
      assert.equal(rgba[3], loop ? 255 : 0);
      assert.ok(rgba.some((x, i) => i % 4 === 3 && x === 255));
    }
    const apng = await readFile(result.apngPath);
    const preview = await readFile(join(outputDir, "preview.png"));
    assert.equal(preview.readUInt32BE(preview.indexOf("acTL") + 8), 0);
    assert.equal(apng.readUInt32BE(apng.indexOf("acTL") + 8), loop ? 0 : 1);
    assert.equal(apng.readUInt16BE(apng.indexOf("fcTL") + 24), 100);
  }
});
