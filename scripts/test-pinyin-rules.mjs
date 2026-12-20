import assert from "node:assert/strict";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifiedPinyinRules } from "../.pi/lib/pinyin-rules.ts";
import { readerBuild } from "../.pi/lib/game-build.ts";

const assets = process.env.DP_OFFLINE_27502592;
test("unreadable conversion rules cannot verify paths", async () => {
  assert.equal(await verifiedPinyinRules(join(import.meta.dirname, "missing/HotfixBaseline/pc")), false);
});

test("unrelated assembly changes preserve conversion checks, modified conversion does not", { skip: !assets }, async t => {
  const root = mkdtempSync(join(tmpdir(), "pinyin-rules-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "HotfixBaseline/pc");
  mkdirSync(dir, { recursive: true });
  const name = "Project.Scripts.Runtime.dll.bytes";
  const dll = join(dir, name);
  copyFileSync(join(assets, "HotfixBaseline/pc", name), dll);
  appendFileSync(dll, Buffer.alloc(16));
  assert.equal(readerBuild(dir), "unverified");
  assert.equal(await verifiedPinyinRules(dir), true);
  const bytes = readFileSync(dll);
  const pos = bytes.indexOf(Buffer.from("U{0:X4}", "utf16le"));
  assert.ok(pos >= 0);
  bytes[pos] = 86;
  writeFileSync(dll, bytes);
  assert.equal(await verifiedPinyinRules(dir), false);
});
