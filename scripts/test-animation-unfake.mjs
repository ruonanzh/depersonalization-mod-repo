import assert from "node:assert/strict";
import test from "node:test";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { findUnfake, runUnfake, runUnfakePalette } from "../.pi/lib/static-asset-unfake.ts";

const skip = !process.env.UNFAKE_BIN && !(process.platform === "win32" && process.arch === "x64") &&
  !(process.platform === "darwin" && process.arch === "arm64");

test("Unfake accepts 64 animation colors while defaulting to 16", { skip }, async () => {
  const command = await findUnfake();
  const rgba = Buffer.alloc(256 * 4);
  for (let i = 0; i < 256; i++) rgba.writeUInt32BE(i * 0x01010100 + 255, i * 4);
  const png = writeRgbaPng({ width: 256, height: 1, rgba });
  assert.equal((await runUnfakePalette(command, png)).length, 16);
  assert.equal((await runUnfakePalette(command, png, undefined, 64)).length, 64);
});

test("animation uses the nearest sample and approved colors, static reduction still uses dominant", { skip }, async () => {
  const command = await findUnfake();
  const rgba = Buffer.alloc(6 * 3 * 4);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    rgba.writeUInt32BE(x === 1 && y === 1 ? 0xf50102ff : 0x0000ffff, (y * 6 + x) * 4);
  }
  const png = writeRgbaPng({ width: 6, height: 3, rgba });
  const palette = [[255, 0, 0], [0, 0, 255]];
  const still = readRgbaPng(await runUnfake(command, png, { factor: 3 }));
  assert.equal(still.rgba.readUInt32BE(), 0x0000ffff);
  const frame = readRgbaPng(await runUnfake(command, png, { factor: 3, palette }));
  assert.deepEqual([frame.width, frame.height], [2, 1]);
  assert.equal(frame.rgba.readUInt32BE(), 0xff0000ff);
  assert.equal(frame.rgba[7], 0);
});
