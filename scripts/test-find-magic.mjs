import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findMagic } from "../tools/find-magic.ts";


function fixture(t) {
  const assets = mkdtempSync(join(tmpdir(), "dp-magic-"));
  t.after(() => rmSync(assets, { recursive: true, force: true }));
  const base = assets, dlc = join(assets, "DLCUGCProject/Glacier/Project_Depersonal/Assets/Resources/Config");
  for (const root of [base, dlc]) {
    mkdirSync(join(root, "Game/Magic"), {recursive: true});
    const entries = [{ Key: "icon_magic_kuweishu", Path: "UI/Textures/Icon/MagicCard/icon_magic_kuweishu" }];
    const registry = root === base ? {ResourceMap: {1008: entries, 1004: entries}} : {MagicIconResUnitDatas: entries};
    writeFileSync(join(root, "InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure: {value: registry}}));
  }
  function spell(root, id, name) {
    writeFileSync(join(root, "Game/Magic", id+".txt"), JSON.stringify({Data: {value: {
      __type: "MOD.MagicData,Assembly-CSharp", Id: id, Name: {InputText: name},
      MagicDesc: {InputText: "血肉"}, EffectDesc: {InputText: "伤害"},
      SpritePathReference: {ReferenceType:1008, Key:name === "枯萎术" ? "icon_magic_kuweishu" : "icon_other"},
      Costs:[{Count:"5"}], TargetSelectDatas:[{TargetType:2}]
    }}}));
  }
  return {base,dlc,spell};
}

test("magic keeps distinct origins and searches only magic icons, with pinyin and exact ids", async t => {
  const {base,dlc,spell} = fixture(t);
  spell(base,1,"枯萎术");
  spell(dlc,1,"冰冻");
  spell(base,11,"闪电");
  const result = await findMagic(base, ["枯萎术"],new Map([["枯","ku"],["萎","wei"],["术","shu"]]));
  assert.equal(result.shown,1);
  const [hit] = result.candidates;
  assert.equal(hit.score,100);
  assert.equal(hit.costs[0].Count,"5");
  assert.equal(hit.targets[0].TargetType,2);
  assert.equal(result.resourceShown,2);
  assert.equal(result.assetMatches[0].matchType,"pinyin");
  assert.equal(new Set(result.assetMatches.map(r=>r.source)).size,2);
  assert.deepEqual(result.assetMatches.map(r => r.sourceType).sort(), ["base_game", "bundled_project"]);
  for (const image of result.assetMatches) {
    assert.deepEqual(image.reference, { ReferenceType: 1008, Key: "icon_magic_kuweishu" });
  }
  const unregistered = await findMagic(base, ["icon_other"]);
  assert.ok(unregistered.candidates.some(r => r.key === "icon_other"));
  assert.ok(!unregistered.assetMatches.some(r => r.reference.Key === "icon_other"));
  const ids = await findMagic(base,["1"]);
  assert.equal(ids.shown,2);
  assert.equal(new Set(ids.candidates.map(r=>r.source)).size,2);
  assert.equal((await findMagic(base,["MagicCard"])).resourceShown,2);
  assert.doesNotMatch(JSON.stringify(result),/"(preview|page|hasMore)"/);
});

test("magic caps strong results and filters weak descriptions and effects independently of unreadable files", async t => {
  const {base,spell} = fixture(t);
  for(let i=1;i<=24;i++) spell(base,i,"法术"+i);
  writeFileSync(join(base,"Game/Magic/bad.txt"),"{");
  const strong = await findMagic(base,["法术"]);
  assert.deepEqual([strong.total,strong.shown,strong.filteredCount],[24,20,0]);
  assert.deepEqual(strong.unreadable,[join("Game/Magic/bad.txt")]);
  for(const term of ["血肉","伤害"]){
    const weak = await findMagic(base,[term]);
    assert.deepEqual([weak.shown,weak.filteredCount],[10,14]);
  }
});
