import assert from "node:assert/strict";
import test from "node:test";
import { AssetRank, assetKeywords, filterRankedAssets, normalizeAssetName, rankAssetMatch, scoreAssetName } from "../.pi/lib/asset-search.ts";

test("ranked assets keep every score of 50 or more and only fill the first page with weaker hits", () => {
  for (const [strong, weak, expected] of [
    [0, 0, 0], [0, 4, 4], [0, 30, 10], [6, 30, 10], [9, 1, 10],
    [10, 50, 10], [11, 1, 11], [15, 61, 15], [25, 0, 25],
  ]) {
    const ranked = Array.from({ length: strong + weak }, (_, id) => {
      const rank = new AssetRank();
      rank.score = id < strong ? 50 : 49;
      return { id, rank };
    });
    const prefix = ranked.slice(0, expected);
    const { kept, filteredCount } = filterRankedAssets(ranked);
    assert.deepEqual(kept, prefix);
    assert.equal(filteredCount, strong + weak - expected);
    assert.equal(ranked.length, strong + weak);
  }
});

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

const table = new Map([["医","YI"],["生","SHENG"],["刀","DAO"],["螺","LUO"],["丝","SI"],["移","YI"],["声","SHENG"]]);

test("pinyin matches in both directions and respects single-character tiers", () => {
  for (const [term, key, score, spelling] of [
    ["医生","YISHENG",88,"yisheng"], ["医生","YiSheng",88,"yisheng"],
    ["医生","yi_sheng",88,"yisheng"], ["医生","Model_YiSheng_01",85,"yisheng"],
    ["医生","xiaopuyisheng",75,"yisheng"], ["医生","移声",88,"yisheng"],
    ["YISHENG","医生",88,"yisheng"], ["yi_sheng","医生",88,"yisheng"],
    ["刀","dao",70,"dao"], ["刀","weapon_dao_01",65,"dao"], ["刀","daolu",40,"dao"],
    ["dao","刀",70,"dao"], ["dao","螺丝刀",40,"dao"], ["LUOSIDAO","螺丝刀",88,"luosidao"],
  ]) {
    const result = rankAssetMatch(assetKeywords([term,term], table), { key }).result();
    assert.deepEqual(result,{score,matchedFields:["key"],matchedKeywords:[normalizeAssetName(term)],
      matchType:"pinyin",matchedPinyin:spelling},term+" / "+key);
  }
});

test("pinyin leaves literal winners, IDs, unknown characters and missing tables intact", () => {
  const terms = assetKeywords(["医生"], table);
  const rank = rankAssetMatch(terms, { key: "yisheng" });
  rank.add(terms, { name:"医生" });
  assert.equal(rank.score,100);
  assert.ok(!("matchType" in rank.result()));
  assert.equal(rankAssetMatch(terms,{id:"yisheng"}).score,0);
  assert.equal(rankAssetMatch(assetKeywords(["医生"]),{name:"YISHENG"}).score,0);
  assert.equal(rankAssetMatch(assetKeywords(["医师"],table),{name:"YI"}).score,0);
  assert.equal(rankAssetMatch(assetKeywords(["1002"],table),{id:1003}).score,0);
  assert.equal(rankAssetMatch(assetKeywords(["sheng"],table),{name:"医生"}).score,40);
  assert.equal(rankAssetMatch(assetKeywords(["eng"],table),{name:"医生"}).score,0);
  assert.equal(rankAssetMatch(terms,{name:"YiShengZi"}).score,85);
});
