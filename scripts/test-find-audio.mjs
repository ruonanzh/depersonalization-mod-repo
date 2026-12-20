import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findAudio } from "../tools/find-audio.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "audio-search-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function register(root, value) {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value } }));
}

test("audio ranks keys and paths by category with exact ES3 references and pinyin", async t => {
  const root = fixture(t);
  const music = { Key: "YISHENG", Path: "Sound/Audio/BGM/battle" };
  const sound = { Key: "YISHENG", Path: "Sound/Audio/Envir/InsideTrain" };
  register(root, { ResourceMap: { 1: [music, music], 2: [sound], 1001: [music], 3: [music] } });
  const result = await findAudio(root, "music", ["医生"], new Map([["医", "yi"], ["生", "sheng"]]));
  assert.equal(result.resourceShown, 1);
  const [row] = result.assetMatches;
  assert.deepEqual(row.reference, { ReferenceType: 1, Key: music.Key });
  assert.equal(row.sourceType, "base_game");
  assert.equal(row.matchType, "pinyin");
  assert.equal(row.ambiguous, undefined);
  const effects = await findAudio(root, "sound", ["InsideTrain"]);
  assert.deepEqual(effects.assetMatches.map(x => x.reference), [{ ReferenceType: 2, Key: sound.Key }]);
  assert.equal((await findAudio(root, "music", ["InsideTrain"])).resourceShown, 0);
});

test("legacy audio sources preserve conflicts even when only one path matches", async t => {
  const root = fixture(t);
  const config = "Project_Depersonal/Assets/Resources/Config";
  const a = { Key: "爆炸", Path: "Sound/Audio/FX/Boom" };
  const b = { Key: "爆炸", Path: "Resources/Audio/Sound/Ship", Ext: ".mp3" };
  register(root, { SoundResUnitDatas: [a, { ...a, Path: "Sound/Audio/FX/Tool" }] });
  register(join(root, "DLCUGCProject/Example", config), { SoundResUnitDatas: [b] });
  register(join(root, "ExtraUGCProject/3098816861", config), { BgmResUnitDatas: [b] });
  register(join(root, "ExtraUGCProject/9999999999", config), { SoundResUnitDatas: [b] });
  const all = await findAudio(root, "sound", ["爆炸"]);
  assert.equal(all.resourceShown, 3);
  assert.ok(all.assetMatches.every(x => x.ambiguous));
  const one = await findAudio(root, "sound", ["Ship"]);
  assert.equal(one.resourceShown, 1);
  const [row] = one.assetMatches;
  assert.equal(row.ambiguous, true);
  assert.equal(row.sourceType, "bundled_project");
  assert.equal(row.path, b.Path);
  assert.equal(row.ext, b.Ext);
  const track = await findAudio(root, "music", ["爆炸"]);
  assert.equal(track.resourceShown, 1);
  assert.equal(track.assetMatches[0].ambiguous, undefined);
});

test("audio caps ranked results and reports unreadable source files", async t => {
  const root = fixture(t);
  register(root, { ResourceMap: { 1: Array.from({ length: 22 }, (_, i) => ({ Key: "Song" + i, Path: "BGM/" + i })) } });
  register(join(root, "DLCUGCProject/Bad/Project_Depersonal/Assets/Resources/Config"), null);
  const result = await findAudio(root, "music", ["Song"]);
  assert.equal(result.resourceShown, 20);
  assert.equal(result.unreadable.length, 1);
});
