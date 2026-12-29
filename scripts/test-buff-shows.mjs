import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";

const file = new URL("../editors/shared/buff-shows.js", import.meta.url);
const { buffShowOrder, buffShowClip, buffShowReference, buffShowNames } = runInNewContext(
  readFileSync(file, "utf8") + "\n({buffShowOrder, buffShowClip, buffShowReference, buffShowNames})",
  { gameTypeName },
);
const tag = (name) => newGameType(name, "MOD.BuffTableData,Project.Scripts.Runtime");

test("Clip times group simultaneous sounds and effects without changing the ES3 list", () => {
  const fx = buffShowClip("MOD.PlayRoleEffectData", tag);
  const sound = buffShowClip("MOD.PlaySoundData", tag);
  const late = { __type: "MOD.PlayHitData,Assembly-CSharp", DelayTime: 0.7, Custom: 4 };
  const clips = [late, fx, sound];
  const before = JSON.stringify(clips);
  const ordered = buffShowOrder(clips);
  assert.deepEqual(
    [...ordered].map((row) => row.index),
    [1, 2, 0],
  );
  assert.equal(ordered[0].clip, fx);
  assert.equal(JSON.stringify(clips), before);
  clips.splice(ordered[1].index, 1);
  assert.equal(clips[0], late);
  assert.equal(clips[1], fx);
});

test("A new show uses game types and fresh defaults, never an empty or hit marker", () => {
  assert.equal(Object.keys(buffShowNames).length, 9);
  assert.equal(buffShowNames["MOD.PlayHitData"], undefined);
  for (const name of Object.keys(buffShowNames)) {
    const clip = buffShowClip(name, tag);
    assert.equal(clip.__type, name + ",Project.Scripts.Runtime");
    assert.equal(clip.DelayTime, 0);
  }
  const first = buffShowClip("MOD.PlayHudData", tag);
  first.HudOption.RandomPool.push({ InputText: "等等" });
  assert.equal(buffShowClip("MOD.PlayHudData", tag).HudOption.RandomPool.length, 0);
  assert.equal(buffShowClip("MOD.PlayRoleAnimationData", tag).Speed, 1);
  assert.equal(buffShowClip("MOD.PlaySoundData", tag).AudioClip.AudioReference.ReferenceType, 2);
});

test("Legacy FX paths are not rewritten by reading a clip or changing its duration", () => {
  const clip = {
    FxPath: "Effect/Prefabs/FX_Bubble",
    FxPathReference: { ReferenceType: 0, Key: null, Keep: true },
  };
  const before = structuredClone(clip);
  const ref = buffShowReference(clip);
  assert.equal(ref.Key, clip.FxPath);
  assert.deepEqual(clip, before);
  clip.Duration = 0.5;
  assert.equal(ref.Key, before.FxPath);
  assert.deepEqual(clip.FxPathReference, before.FxPathReference);
  ref.Key = "FX_BladeHit";
  assert.deepEqual(clip.FxPathReference, { ReferenceType: 10001, Key: "FX_BladeHit", Keep: true });
  assert.equal(clip.FxPath, null);
});

test("A separate central effect uses its own key and can be cleared without reviving the old path", () => {
  const clip = {
    FxPath: "Effect/Prefabs/FX_Bubble",
    PlayCenterPointFxPath: "Effect/Prefabs/FX_Center",
    PointFxPathReference: { ReferenceType: 10001, Key: "FX_Pulse" },
  };
  const center = buffShowReference(clip, true);
  assert.equal(center.Key, "FX_Pulse");
  center.Key = "";
  assert.equal(center.Key, "");
  assert.equal(clip.PointFxPathReference.Key, null);
  assert.equal(clip.PlayCenterPointFxPath, null);
  assert.equal(buffShowReference(clip).Key, "Effect/Prefabs/FX_Bubble");
});
