import type { AnimationType } from "./idle-animation-job.ts";

export function animationDefaults(type: AnimationType) {
  return { frameCount: type === "run" ? 36 : 18, frameDuration: 0.1 };
}
