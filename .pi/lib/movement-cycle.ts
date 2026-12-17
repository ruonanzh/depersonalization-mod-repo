import { sampleIdleFrameIndices } from "./idle-animation-decode.ts";

function distance(a: Buffer, b: Buffer) {
  let score = 0;
  for (let i = 0; i < a.length; i += 4) {
    score += Math.abs(a[i+3] - b[i+3]) + 0.3 * Math.abs(a[i] - b[i]);
  }
  return score;
}

// C used 96 equally spaced poses. Match both neighbors to distinguish
// identical poses crossed in opposite directions. The end pose is exclusive.
export function selectMovementCycle(poses: readonly Buffer[]): [number, number] {
  const at = (i: number) => Math.round(i * poses.length / 96);
  if (poses.length < 8) return [1, poses.length - 1];
  const first = at(14), last = Math.min(at(93), poses.length - 2);
  let best = Infinity;
  let pair: [number, number] = [first, last];
  for (let i = first; i <= at(32); i++) {
    if (poses[i-1].equals(poses[i]) && poses[i+1].equals(poses[i])) continue;
    for (let j = at(73); j <= last; j++) {
      if (poses[j-1].equals(poses[j]) && poses[j+1].equals(poses[j])) continue;
      const cost = distance(poses[i], poses[j])
        + 0.5 * (distance(poses[i-1], poses[j-1]) + distance(poses[i+1], poses[j+1]));
      if (cost < best) {
        best = cost;
        pair = [i,j];
      }
    }
  }
  return pair;
}

export function sampleMovementCycle(timestamps: readonly number[], delays: readonly number[], start: number, end: number) {
  return sampleIdleFrameIndices(timestamps.slice(start, end + 1), delays).map(index => index + start);
}
