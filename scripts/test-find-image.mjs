import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { findImage } from "../tools/find-image.ts";

test("scene searches return an exact ResPath, separate from same-named registered textures", async () => {
  const books = await findImage(undefined, ["books_23"]);
  const book = books.assetMatches.find(r => r.key === "books_23");
  assert.deepEqual(book?.reference, { ResPath: "GameModule/Common/Texture/Library/books:books_23" });
  const phones = (await findImage(undefined, ["phone_1"])).assetMatches.filter(r => r.key === "phone_1");
  assert.ok(phones.some(r => r.reference?.ReferenceType === 1021));
  assert.ok(phones.some(r => r.reference?.ResPath === "GameModule/Chapter03/Texture/phone_1"));
  const rocks = await findImage(undefined, ["石块"]);
  assert.ok(rocks.assetMatches.some(r => r.reference?.ResPath?.includes("stone_type")));
});

test("installed scene searches check actual sub-sprites and do not invent them for other installs",
  { skip: !process.env.DP_OFFLINE_27670744 }, async t => {
    const book = "GameModule/Common/Texture/Library/books:books_23";
    const result = await findImage(process.env.DP_OFFLINE_27670744, ["books_23"]);
    assert.ok(result.assetMatches.some(r => r.reference?.ResPath === book));
    const [empty] = fixture(t);
    register(empty, { ResourceMap: {} });
    assert.equal((await findImage(empty, ["books_23"])).resourceShown, 0);
  });

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "image-search-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return [root, join(root, "DLCUGCProject/Glacier/Project_Depersonal/Assets/Resources/Config")];
}

function register(root, value) {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value } }));
}

test("image search separates original and shipped registrations and verifies local paths", async t => {
  const [root, dlc] = fixture(t);
  const entry = { Key: "YISHENG", Path: "Resources/Texture/portrait", Ext: ".png" };
  register(root, { ResourceMap: { 1001: [entry, entry], 10002: [entry], 1: [entry] } });
  register(dlc, { HeadIconResUnitDatas: [entry, { ...entry, Key: "escape", Path: "Resources/../outside" }] });
  mkdirSync(join(dlc, "../Texture"));
  writeFileSync(join(dlc, "../Texture/portrait.png"), "sample");
  writeFileSync(join(dlc, "../../outside.png"), "outside");
  const result = await findImage(root, ["医生"], new Map([["医", "yi"], ["生", "sheng"]]));
  assert.equal(result.resourceMatches, 2);
  assert.equal(new Set(result.assetMatches.map(m => m.source)).size, 2);
  for (const image of result.assetMatches) {
    assert.equal(image.sourceType, image.source === "InternalConfigure.txt" ? "base_game" : "bundled_project");
    assert.deepEqual(image.reference, { ReferenceType: 1001, Key: entry.Key });
  }
  assert.deepEqual(result.assetMatches.map(m => m.fileAvailable).sort(), [false, true]);
  assert.ok(result.assetMatches.every(m => m.type === 1001 && m.key === entry.Key && m.matchType === "pinyin"));
  assert.equal((await findImage(root, ["escape"])).assetMatches[0].fileAvailable, false);
  assert.equal((await findImage(root, ["portrait"])).resourceMatches, 2);
});

test("image search filters weak matches, caps strong hits and reports unreadable registries", async t => {
  const [root, dlc] = fixture(t);
  const entries = Array.from({length: 25}, (_, i) => ({ Key: "daolu" + i, Path: "Icons/" + i }));
  register(root, { ResourceMap: { 1008: entries } });
  mkdirSync(dlc, { recursive: true });
  writeFileSync(join(dlc, "InternalConfigure.txt"), "{");
  const result = await findImage(root, ["dao"]);
  assert.deepEqual([result.resourceMatches, result.resourceShown, result.assetMatches.length], [25, 20, 20]);
  assert.equal(result.unreadable.length, 1);
  const weak = await findImage(root, ["刀"], new Map([["刀", "dao"]]));
  assert.deepEqual([weak.resourceShown, weak.resourceFilteredCount], [10, 15]);
  assert.equal((await findImage(root, ["zzzzzzz"])).resourceShown, 0);
});
