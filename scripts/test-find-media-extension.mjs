import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
const extension = await jiti.import(join(root, ".pi/extensions/find-game-asset.ts"));
let api;
extension.default({ registerTool: def => { api = def; } });

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-media-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const gameDir = join(cwd, "game");
  const mac = process.platform === "darwin";
  const data = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  const put = (file, obj) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, obj ? JSON.stringify(obj) : "");
  };
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  put(join(cwd, ".gamer-agent.local.json"), { gameDir });
  put(join(data, "Managed/Assembly-CSharp.dll"));
  put(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"));
  const assets = join(data, "StreamingAssets");
  put(join(assets, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: { ResourceMap: {
    1: [{ Key: "menu", Path: "BGM/menu" }],
    2: [{ Key: "bell", Path: "FX/bell" }, { Key: "bell", Path: "UI/bell" }],
  } } } });
  put(join(assets, "SpineAnims/Male/Male.json"), { animations: { Idle: {} } });
  put(join(assets, "Game/ExtraAnim/test.txt"), { Data: { value: { EffectName: "smoke" } } });
  return async (kind, keyword) => {
    const result = await api.execute("media", { kind, installed:true, keywords: [keyword] }, undefined, undefined, { cwd });
    assert.equal(result.content.length, 1);
    assert.match(result.content[0].text, /^PASS:/);
    return result.structuredContent;
  };
}

test("find_game_asset exposes audio categories and explains animation searches", () => {
  const kind = api.parameters.properties.kind;
  for (const name of ["music", "sound"]) assert.ok(kind.anyOf.some(x => x.const === name), name);
  assert.match(kind.description, /animation covers animation records and Spine clips/);
  assert.match(api.description, /music, sound effects, animations/);
  assert.match(api.promptGuidelines.join(" "), /Use find_game_asset music or sound/);
});

test("audio searches return typed references, conditional guidance and collision warnings", async t => {
  const query = fixture(t);
  const music = await query("music", "menu");
  assert.deepEqual(music.assetMatches[0].reference, { ReferenceType: 1, Key: "menu" });
  assert.match(music.text, /Use ReferenceType 1 .*Check AudioRes first/);
  assert.doesNotMatch(music.text, /Multiple resources|PlaySoundOption/);
  const sound = await query("sound", "bell");
  assert.equal(sound.resourceShown, 2);
  assert.deepEqual(sound.assetMatches[0].reference, { ReferenceType: 2, Key: "bell" });
  assert.match(sound.text, /NOTE: Multiple resources use the same ReferenceType and Key/);
  assert.match(sound.text, /Use ReferenceType 2 .*PlaySoundOption.Data.AudioReference/);
  assert.equal(sound.text.match(/original registered resource/g)?.length, 1);
  assert.doesNotMatch(sound.text, /Try another name/);
  assert.doesNotMatch((await query("sound", "absent")).text, /Multiple resources/);
});

test("complete empty searches suggest verified alternatives without asking the player", async t => {
  const query = fixture(t);
  for (const kind of ["sound", "magic", "room"]) {
    const result = await query(kind, "absent");
    assert.match(result.text, /NEXT: Try another name or resource key.*suggest a verified alternative/);
    assert.doesNotMatch(result.text, /ask the player/i);
  }
});

test("Spine guidance applies to clips but not unrelated animation records", async t => {
  const query = fixture(t);
  assert.match((await query("animation", "Idle")).text, /Match SpineAnimConfigName .*SpineAnimationList/);
  assert.doesNotMatch((await query("animation", "smoke")).text, /Match SpineAnimConfigName/);
});
