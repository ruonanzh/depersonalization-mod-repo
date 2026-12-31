import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { roleActions } from "../.pi/lib/role-actions.mjs";
import * as fit from "../.pi/lib/mod-asset-fit.ts";

test("ExtraAnim accepts fractional holds and saves original atlas metadata", () => {
  const path = "AnimationList[].ExtraAnims[].ShowCount";
  assert.equal(profileBook("extra_anim").field(path).control, "decimal");
  const d = projectDefinition("extra_anim"),
    raw = JSON.stringify({
      Data: {
        value: {
          __type: "CustomSpriteConfigData,Assembly-CSharp",
          EffectName: "glow",
          AnimationList: [
            {
              AnimName: "idle",
              ExtraAnims: [
                { ShowCount: 1, UseAtals: true, SpriteName: "01 0" },
              ],
            },
          ],
        },
      },
    });
  const m = d.open(raw);
  m.data.Data.value.AnimationList[0].ExtraAnims[0].ShowCount = 0.83;
  const saved = d.open(m.encode()).data;
  d.check(saved, d.open(raw).data);
  assert.equal(saved.Data.value.AnimationList[0].ExtraAnims[0].ShowCount, 0.83);
  assert.equal(
    saved.Data.value.AnimationList[0].ExtraAnims[0].SpriteName,
    "01 0",
  );
});
test("cropped sprites keep the Unity origin while local role frames stand on the baseline", () => {
  const r = rules();
  const rect = r.rect(
    {
      naturalWidth: 19,
      naturalHeight: 71,
      geometry: {
        ppu: 32,
        rectWidth: 74,
        rectHeight: 169,
        pivotX: 0.5,
        pivotY: 0.5,
        offsetX: 24,
        offsetY: 96,
      },
    },
    false,
  );
  assert.equal(rect.x, -13 / 32);
  assert.equal(rect.y, -82.5 / 32);
  const local = r.rect({ naturalWidth: 48, naturalHeight: 64 }, true);
  assert.equal(local.y, -1);
  assert.equal(local.x, -0.375);
});
function rules(globals = {}) {
  return runInNewContext(
    readFileSync(
      new URL("../editors/shared/clip-frames.js", import.meta.url),
      "utf8",
    ) + "\nclipRules",
    { sheetPanel: {}, roleActions, ...globals },
  );
}
test("frame resize samples the original pixels at 75% and resets without losing any colors", () => {
  const rgba = Uint8ClampedArray.from({ length: 4 * 4 * 4 }, (_, i) => i);
  const source = { width: 4, height: 4, rgba };
  const output = new Uint8ClampedArray(3 * 3 * 4);
  fit.copyNearest(source, output, 3, 3);
  assert.deepEqual([...output.filter((_, i) => i % 4 === 0)], [0, 8, 12, 32, 40, 44, 48, 56, 60]);
  const reset = new Uint8ClampedArray(rgba.length);
  fit.copyNearest(source, reset, 4, 4);
  assert.deepEqual([...reset], Array.from({length: 64}, (_, i) => i));
});
function frameTools() {
  return runInNewContext(
    readFileSync(new URL("../editors/shared/frame-adjust.js", import.meta.url), "utf8") +
      "\n({ frameLayout, placeFrame, fitEffectFrame })",
    { clipRules: rules() },
  );
}
test("a dragged frame stays on its canvas and grounding ignores transparent padding", () => {
  const { placeFrame: place } = frameTools();
  const limits = { left: 2, right: 22, top: 3, bottom: 30 };
  const xy = (x, y, ground) => Array.from(place(128, 96, limits, x, y, ground));
  assert.deepEqual(xy(48.7, 24.3, false), [49, 24]);
  assert.deepEqual(xy(48.7, 24.3, true), [49, 66]);
  assert.deepEqual(xy(-90, 99, false), [-2, 66]);
  assert.deepEqual(xy(110, -44, false), [106, -3]);
});
test("ExtraAnim restores Electric_01 atlas trim at 100 PPU and fits an untrimmed replacement", () => {
  const { frameLayout } = frameTools();
  const atlas = { naturalWidth: 19, naturalHeight: 71, geometry: {
    rectWidth: 74, rectHeight: 169, pivotX: 0.5, pivotY: 0.5, offsetX: 24, offsetY: 96, ppu: 32,
  } };
  assert.deepEqual({ ...frameLayout(atlas, false) },
    { width: 231, height: 528, x: 75, y: 6, w: 59, h: 222 });
  const square = { naturalWidth: 24, naturalHeight: 24 };
  const fitted = frameLayout(atlas, false, 1, square);
  assert.equal(fitted.w, fitted.width);
  assert.equal(fitted.h, fitted.w);
  assert.ok(Math.abs(fitted.x * 2 + fitted.w - fitted.width) <= 1);
  assert.ok(Math.abs(fitted.y * 2 + fitted.h - fitted.height) <= 1);
  const bottom = frameLayout({
    naturalWidth: 74, naturalHeight: 76, geometry: { ...atlas.geometry, offsetX: 0, offsetY: 0 },
  }, false);
  assert.equal(bottom.y + bottom.h, bottom.height);
});
test("the same bottom pivot stays at the bottom for roles and at the output center for effects", () => {
  const { frameLayout, fitEffectFrame } = frameTools();
  const img = { naturalWidth: 48, naturalHeight: 64, geometry: {
    rectWidth: 48, rectHeight: 64, pivotX: 0.5, pivotY: 0, offsetX: 0, offsetY: 0, ppu: 64,
  } };
  assert.deepEqual({ ...frameLayout(img, true) },
    { width: 128, height: 96, x: 40, y: 32, w: 48, h: 64 });
  assert.deepEqual({ ...frameLayout(img, false) },
    { width: 75, height: 200, x: 0, y: 0, w: 75, h: 100 });
  const local = { naturalWidth: 48, naturalHeight: 64, src: "untouched" };
  assert.deepEqual({ ...frameLayout(local, false, 0.75) },
    { width: 48, height: 64, x: 6, y: 8, w: 36, h: 48 });
  assert.equal(fitEffectFrame(local, local).src, local.src);
});
test("frame seconds round-trip at fractional and reverse speeds without changing playback rate", () => {
  const r = rules();
  assert.equal(r.seconds(0.8, 1), 0.08);
  assert.equal(r.seconds(3, -2), 0.15);
  assert.equal(r.hold(0.083, 1), 0.83);
  assert.equal(r.hold(0.2, 2), 4);
  assert.equal(r.hold(0.2, 0), null);
  assert.equal(r.hold(-1, 1), null);
});
test("48 road frames keep a two-second cycle despite late callbacks and drawing time", () => {
  let now = 0;
  const r = rules({ performance: { now: () => now } });
  const delay = r.clock();
  const frameMs = r.seconds(5 / 3, 4) * 1000;
  for (let cycle = 1; cycle <= 4; cycle++) {
    for (let i = 0; i < 48; i++) {
      const wait = delay(frameMs);
      now += wait + 4;
    }
    assert.ok(Math.abs(now - 2000 * cycle) <= 5, now);
  }
});
test("short delays are compensated, but a stalled image or a restart gets a full frame", () => {
  let now = 0;
  const r = rules({ performance: { now: () => now } });
  const delay = r.clock();
  now = 500; // Wait for the first image before starting playback.
  assert.equal(delay(60), 60);
  now += 65;
  assert.equal(delay(90), 85);
  now += 500;
  assert.equal(delay(60), 60);
  now += 10;
  assert.equal(r.clock()(60), 60);
});
test("first matching point group overrides defaults, unassigned actions keep defaults", () => {
  const r = rules(),
    v = {
      PointPosDatas: [{ AnimKeys: ["idle", "walk"] }, { AnimKeys: ["walk"] }],
    };
  assert.equal(r.group(v, "walk"), v.PointPosDatas[0]);
  assert.equal(r.group(v, "run"), v);
  assert.equal(r.group(v, "idle"), v.PointPosDatas[0]);
});
