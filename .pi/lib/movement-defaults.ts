export const combatActions = ["attack", "shoot", "magic", "throw", "brawl", "death"] as const;
export const videoActions = ["idle", "move", "walk", "run"] as const;
export const animationTypes = [...videoActions, ...combatActions] as const;
const characterMethods = [...animationTypes, "once", "loop", "pose"] as const;
export const animationMethods = [...characterMethods, "background"] as const;
export type CombatAction = typeof combatActions[number];
export type SinglePose = CombatAction | "pose";
export type AnimationType = typeof characterMethods[number];
export const combatLabels: Record<CombatAction, string> = {
  attack: "近战攻击", shoot: "远程射击", magic: "施法", throw: "投掷", brawl: "徒手攻击", death: "倒地",
};
const combatSeconds: Record<CombatAction, number> = {
  attack: 0.3, shoot: 0.8, magic: 1, throw: 0.3, brawl: 0.3, death: 0.1,
};
export function isSinglePose(type: string): type is SinglePose {
  return type === "pose" || combatActions.some(action => action === type);
}

export function usesLastFrame(type = "idle") {
  return type === "idle" || type === "loop";
}

// RTERoleModelConfig loads SpineAnimationList instead of the sprite sequence for Spine.
export function isSpineModel(model: Record<string, unknown>) {
  return model.AnimType === 1;
}

// The editor and local extraction must show the same source, even for a new, empty idle.
export function startingClip(model: Record<string, unknown>) {
  const list = model.AnimationList;
  if (!Array.isArray(list)) return;
  const first = (key: string) => list.find(clip => clip?.Key === key && clip.SpriteDatas?.[0]);
  return first("idle") ?? (typeof model.DefaultName === "string" ? first(model.DefaultName) : undefined);
}

export function animationDefaults(type: AnimationType) {
  if (isSinglePose(type)) return { frameCount: 1, frameDuration: type === "pose" ? 0.1 : combatSeconds[type] };
  return { frameCount: type === "run" ? 36 : 18, frameDuration: 0.1 };
}

// PlaySpriteAnimation advances one ShowCount per 100 ms at unit speed.
export function animationFrameTiming(
  frames: readonly { ShowCount?: number }[], count: number, animSpeed: number,
  frameDuration?: number, fallback = 0.1,
) {
  const speed = Math.abs(animSpeed);
  const durationsMs = Array.from({ length: count }, (_, i) => {
    if (frameDuration !== undefined) return frameDuration * 1000;
    const hold = count === frames.length ? frames[i]?.ShowCount : undefined;
    return typeof hold === "number" && hold > 0 ? hold * 100 / speed : fallback * 1000;
  });
  // The renderer works in playback order. Negative speed reads the stored list backwards.
  if (animSpeed < 0) durationsMs.reverse();
  return { durationsMs, showCounts: durationsMs.map(ms => ms * speed / 100) };
}
