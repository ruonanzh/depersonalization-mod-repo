import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { pinyinTable, toPinYin } from "../.pi/lib/pinyin.ts";
import { parsePinyinResource } from "../.pi/lib/pinyin-resource.ts";

test("search and paths share first readings, preserving non-Chinese keys and mixed suffixes", () => {
  const table = pinyinTable();
  assert.equal(table.size, 0x9fbb - 0x4e00 + 1);
  assert.equal(toPinYin("逆转召唤"), "NIZHUAISHAOHUAN");
  assert.equal(toPinYin("博物馆"), "BOWUGUAN");
  assert.equal(toPinYin("远航之国2"), "YUANHANGZHIGUO2");
  assert.equal(toPinYin("医生_A-2 "), "YISHENG_A-2");
  assert.equal(toPinYin("A医生"), "A医生");
  assert.equal(toPinYin(" 医生"), " 医生");
  assert.equal(toPinYin("丒夜"), "U4E12YE");
  assert.equal(table.get("丒"), "U4E12");
});

test("base and MDJX module and room paths match the recorded keys", () => {
  for (const name of ["base", "MDJX"]) {
    const source = new URL("../editors/candidates/" + name + ".json", import.meta.url);
    const { modules } = JSON.parse(readFileSync(source, "utf8"));
    for (const [folder, entry] of Object.entries(modules)) {
      if (entry.key) assert.equal(toPinYin(entry.key), folder, entry.key);
      for (const room of entry.rooms) {
        if (room.key) assert.equal(toPinYin(room.key) + ".txt", room.file, room.key);
      }
    }
  }
});

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS ?? process.env.DP_OFFLINE_27502592;
test("bundled readings match the game resource", { skip: !assets }, () => {
  const source = parsePinyinResource(readFileSync(join(assets, "../il2cpp_data/Resources/PinYinConverterCore.dll-resources.dat")));
  assert.equal(source.size, 20538);
  for (const [ch, syllable] of source) assert.equal(toPinYin(ch), syllable, ch);
});

test("image worker finds a pinyin homophone without a local table or runtime", { skip: !assets }, async t => {
  const worker = new Worker(new URL("../tools/find-game-asset-worker.ts", import.meta.url), {
    workerData: { assets, kind: "image", keywords: ["医生"] },
  });
  t.after(() => worker.terminate());
  const [result] = await once(worker, "message");
  assert.ok(result.assetMatches.some(m => m.key === "icon_battleSkill_yisheng" && m.matchType === "pinyin"));
});
