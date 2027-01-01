import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fillGamePreviews } from "../tools/game-sprites.ts";
import { hotfixFixture } from "./hotfix-fixture.mjs";
import { addressableLookup } from "../tools/addressables.ts";

// A key with Texture2D first, Sprite second. Each asset has its own main bundle.
function catalog(bundle) {
  const b = Buffer.alloc(2048);
  b.writeUInt32LE(0x0de38942);
  b.writeUInt32LE(2, 4);
  b.writeUInt32LE(36, 8);
  b.writeUInt32LE(8, 32);
  let at = 44;
  function words(...values) {
    const start = at;
    for (const value of values) { b.writeUInt32LE(value, at); at += 4; }
    return start;
  }
  function text(str) {
    const start = words(str.length) + 4;
    at += b.write(str, at, "latin1");
    return start;
  }
  function location(type, file) {
    const dep = words(0, text("StandaloneWindows64/" + file));
    const deps = words(4, dep) + 4;
    return words(0, text("Assets/Example.png"), 0, deps, 0, 0, words(0, text(type)));
  }
  const key = words(0, text("System.String"));
  b.writeUInt32LE(words(key, words(text("UI/Test"), 47)), 36);
  b.writeUInt32LE(words(8, location("UnityEngine.Texture2D", "texture.bundle"),
    location("UnityEngine.Sprite", bundle)) + 4, 40);
  return b.subarray(0, at);
}

test("catalog activation, type selection, shared Steam files and rollback use the current disk state", t => {
  const dir = mkdtempSync(join(tmpdir(), "dp-catalog-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const assets = join(dir, "StreamingAssets");
  const { root, statePath } = hotfixFixture(t, assets);
  const aa = join(root, "HotfixUpdate/aa/pc");
  mkdirSync(aa, { recursive:true });
  writeFileSync(join(assets,"aa/catalog.bin"), catalog("builtin.bundle"));
  writeFileSync(join(aa,"old.bin"), catalog("unused.bundle"));
  writeFileSync(join(aa,"active.bin"), catalog("new.bundle"));
  const activate = (id, path = "active.bin") => writeFileSync(statePath, JSON.stringify({
    launcherContract:2, platform:"pc", appVersion:"4.0.2", branch:"release", buildId:0,
    codeAssetBuildId:id, activeCatalogRelativePath:path,
  }));
  const selected = () => addressableLookup(assets)("/UI\\Test/", "UnityEngine.Sprite")?.bundle;
  const shipped = name => join(assets, "aa/StandaloneWindows64", name);
  assert.equal(selected(), shipped("builtin.bundle"));
  activate(621);
  assert.equal(selected(), shipped("new.bundle"));
  const local = join(aa,"new.bundle");
  writeFileSync(local, "fixture");
  assert.equal(selected(), local);
  const lookup = addressableLookup(assets);
  assert.equal(lookup("UI/Test","UnityEngine.Texture2D").bundle, shipped("texture.bundle"));
  assert.equal(lookup("UI/Test","UnityEngine.GameObject"), undefined);
  assert.equal(lookup("UI/Test","UnityEngine.Sprite").bundle, local);
  activate(0);
  assert.equal(selected(), shipped("builtin.bundle"));
  activate(621);
  assert.equal(selected(), local);
  activate(621, "../pc/old.bin");
  assert.equal(selected(), shipped("builtin.bundle"));
  writeFileSync(join(aa,"active.bin"), Buffer.from([0x42,0x89,0xe3,0x0d]));
  activate(621);
  assert.equal(selected(), shipped("builtin.bundle"));
});

const assets = process.env.DP_OFFLINE_27670744;
test("the active catalog selects a patched portrait, a Steam item and a Sprite without a Texture2D location", { skip: !assets }, async () => {
  const jobs = [[1001, "custommodel000_head"], [1004, "icon_item_10"], [1003, "closeUp_annanFather"], [1015, "gameLogo_zh"]]
    .map(([resourceType,key])=>({ key, scene:{resourceKey:key,resourceType},target:{preview:null} }));
  const errors = [];
  await fillGamePreviews(assets, jobs, errors, true);
  assert.deepEqual(errors, []);
  const sources = jobs.map(job => job.target.preview?.source);
  assert.match(sources[3], /ui_icons_hotfix_assets_ui_icon_logo_.*\.bundle$/);
  assert.match(sources[0], /HotfixUpdate[\\/]aa[\\/]pc[\\/]ui_icons_hotfix_assets_ui_icon_headicon_f1fa62.*\.bundle$/);
  assert.match(sources[1], /StreamingAssets[\\/]aa[\\/]StandaloneWindows64[\\/]ui_icons_hotfix_assets_ui_icon_item_2c43aa.*\.bundle$/);
  assert.match(sources[2], /HotfixUpdate[\\/]aa[\\/]pc[\\/]ui_icons_hotfix_assets_ui_icon_closeup_be03be.*\.bundle$/);
  for (const {target, key} of jobs) {
    assert.equal(target.preview.sprite, key);
    assert.ok(target.geometry.width > 0 && existsSync(target.preview.image));
  }
});
