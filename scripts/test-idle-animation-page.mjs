import assert from "node:assert/strict";
import test from "node:test";
import { idleAnimationPage } from "../.pi/lib/idle-animation-page.ts";

const src = "idle-animation-123/result/preview.png";
const preview = { src, width: 128, height: 96, frameDurationsMs: [150, 500, 120], loop: true };

test("idle candidate references the same PNG as the final Mod Page without embedding a second copy", () => {
  const page = idleAnimationPage(preview).toString("utf8");
  assert.equal(page.match(/<img[^>]+src="([^"]+)"/)[1], src);
  assert.doesNotMatch(page, /<script\b|\bhref=|base64,|<video/i);
  assert.match(page, /128 × 96 像素/);
  assert.match(page, /3 帧/);
  assert.match(page, /0\.77 秒/);
  assert.match(page, /循环播放/);
  assert.match(page, /新建候选 · 尚未应用到模组/);
});

test("idle candidate escapes its target and labels non-looping playback", () => {
  const page = idleAnimationPage({ ...preview, type: "once", actionKey: "举手<示意>", loop: false, replacementModel: "<角色 & Model>" }).toString("utf8");
  assert.match(page, /举手&lt;示意&gt;/);
  assert.match(page, /替换候选 · <code>&lt;角色 &amp; Model&gt;<\/code> · 尚未应用到模组/);
  assert.match(page, /游戏内播放一次，预览反复演示/);
  assert.doesNotMatch(page, /循环播放|<角色/);
});
