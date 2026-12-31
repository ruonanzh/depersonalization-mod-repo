import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { es3Document } from "./es3-document.ts";
import { pathEntry } from "./idle-animation-job.ts";
import { configDir, es3ConfigRelativePath, PROJECT_NAME } from "./native-project.ts";

export function validIdle(value: unknown): asserts value {
  if (!value) throw new Error("INVALID_IDLE: Check the approved candidate, frame files and target animation before retrying.");
}

type ExtraTarget = { file: string; segment: number };

export async function readExtraAnimationTarget(modRoot: string, { file, segment }: ExtraTarget) {
  const path = es3ConfigRelativePath(file);
  validIdle(path && /^Game\/ExtraAnim\/[^/]+[._]txt$/.test(path) && Number.isSafeInteger(segment));
  const filePath = join(modRoot, PROJECT_NAME, configDir, path);
  validIdle(await pathEntry(modRoot, filePath, "file"));
  const previous = await readFile(filePath, "utf8");
  const doc = es3Document(previous, true);
  const value = doc.data.Data?.value;
  const clip = value?.AnimationList?.[segment - 1];
  const animSpeed: number = value?.AnimSpeed ?? 1;
  validIdle(Array.isArray(value?.AnimationList) && clip && !clip.IsUseOldMode && Number.isFinite(animSpeed) && animSpeed !== 0);
  return { filePath, previous, doc, clip, animSpeed, actionKey: String(clip.AnimName ?? "") };
}

type TimingOptions = ExtraTarget & {
  type: "loop" | "once" | "background";
  frameCount?: number;
  frameDuration?: number;
};

export async function readExtraAnimationTiming(modRoot: string, options: TimingOptions) {
  const { clip, animSpeed, actionKey } = await readExtraAnimationTarget(modRoot, options);
  const frames = clip.ExtraAnims ?? [];
  const count = options.frameCount ?? (frames.length >= 2 ? frames.length : 12);
  const speed = Math.abs(animSpeed);
  const durationsMs = Array.from({ length: count }, (_, i) => {
    if (options.frameDuration !== undefined) return options.frameDuration * 1000;
    const hold = count === frames.length && frames[i]?.ShowCount;
    return hold > 0 ? hold * 100 / speed : 100;
  });
  // The renderer works in playback order. Negative speed reads the stored list backwards.
  if (animSpeed < 0) durationsMs.reverse();
  const showCounts = durationsMs.map(ms => ms * speed / 100);
  const loop = options.type === "background" ? clip.IsLoop !== false : options.type === "loop";
  return { durationsMs, showCounts, loop, animSpeed, actionKey };
}
