import test from "node:test";
import assert from "node:assert/strict";
import { animationDefaults, combatActions, isSinglePose } from "../.pi/lib/movement-defaults.ts";
import { registerHooks } from "node:module";
const hooks = registerHooks({ resolve(s, ctx, next) {
  return next(ctx.parentURL?.includes("/.pi/") && s.startsWith(".") && !s.endsWith(".ts") ? s + ".ts" : s, ctx);
} });
const { jobPattern, animationJobName } = await import("../.pi/lib/idle-animation-job.ts");
hooks.deregister();

test("combat defaults match the original investigator actions and job names", () => {
  const seconds = { attack: 0.3, shoot: 0.8, magic: 1, throw: 0.3, brawl: 0.3, death: 0.1 };
  assert.deepEqual(combatActions, Object.keys(seconds));
  for (const [type, frameDuration] of Object.entries(seconds)) {
    assert.ok(isSinglePose(type));
    assert.deepEqual(animationDefaults(type), { frameCount: 1, frameDuration });
    assert.match(animationJobName(type, {}), jobPattern);
  }
  assert.ok(isSinglePose("pose"));
  for (const type of ["idle", "run", "walk", "once", "loop", "hit", "constructor"]) assert.ok(!isSinglePose(type));
  assert.doesNotMatch(animationJobName("hit", {}), jobPattern);
});
