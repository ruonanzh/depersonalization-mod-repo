import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(import.meta.dirname, "../../../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url);

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-table-search-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const game = join(root, "Game");
  mkdirSync(join(game, "Item"), { recursive: true });
  return {
    game,
    put: (name, text) => writeFileSync(join(game, name), text),
    async run(options) {
      const { searchGameData } = await jiti.import("./search-game-data.ts");
      return (await searchGameData(root, options)).content[0].text;
    },
  };
}

test("table search merges context, preserves indentation and orders numeric IDs and standalone tables", async t => {
  const { run, put, game } = fixture(t);
  put("Item/10.txt", '{"Key":"a"}');
  put("Item/2.txt", '{\r\n  "Key":0,\r\n  "Other":false,\r\n  "Key":1\r\n}');
  put("MOD_Data.txt", '{"Key":null}');
  const out = await run({ field: "Key", context: 1 });
  assert.match(out, /^PASS: Showing 4 matching lines in 3 files\./);
  assert.ok(out.includes("Source: " + join(game, "Item", "2.txt")));
  assert.ok(out.indexOf("ID: 2") < out.indexOf("ID: 10"));
  assert.equal(out.match(/"Other"/g).length, 1);
  assert.ok(out.includes('> 2 |   "Key":0,'));
  assert.ok(out.includes('> 4 |   "Key":1'));
  assert.match(out, /Table: MOD_Data.txt\nID: MOD_Data/);
  const limited = await run({ query: "Key", limit: 2, context: 0 });
  assert.match(limited, /2 matching lines in 1 file\./);
  assert.match(limited, /NOTE: More matching lines/);
  assert.doesNotMatch(limited, /Other|10.txt/);
});

test("bad records distinguish incomplete coverage, failed search and raw text access", async t => {
  const { run, put, game } = fixture(t);
  put("Item/1.txt", '{"Key": null}');
  put("Item/2.txt", '{"Key":');
  const out = await run({ field: "Key", value: null });
  assert.match(out, /^PARTIAL: Showing 1 matching line in 1 file\./);
  assert.ok(out.includes("Unreadable: " + join(game, "Item", "2.txt")));
  assert.match(out, /Value: null/);
  assert.match(await run({ field: "Absent" }), /^PARTIAL: No matches[\s\S]+NEXT:/);
  assert.match(await run({ field: "Key", table: "Item", id: "2" }), /^FAIL:[\s\S]+NEXT:/);
  assert.match(await run({ query: "key" }), /^PASS: Showing 2/);
});

test("byte budget counts only displayed matching lines and preserves a late match", async t => {
  const { run, put } = fixture(t);
  put("Item/1.txt", ("图".repeat(5000) + "needle\n").repeat(200));
  const out = await run({ query: "needle", context: 0, limit: 200 });
  assert.ok(Buffer.byteLength(out) <= 50 * 1024);
  const shown = out.match(/^> .*needle/gm).length;
  assert.ok(shown > 0 && shown < 200);
  assert.ok(out.includes("Showing " + shown + " matching lines"));
  assert.match(out, /NOTE: Long lines/);
  assert.match(out, /NOTE: More matching lines/);
});

test("overlapping long lines retain every displayed match within the byte budget", async t => {
  const { run, put } = fixture(t);
  put("Item/1.txt", ("a".repeat(800) + "needle" + "图".repeat(600) + "\n").repeat(160));
  const out = await run({ query: "needle", context: 2, limit: 150 });
  assert.ok(Buffer.byteLength(out) <= 50 * 1024);
  assert.ok(out.includes("Showing " + out.match(/^> .*needle/gm).length + " matching lines"));
  assert.match(out, /NOTE: More matching lines/);
});
