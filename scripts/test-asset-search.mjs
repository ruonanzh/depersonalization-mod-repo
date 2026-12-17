import assert from "node:assert/strict";
import test from "node:test";
import { AssetRank, assetKeywords, normalizeAssetName, rankAssetMatch, scoreAssetName } from "../.pi/lib/asset-search.ts";

test("asset names normalize width, separators, camel case and case", () => {
  assert.equal(normalizeAssetName("ＩｃｏｎItem－Key_12"), "icon item key 12");
  assert.deepEqual(assetKeywords(["RedFox", "RED FOX", "red_fox", "---"]), ["red fox"]);
});

test("scores keep literal hits above English guesses and reject weak overlaps", () => {
  for (const [query, name, score] of [
    ["医生","医生",100], ["医生","夏普医生",95], ["刀","螺丝刀",95], ["医生","医院",0],
    ["lamp","desk lamp",99], ["lamp","lamps",90], ["lamp","lamppost",80],
    ["lamp","xxlampxx",70], ["lamp","headlamp",60], ["lamp","lump",55],
    ["vending","vendign",35], ["telephone","trashcan",0], ["1002","1003",0],
    ["", "lamp", 0], ["a".repeat(1000),"a".repeat(999)+"b",0],
  ]) assert.equal(scoreAssetName(query,name), score, query+" / "+name);
});

test("ranking counts each normalized keyword once and compares score, coverage, then sum", () => {
  const terms = assetKeywords(["医生", "刀", "医生"]);
  const a = rankAssetMatch(terms, { name: "医生" });
  a.add(terms, { object: "医生" });
  assert.equal(a.total,100);
  const b = rankAssetMatch(terms, { name: "医生" });
  b.add(terms, { description: "刀" }, 0.4);
  const c = rankAssetMatch(terms, { name: "医生", key: "小刀" });
  const d = rankAssetMatch(terms, { name: "医生和刀" });
  assert.deepEqual([a,b,c,d].sort(AssetRank.compare), [c,b,a,d]);
  assert.deepEqual(b.result(), {score:100, matchedFields:["name","description"], matchedKeywords:["医生","刀"]});
});
