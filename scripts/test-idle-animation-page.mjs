import assert from "node:assert/strict";
import test from "node:test";
import { idleAnimationPage } from "../.pi/lib/idle-animation-page.ts";

const apng = Buffer.from("embedded animation bytes");
const preview = { apng, width: 128, height: 96, frameDurationsMs: [150, 500, 120], loop: true };

test("idle candidate inlines the supplied playback without page scripts or relative resources", () => {
  const page = idleAnimationPage(preview).toString("utf8");
  const [, embedded] = /<img[^>]+src="data:image\/png;base64,([^"]+)"/.exec(page);
  assert.deepEqual(Buffer.from(embedded, "base64"), apng);
  assert.doesNotMatch(page, /<script\b|\bhref=/i);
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
  assert.match(page, /播放一次/);
  assert.doesNotMatch(page, /循环播放|<角色/);
});
