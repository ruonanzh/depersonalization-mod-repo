import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { loadPinyinTable, loadSearchPinyinTable, PINYIN_TABLE_ENV, toPinYin } from "../.pi/lib/pinyin.ts";
import { parsePinyinResource } from "../.pi/lib/pinyin-resource.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "pinyin-loader-"));
  const original = process.env[PINYIN_TABLE_ENV];
  const table = join(root, "table.txt");
  process.env[PINYIN_TABLE_ENV] = table;
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    if (original === undefined) delete process.env[PINYIN_TABLE_ENV];
    else process.env[PINYIN_TABLE_ENV] = original;
  });
  const resources = join(root, "il2cpp_data", "Resources");
  const dir = join(root, "StreamingAssets", "HotfixBaseline", "pc");
  mkdirSync(dir, { recursive: true });
  mkdirSync(resources, { recursive: true });
  return { root, table, dir, dat: join(resources, "PinYinConverterCore.dll-resources.dat") };
}

test("a DLL-bound Mono table remains usable only for its own installation", async t => {
  const { root, table, dir, dat } = fixture(t);
  const dll = Buffer.from("fixture");
  writeFileSync(join(root, "PinYinConverterCore.dll"), dll);
  writeFileSync(table, "sha256=" + createHash("sha256").update(dll).digest("hex") + "\nbytes=7\nYI:医\nSHENG:生\n");
  assert.equal(toPinYin(loadSearchPinyinTable(root), "医生"), "YISHENG");
  writeFileSync(dat, Buffer.alloc(12));
  assert.equal(loadSearchPinyinTable(dir), undefined);
  assert.equal((await loadPinyinTable(dir)).ok, false);
  writeFileSync(join(root, "PinYinConverterCore.dll"), "changes");
  assert.equal(loadSearchPinyinTable(root), undefined);
});

const assets = process.env.DP_OFFLINE_27502592;
test("image worker finds a pinyin homophone without a local table or runtime", { skip: !assets }, async t => {
  const { dir, dat } = fixture(t);
  copyFileSync(join(assets, "../il2cpp_data/Resources/PinYinConverterCore.dll-resources.dat"), dat);
  const worker = new Worker(new URL("../tools/find-game-asset-worker.ts", import.meta.url), {
    workerData: { assets, managedDir: dir, kind: "image", keywords: ["医生"] },
  });
  t.after(() => worker.terminate());
  const [result] = await once(worker, "message");
  assert.ok(result.assetMatches.some(m => m.key === "icon_battleSkill_yisheng" && m.matchType === "pinyin"));
});

test("installed dictionary supplies search independently of folder rules", { skip: !assets }, async t => {
  const { dir, dat } = fixture(t);
  const installed = join(assets, "HotfixBaseline", "pc");
  const state = await loadPinyinTable(installed);
  assert.equal(state.ok, true, state.message);
  assert.equal(toPinYin(state.first, "医生丒"), "YISHENGU4E12");
  copyFileSync(state.path, dat);
  writeFileSync(join(dir, "Project.Scripts.Runtime.dll.bytes"), "unknown runtime");
  assert.equal(toPinYin(loadSearchPinyinTable(dir), "医生刀"), "YISHENGDAO");
  assert.equal((await loadPinyinTable(dir)).ok, false);
  const changed = readFileSync(dat);
  const yi = changed.indexOf("YI1\0\0\0\0");
  assert.ok(yi > 0);
  changed.write("XI1", yi);
  assert.equal(parsePinyinResource(changed).get("医"), "XI");
  writeFileSync(dat, changed);
  assert.equal(toPinYin(loadSearchPinyinTable(dir), "医生"), "XISHENG");
  assert.equal((await loadPinyinTable(dir)).ok, false);
  writeFileSync(dat, Buffer.alloc(8));
  assert.equal(loadSearchPinyinTable(dir), undefined);
});

const local = process.env.DP_OFFLINE_PINYIN_TABLE;
test("local search fallback accepts updated readings and rejects incomplete tables", { skip: !local }, async t => {
  const { dir, table, dat } = fixture(t);
  const text = readFileSync(local, "utf8");
  writeFileSync(table, text);
  assert.equal(toPinYin(loadSearchPinyinTable(dir), "医生"), "YISHENG");
  writeFileSync(dat, "corrupt resource");
  assert.equal(toPinYin(loadSearchPinyinTable(dir), "医生"), "YISHENG");
  assert.equal((await loadPinyinTable(dir)).ok, false);
  writeFileSync(table, text.replace(/^YI:/m, "XI:"));
  assert.equal(toPinYin(loadSearchPinyinTable(dir), "医生"), "XISHENG");
  writeFileSync(table, text.replace(/^YI:.*$/m, ""));
  assert.equal(loadSearchPinyinTable(dir), undefined);
});
