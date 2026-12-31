import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findEffect } from "../tools/find-effect.ts";
import { findSnapshot } from "../tools/find-snapshot.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-effects-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ResourceMap = {
    10001: [{ Key: "rocket", Path: "Effect/Prefabs/rocket" }, { Key: "other", Path: "Other/rocket" }],
    1023: [{ Key: "spark", Path: "Effect/Spark" }],
    1021: [{ Key: "spark", Path: "Scene/Spark" }, { Key: "lantern", Path: "Scene/Lantern" }],
    1013: [{ Key: "spark", Path: "Text/Spark" }],
    2: [{ Key: "sound", Path: "Sound/rocket" }],
  };
  writeFileSync(join(root, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value: { ResourceMap } } }));
  function put(table, value) {
    const dir = join(root, "Game", table);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "1.txt"), JSON.stringify({ Data: { value } }));
  }
  put("CommonBattleEffectShow", { Id: 9, Key: "手雷爆炸效果", Comment: "测试", EffectShow: { Duration: 2, EffectShows: [
    { FxPath: "Effect/Prefabs/rocket", FxPathReference: { ReferenceType: 10001, Key: null } },
    { AudioReference: { ReferenceType: 2, Key: "sound" } },
    { UseFrameEffect: true, EffectName: "金色受击", EffectAnimName: "start" },
  ] } });
  put("ExtraAnim", { EffectName: "金色受击", AnimationList: [{ AnimName: "start", ExtraAnims: [
    { AnimSprite: { ReferenceType: 1023, Key: "spark" } },
    { ResLoadPath: "Unknown/rocket", SpriteName: "shard" },
  ] }] });
  return root;
}

test("common presentations resolve exact legacy effect paths without treating audio or filenames as registrations", async t => {
  const root = fixture(t);
  const r = await findEffect(root, ["手雷"]);
  assert.equal(r.candidates[0].table, "CommonBattleEffectShow");
  assert.equal(r.candidates[0].id, 9);
  assert.equal(r.candidates[0].duration, 2);
  assert.deepEqual(r.assetMatches.map(x => x.reference), [{ ReferenceType: 10001, Key: "rocket" }]);
  assert.equal((await findEffect(root, ["9"])).candidates[0].name, "手雷爆炸效果");
  assert.equal((await findEffect(root, ["rocket"])).assetMatches[0].score, 100);
});

test("frame effects report the configured action and individual sprite resources separately", async t => {
  const root = fixture(t);
  const r = await findEffect(root, ["金色受击"]);
  assert.equal(r.candidates[0].table, "ExtraAnim");
  assert.equal(r.candidates[0].effectName, "金色受击");
  assert.deepEqual(r.candidates[0].actions, ["start"]);
  assert.deepEqual(r.assetMatches.map(x => x.reference), [
    { ReferenceType: 1023, Key: "spark" }, { ReferenceType: 10001, Key: "rocket" }
  ]);
  assert.equal(r.assetMatches[0].resourceKind, "effect_frame");
  assert.equal(r.assetMatches[0].linkedFrom, r.candidates[0].source);
  assert.equal(r.assetMatches[1].resourceKind, "effect_prefab");
  assert.equal(r.assetMatches[1].linkedFrom, r.candidates.find(c => c.table === "CommonBattleEffectShow").source);
  assert.ok((await findEffect(root, ["shard"])).candidates.some(c => c.table === "ExtraAnim"));
  assert.ok((await findEffect(root, ["start"])).candidates.some(c => c.table === "CommonBattleEffectShow"));
  assert.equal((await findEffect(root, ["sound"])).resourceShown, 0);
});

test("a mixed effect resolves frame types separately without listing unrelated scene textures", async t => {
  const root = fixture(t);
  const refs = [1013, 1021, 1023].map(ReferenceType => ({ ReferenceType, Key: "spark" }));
  const frames = [...refs, refs[0]].map(AnimSprite => ({ AnimSprite }));
  frames.push({ ResLoadPath: "Effect/Atlas", SpriteName: "glint" });
  writeFileSync(join(root, "Game/ExtraAnim/2.txt"), JSON.stringify({ Data: { value: {
    EffectName: "lantern", AnimationList: [{ AnimName: "burn", ExtraAnims: frames }],
  } } }));
  const result = await findEffect(root, ["lantern"]);
  assert.deepEqual(result.candidates[0].references, refs);
  assert.deepEqual(result.candidates[0].spriteNames, ["glint"]);
  assert.deepEqual(result.assetMatches.map(x => x.reference), refs);
  assert.ok(result.assetMatches.every(x => x.resourceKind === "effect_frame"));
});

test("snapshot effect searches link MDJX text-room frames and shared base-game scene frames", async () => {
  for (const [name, type, key] of [
    ["Bloody eyes", 1013, "特效-眼睛-1"],
    ["church_bloodpool_wave", 1021, "church_materialroom_bloodpool_1"],
  ]) {
    const result = await findSnapshot("effect", [name]);
    const rows = result.candidates.filter(row => row.table === "ExtraAnim" && row.key === name);
    assert.ok(rows.length && rows.every(row => row.effects?.some(r => r.ReferenceType === type && r.Key === key)));
    const linked = result.assetMatches.find(r => r.type === type && r.key === key);
    assert.equal(linked?.resourceKind, "effect_frame");
    assert.ok(rows.some(row => row.source === linked.linkedFrom));
  }
});

test("unregistered prefab references remain configuration data, late frames are searchable and bounded", async t => {
  const root = fixture(t);
  const frameList = Array.from({ length: 22 }, (_, i) => ({ AnimSprite: { ReferenceType: 1023, Key: "ember" + i } }));
  const write = (table, value) => writeFileSync(join(root,"Game",table,"2.txt"),JSON.stringify({ Data: { value } }));
  write("ExtraAnim", { EffectName: "Glow", AnimationList: [{ AnimName: "loop", ExtraAnims: frameList }] });
  write("CommonBattleEffectShow", { Id: 8, Key: "Dust", EffectShow: { EffectShows: [
    { FxPathReference: { ReferenceType: 10001, Key: "dustburst" } },
  ] } });
  const late = await findEffect(root, ["ember21"]);
  assert.equal(late.candidates[0].references.length, 5);
  assert.equal(late.candidates[0].references[0].Key, "ember21");
  const absent = await findEffect(root, ["dustburst"]);
  assert.equal(absent.candidates[0].references[0].ReferenceType, 10001);
  assert.equal(absent.resourceShown, 0);
});
