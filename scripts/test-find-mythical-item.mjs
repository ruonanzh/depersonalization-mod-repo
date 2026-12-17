import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { shippedConfigs } from "../tools/shipped-configs.ts";
import { findMythicalItem } from "../tools/find-mythical-item.ts";

function fixture(t) {
  const assets = mkdtempSync(join(tmpdir(), "dp-myth-"));
  t.after(() => rmSync(assets, { recursive:true, force:true }));
  const [, bundled] = shippedConfigs(assets);
  function write(root, table, value) {
    const dir = join(root, "Game", table);
    mkdirSync(dir, {recursive:true});
    writeFileSync(join(dir, (value.Index ?? value.ItemId) + ".txt"), JSON.stringify({Data:{value}}));
  }
  const ref = Key => ({ReferenceType:1005, Key});
  for (const root of [assets,bundled]) {
    mkdirSync(root, {recursive:true});
    writeFileSync(join(root,"InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure:{value:{
      ResourceMap:{1005:["normal","small"].map(Key => ({Key,Path:"Resources/"+Key}))}
    }}}));
  }
  write(assets, "MythicalItem", {Index:10, ItemId:10314, Localization_Name:{InputText:"Heaven"},
    Localization_Des:{InputText:"codex"}, Localization_Effct:{InputText:"reverse dice"},
    IconReference:ref("normal"), ProjectionIconReference:ref("small"),
    TriggerEven:{TriggerTiming:0,Opts:[{__type:"MOD.MythicalItemEven.AddExtraOption,Assembly-CSharp"}]}});
  write(assets,"Item",{ItemId:10314,MythicalId:10,ItemName:{InputText:"linkedname"}});
  write(assets,"MythicalItem",{Index:1,ItemId:0,Localization_Name:{InputText:"solo"}});
  write(bundled,"MythicalItem",{Index:10,ItemId:10314,Localization_Name:{InputText:"other"}});
  write(bundled,"Item",{ItemId:10314,MythicalId:99,ItemName:{InputText:"wrongname"}});
  return word => findMythicalItem(assets,[word]);
}

test("mythical items preserve both icon slots and match linked inventory details", async t => {
  const search = fixture(t);
  const r = await search("Heaven");
  assert.equal(r.shown,1);
  const hit = r.candidates[0];
  assert.equal(hit.index,10);
  assert.equal(hit.itemId,10314);
  assert.equal(hit.linkedItem.name,"linkedname");
  assert.equal(hit.icon.Key,"normal");
  assert.equal(hit.projectionIcon.Key,"small");
  assert.match(JSON.stringify(hit.trigger), /AddExtraOption/);
  assert.deepEqual(r.assetMatches.map(m=>m.key).sort(),["normal","small"]);
  for (const word of ["linkedname","codex","reverse dice","small","AddExtraOption"])
    assert.equal((await search(word)).candidates[0].index,10,word);
});

test("mythical item IDs are exact and links cannot cross mismatched or empty references", async t => {
  const search = fixture(t);
  assert.equal((await search("1")).shown,1);
  assert.equal((await search("10314")).shown,2);
  assert.equal((await search("1031")).shown,0);
  assert.equal((await search("wrongname")).shown,0);
  assert.ok(!(await search("other")).candidates[0].linkedItem);
  assert.ok(!(await search("solo")).candidates[0].linkedItem);
  assert.equal((await search("0")).shown,0);
});
