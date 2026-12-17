import test from "node:test";
import assert from "node:assert/strict";
import { selectMovementCycle, sampleMovementCycle } from "../.pi/lib/movement-cycle.ts";

const poses = Array.from({ length: 96 }, (_, i) => Buffer.from([i, 0, 0, 255]));
test("moving gait matches neighboring poses, skips starting pose and keeps absolute indices", () => {
  const frames = poses.slice();
  frames[74] = frames[14]; // identical pose, different direction of motion
  for (const d of [-1, 0, 1]) frames[86+d] = frames[24+d];
  assert.deepEqual(selectMovementCycle(frames), [24, 86]);
  const times = Array.from({ length: 97 }, (_, i) => 100 + i * 512);
  for (const count of [18, 36]) {
    const result = sampleMovementCycle(times, Array(count).fill(100), 24, 86);
    assert.equal(result.length, count);
    assert.equal(result[0], 24);
    assert.ok(result.every((v,i) => v < 86 && (!i || result[i-1] < v)));
  }
});

test("avoid stationary matching poses when a moving seam is available", () => {
  const frames = poses.slice();
  for (const d of [-1, 0, 1]) {
    frames[14+d] = frames[73+d] = frames[0];
    frames[88+d] = frames[30+d];
  }
  assert.deepEqual(selectMovementCycle(frames), [30,88]);
});

test("short clips and variable timing stay inside the selected interval", () => {
  assert.deepEqual(selectMovementCycle(poses.slice(0,3)), [1,2]);
  assert.deepEqual(sampleMovementCycle([0,2,3,6,8,10], [1,3],1,5), [1,2]);
});
