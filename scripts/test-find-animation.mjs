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
