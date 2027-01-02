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
  assert.match(limited, /next_offset: 2/);
  const resumed = await run({ query: "Key", limit: 2, offset: 2, context: 0 });
  assert.match(resumed, /ID: 10[\s\S]*ID: MOD_Data/);
  assert.doesNotMatch(resumed, /next_offset|ID: 2/);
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
  assert.ok(out.includes("next_offset: " + shown));
  const resumed = await run({ query: "needle", context: 0, limit: 1, offset: shown });
  assert.ok(resumed.includes("> " + (shown + 1) + " |"));
  assert.ok(out.includes("Showing " + shown + " matching lines"));
  assert.match(out, /NOTE: Long lines/);
  assert.match(out, /next_offset: /);
});

test("oversized first context keeps the hit, its path and nearby lines on each page", async t => {
  const { run, put } = fixture(t);
  const padding = Array(80).fill("图".repeat(460));
  put("Item/1.txt", JSON.stringify({ before: padding, first: { Key: 1 }, between: padding, second: { Key: 2 } }, null, 2));
  for (const [offset, name] of ["first", "second"].entries()) {
    const out = await run({ field: "Key", context: 80, offset });
    assert.ok(/^> \d+ \| +"Key": \d\n +Path: /m.test(out));
    assert.ok(out.includes("Path: $." + name + ".Key"));
    assert.ok(out.includes('"' + name + '": {'));
    assert.equal(out.includes("next_offset: 1"), offset === 0);
    assert.ok(Buffer.byteLength(out) <= 50 * 1024);
    assert.ok(!out.includes("output truncated"));
  }
});

test("overlapping long lines retain every displayed match within the byte budget", async t => {
  const { run, put } = fixture(t);
  put("Item/1.txt", ("a".repeat(800) + "needle" + "图".repeat(600) + "\n").repeat(160));
  const out = await run({ query: "needle", context: 2, limit: 150 });
  assert.ok(Buffer.byteLength(out) <= 50 * 1024);
  assert.ok(out.includes("Showing " + out.match(/^> .*needle/gm).length + " matching lines"));
  assert.match(out, /next_offset: /);
});

test("paths follow their own lines through merged context and do not count toward limit", async t => {
  const { run, put } = fixture(t);
  put("Item/1.txt", [
    '{"Data": {',
    '  "First": {"Key":1},',
    '  "Second": [{"Key":2},{"Key":3}],',
    '  "Key":4,',
    '  "Other": {"Key":5}',
    '}}',
  ].join("\n"));
  const out = await run({ field: "Key", context: 2, limit: 3 });
  assert.match(out, /Showing 3 matching lines in 1 file/);
  assert.deepEqual(out.split("\n").filter(row => /^(>| +Path:)/.test(row)).map(row => row.trim()), [
    '> 2 |   "First": {"Key":1},',
    'Path: $.Data.First.Key',
    '> 3 |   "Second": [{"Key":2},{"Key":3}],',
    'Path: $.Data.Second[0].Key',
    'Path: $.Data.Second[1].Key',
    '> 4 |   "Key":4,',
    'Path: $.Data.Key',
  ]);
  assert.match(out, /next_offset: /);
  assert.doesNotMatch(out, /Path: .*Other/);
  const raw = await run({ query: "Second", context: 0 });
  assert.match(raw, /> 3 .*\n +Path: \$\.Data\.Second$/);
});

test("unparseable raw matches have no guessed path and keep PASS", async t => {
  const { run, put } = fixture(t);
  put("Item/1.txt", '{"Key":broken');
  assert.match(await run({ query: "Key" }), /^PASS:[\s\S]+> 1 .*\n +Path: unavailable$/);
});

test("the output budget includes long paths without dropping the last displayed path", async t => {
  const { run, put } = fixture(t);
  const parent = "长".repeat(240);
  put("Item/1.txt", JSON.stringify({ [parent]: Array.from({ length: 150 }, () => ({ Key: 1 })) }, null, 2));
  const out = await run({ field: "Key", context: 0, limit: 150 });
  const shown = out.match(/^> /gm).length;
  assert.ok(shown < 150);
  assert.equal(out.match(/Path: .*\.Key$/gm).length, shown);
  assert.ok(out.includes("Showing " + shown + " matching lines"));
  assert.ok(Buffer.byteLength(out) <= 50 * 1024);
  assert.match(out, /next_offset: /);
});

test("resource keys keep modern curly content and accept legacy delimiters", async t => {
  const { put, game } = fixture(t);
  const { resourceKeys } = await jiti.import("./native-data.ts");
  const keys = text => {
    put("Item/1.txt", text);
    return resourceKeys(join(game, "Item/1.txt"));
  };
  assert.deepEqual(keys('{"Key":"蓝“宝石”","Note":"“Key”:“fake”","Key":"B"}'),
    {keys:["蓝“宝石”","B"], complete:true});
  assert.deepEqual(keys('{"Key":"first",“Key”:“second”,“Key”:“first”}'),
    {keys:["first","second"], complete:true});
  assert.deepEqual(keys('{“Key”:“first”,“Key”:“broken'), {keys:["first"], complete:false});
});
