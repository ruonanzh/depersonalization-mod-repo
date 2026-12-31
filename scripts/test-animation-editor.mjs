import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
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
function rules() {
  return runInNewContext(
    readFileSync(
      new URL("../editors/shared/animation.js", import.meta.url),
      "utf8",
    ) + "\nclipRules",
    { sheetPanel: {} },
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
test("a dragged frame stays on its canvas and grounding ignores transparent padding", () => {
  const place = runInNewContext(
    readFileSync(new URL("../editors/shared/role-studio.js", import.meta.url), "utf8") + "\nplaceRoleFrame",
  );
  const limits = { left: 2, right: 22, top: 3, bottom: 30 };
  const xy = (x, y, ground) => Array.from(place(128, 96, limits, x, y, ground));
  assert.deepEqual(xy(48.7, 24.3, false), [49, 24]);
  assert.deepEqual(xy(48.7, 24.3, true), [49, 66]);
  assert.deepEqual(xy(-90, 99, false), [-2, 66]);
  assert.deepEqual(xy(110, -44, false), [106, -3]);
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
test("first matching point group overrides defaults, unassigned actions keep defaults", () => {
  const r = rules(),
    v = {
      PointPosDatas: [{ AnimKeys: ["idle", "walk"] }, { AnimKeys: ["walk"] }],
    };
  assert.equal(r.group(v, "walk"), v.PointPosDatas[0]);
  assert.equal(r.group(v, "run"), v);
  assert.equal(r.group(v, "idle"), v.PointPosDatas[0]);
});
