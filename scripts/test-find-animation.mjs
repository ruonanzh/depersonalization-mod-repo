import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { findAnimation } from "../tools/find-animation.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-anim-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, write(path, value) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(path.endsWith(".txt") ? { Data: { value } } : value));
  } };
}

test("animation distinguishes five configuration sources from clips in actual Spine JSON", async t => {
  const { root, write } = fixture(t);
  write("Game/RoleModel/a.txt", { ModelName: "A", SpineAnimConfigName: "doctor", AnimationList: [{ Key: "slash" }] });
  write("Game/ExtraAnim/b.txt", { EffectName: "B", AnimationList: [{ AnimName: "slash" }] });
  write("Game/SkinAnimItem/c.txt", { Key: "C", SpineSkinName: "slash" });
  write("Game/SpineAnim/d.txt", { SpineModelName: "slash", JsonFilePath: "missing.json" });
  write("ArtSpineConfig/e.txt", { DisplayName: "E", Presentations: [{ Name: "slash" }] });
  write("SpineAnims/YISHENG/model.json", { animations: { slash: {}, idle: {} } });
  const r = await findAnimation(root, ["slash"]);
  assert.equal(r.shown, 5);
  assert.equal(r.candidates.find(row => row.key === "C").skin, "slash");
  assert.equal((await findAnimation(root, ["doctor"])).candidates[0].model, "doctor");
  assert.equal(r.resourceShown, 1);
  assert.equal(r.assetMatches[0].key, "slash");
  assert.ok(r.assetMatches[0].source.endsWith("model.json"));
  assert.ok((await findAnimation(root, ["missing.json"])).assetMatches.every(m => !m.source.includes("missing.json")));
  assert.equal((await findAnimation(root, ["医生"], new Map([["医","yi"],["生","sheng"]]))).resourceShown, 2);
});

test("animation caps both groups separately and reports malformed files", async t => {
  const { root, write } = fixture(t);
  const animations = {};
  for (let i = 0; i < 22; i++) {
    const name = "walk_" + i;
    animations[name] = {};
    write("Game/RoleModel/" + i + ".txt", { ModelName: name });
  }
  write("SpineAnims/x/x.json", { animations });
  write("SpineAnims/bad.json", null);
  const r = await findAnimation(root, ["walk"]);
  assert.deepEqual([r.total, r.shown, r.resourceMatches, r.resourceShown, r.unreadable.length], [22,20,22,20,1]);
});

test("role search resolves mapped actions against the configured skeleton and atlas pages", async t => {
  const { root, write } = fixture(t);
  write("Game/RoleModel/Guard.txt", { ModelName: "Guard", SpineAnimConfigName: "Soldier",
    SpineAnimationList: [{ Key: "stand", SpineAnimationName: "Idle" },
      { Key: "move", SpineAnimationName: "walk" }, { Key: "hit", SpineAnimationName: "hurt" }] });
  write("Game/SpineAnim/Soldier.txt", { SpineModelName: "Soldier", JsonFilePath: "unit/body.json",
    AtlasTextFilePath: "unit/pages.atlas.txt" });
  write("SpineAnims/unit/body.json", { animations: { idle: {}, walk: {} } });
  write("SpineAnims/other/body.json", { animations: { Idle: {}, hurt: {} } });
  writeFileSync(join(root, "SpineAnims/unit/pages.atlas.txt"), "one.png\nsize:1,1\n\ntwo.png\nsize:2,2\n");
  for (const name of ["one.png","two.png","unused.png"]) write("SpineAnims/unit/" + name, {});
  const r = await findAnimation(root, ["Guard"]);
  assert.equal(r.candidates[0].path, "unit/body.json");
  assert.deepEqual(r.candidates[0].mappings, [
    { key: "stand", configured: "Idle", clip: "idle", match: "case_only" },
    { key: "move", configured: "walk", clip: "walk", match: "exact" },
    { key: "hit", configured: "hurt", match: "missing" },
  ]);
  assert.deepEqual(r.assetMatches.map(m => m.key), ["idle","walk"]);
  assert.equal(r.assetMatches[0].atlas, "unit/pages.atlas.txt");
  assert.deepEqual(r.assetMatches[0].textures, ["unit/one.png","unit/two.png"]);
  assert.equal((await findAnimation(root, ["Soldier"])).resourceShown, 2);
});

test("an unresolved configuration cannot read outside SpineAnims or imply a missing clip", async t => {
  const { root, write } = fixture(t);
  write("Game/RoleModel/A.txt", { ModelName: "Guard", SpineAnimConfigName: "Unsafe",
    SpineAnimationList: [{ Key: "move", SpineAnimationName: "walk" }] });
  write("Game/SpineAnim/Unsafe.txt", { SpineModelName: "Unsafe", JsonFilePath: "../outside.json" });
  write("outside.json", { animations: { walk: {} } });
  const r = await findAnimation(root, ["Guard"]);
  assert.equal(r.resourceShown, 0);
  assert.equal(r.candidates[0].mappings[0].match, "unverified");
});
