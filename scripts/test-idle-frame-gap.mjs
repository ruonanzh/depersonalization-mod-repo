import assert from "node:assert/strict";
import test from "node:test";
import { bottomGap, prepareIdleFrames } from "../.pi/lib/idle-frame.ts";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";

function sprite(height, first, last) {
  const rgba = Buffer.alloc(height * 4);
  for (let y = first; y <= last; y++) rgba.writeUInt32BE(0x123456ff, y * 4);
  return writeRgbaPng({ width: 1, height, rgba });
}

function rows(bytes) {
  const { height, rgba } = readRgbaPng(bytes);
  return Array.from({ length: height }, (_, y) => y).filter(y => rgba.readUInt32BE(y * 4) === 0x123456ff);
}

test("align each canvas independently to the reference bottom margin", () => {
  const game = sprite(6, 1, 2);
  const raw = sprite(12, 7, 10);
  const result = prepareIdleFrames(raw, game, 2, false, false, 2);
  assert.deepEqual(rows(result.game), [2, 3]);
  assert.deepEqual(rows(result.hires), [4, 5, 6, 7]);
  assert.equal(result.rawOffsetY, -3);
  const retained = prepareIdleFrames(raw, game, 2, false, true, 2);
  assert.equal(retained.game, game);
  assert.deepEqual(rows(retained.hires), [7, 8, 9, 10]);
  assert.equal(bottomGap(readRgbaPng(prepareIdleFrames(raw, game, 2, false, false).game)), 0);
});

test("reject an impossible margin on either canvas before cropping the sprite", () => {
  const full = sprite(6, 0, 5);
  const short = sprite(6, 2, 4);
  for (const [raw, reduced] of [[short, full], [full, short]]) {
    assert.throws(() => prepareIdleFrames(raw, reduced, 1, false, false, 1), /IDLE_FRAME_INVALID/);
  }
});

test("preserve authored bottom space on a floating investigator during expansion", () => {
  const rgba = Buffer.alloc(48 * 64 * 4);
  rgba.writeUInt32BE(0x123456ff, (60 * 48 + 12) * 4);
  const png = writeRgbaPng({ width: 48, height: 64, rgba });
  const result = prepareIdleFrames(png, png, 1, true, true);
  assert.equal(bottomGap(readRgbaPng(result.game)), 3);
  assert.equal(result.rawOffsetY, 0);
  assert.equal(readRgbaPng(result.hires).rgba.readUInt32BE((92 * 128 + 52) * 4), 0x123456ff);
});
