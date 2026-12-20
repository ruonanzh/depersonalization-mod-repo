import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const product = resolve(process.env.PI_DESKTOP_DIR ?? join(root, "../pi-desktop"));
const require = createRequire(join(product, "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
const { validateToolArguments } = await import(pathToFileURL(join(product, "node_modules/@earendil-works/pi-ai/dist/utils/validation.js")));

async function load(name) {
  let tool;
  const mod = await jiti.import(join(root, ".pi/extensions/inspect-game-" + name + ".ts"));
  mod.default({ registerTool: def => { tool = def; } });
  return tool;
}

const data = await load("data"), api = await load("api");
const validate = (tool, args) => validateToolArguments(tool, { name: tool.name, arguments: args });
const execute = (tool, args, cwd) => tool.execute("test", args, undefined, undefined, { cwd });

test("inspect_game_api directs the agent to respect scope and qualify partial results", () => {
  const guidance = api.promptGuidelines.join("\n");
  assert.match(guidance, /one assembly.*exact name.*dll parameter.*Do not broaden/);
  assert.match(guidance, /DLLs checked.*DLLs with matches.*Scope summary/);
  assert.match(guidance, /PARTIAL.*unchecked DLLs.*absent, unique, or safe to reuse/);
});

test("inspect rejects invalid parameters before either data access or argument coercion can hide them", async () => {
  for (const [tool, action, bad] of [
    [data, "ids", [{ limit: 0 }, { limit: 201 }, { limit: 1.2 }, { offset: 2 }, { typeid: 1 }]],
    [api, "search", [{ limit: -1 }, { limit: 2001 }, { limit: 1.2 }, { offset: -1 }, { offset: 1.8 }, { rows: 2 }]],
  ]) {
    for (const extra of bad) {
      const args = { action, ...(tool === data ? { table: "Item" } : {}), ...extra };
      assert.throws(() => validate(tool, args), /Validation failed/, JSON.stringify(args));
      await assert.rejects(execute(tool, args, root), /INVALID_/, JSON.stringify(args));
    }
  }
  for (const dll of [",", "A,", "A, ,B", ",B"]) {
    await assert.rejects(execute(api, { action: "search", dll }, root), /INVALID_API_PARAMETER/);
  }
  for (const action of ["members", "decompile", "il"]) {
    await assert.rejects(execute(api, { action, target: "X", offset: -1 }, root), /INVALID_API_PARAMETER: offset/);
    await assert.rejects(execute(api, { action, offset: 1 }, root), /MISSING_API_TARGET/);
  }
  await assert.rejects(execute(data, { action: "ids", table: "Item", id: "1" }, root), /INVALID_DATA_PARAMETER/);
  assert.equal(validate(api, { action: "strings", offset: 0, limit: 2000 }).limit, 2000);
  assert.equal(validate(data, { action: "tables", limit: 200 }).limit, 200);
});

test("inspect probe handles global pages, assembly identity and CLI validation", async t => {
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "dp-inspect-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "tools/api-probe");
  cpSync(join(root, "tools/api-probe"), dir, { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  cpSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  const gameDir = join(cwd, "Depersonalization");
  const mac = process.platform === "darwin";
  const gameData = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  const managed = join(gameData, "StreamingAssets/HotfixBaseline/pc");
  mkdirSync(managed, { recursive: true });
  mkdirSync(join(gameData, "StreamingAssets/Game"), { recursive: true });
  writeFileSync(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  const probe = join(dir, "bin/Release/net" + major + ".0/api-probe.dll");
  execFileSync("dotnet", ["build", dir, "-c", "Release", "-p:ApiProbeTargetFramework=net" + major + ".0",
    "-p:RestoreSources=" + join(dir, "lib")], { cwd });
  const a = join(managed, "A.dll.bytes"), b = join(managed, "B.dll.bytes");
  for (const path of [a, b, join(managed, "System.Test.dll.bytes")]) cpSync(probe, path);
  const inspect = async args => (await execute(api, { action: "search", target: "ApiProbe", ...args }, cwd)).content[0].text;
  const headers = text => text.split("\n").filter(line => line.startsWith("## "));
  const rows = text => text.split("\n").filter(line => !/^(PASS:|Build:|Source:|#|PARTIAL:|NOTE:|NEXT:|api-probe:)/.test(line));
  function summary(text) {
    assert.doesNotMatch(text, /for the next page|\(offset \d+, showing|output truncated/);
    const pages = text.split("\n").filter(line => line.startsWith("# Page:"));
    assert.equal(pages.length, 1, text.slice(0, 500));
    const match = pages[0].match(/^# Page: returned=(\d+), total=(\d+), offset=(\d+), next_offset=(\d+|none)$/);
    assert.ok(match, pages[0]);
    const [, returned, total, offset, next] = match;
    let displayed = 0;
    for (const header of headers(text)) {
      assert.ok(text.indexOf(pages[0]) < text.indexOf(header));
      const counts = header.match(/ \(dll_total=(\d+), dll_returned=(\d+)\)$/);
      assert.ok(counts, header);
      assert.ok(+counts[1] >= +counts[2] && +counts[2] > 0);
      displayed += +counts[2];
    }
    assert.equal(displayed, +returned);
    return { returned: +returned, total: +total, offset: +offset, next: next === "none" ? null : +next };
  }
  await t.test("canonical paths deduplicate aliases and retain distinct same-name sources", async () => {
    const external = join(cwd, "A.dll.bytes");
    cpSync(probe, external);
    const aliases = ["A", "./A", a.replaceAll("\\", "/"), "A*"];
    assert.equal(headers(await inspect({ dll: aliases.join(",") })).length, 1);
    const separate = headers(await inspect({ dll: "A," + external }));
    assert.equal(separate.length, 2);
    assert.ok(separate.some(header => header.includes(external)), JSON.stringify({ separate, external }));
  });
  await t.test("exact and wildcard DLL names agree across suffix case and lists", async () => {
    for (const dll of ["A.DLL", "A.DLL.BYTES", "A*.DLL", "A*.DLL.BYTES", "a.dll"]) {
      assert.match(await inspect({ dll }), /^PASS:[\s\S]*A\.dll\.bytes/);
    }
    assert.deepEqual(headers(await inspect({ dll: "*,A" })), headers(await inspect({ dll: "*" })));
    assert.match(await inspect({ dll: "A*,Missing" }), /^PARTIAL:[\s\S]*Missing[\s\S]*NEXT:/);
  });
  await t.test("scope separates checked DLLs from hits, even on a one-row page", async () => {
    appendFileSync(b, "\0OnlyInSecond777\0");
    const hit = await inspect({ action: "strings", target: "OnlyInSecond777", limit: 1 });
    assert.match(hit, /# Scope: requested=\*, checked=2, matched=1, failed=0\n# Checked DLLs: A.dll.bytes, B.dll.bytes\n# Matched DLLs: B.dll.bytes\n# Page:/);
    assert.doesNotMatch(hit, /# Failed DLLs:|NOTE:/);
    const one = await inspect({ action: "strings", target: "OnlyInSecond777", dll: "A" });
    assert.match(one, /^PASS:[\s\S]*# Scope: requested=A, checked=1, matched=0, failed=0\n# Checked DLLs: A.dll.bytes\n# Matched DLLs: none/);
    assert.doesNotMatch(one, /B.dll.bytes|Zero matches do not prove/);
    const miss = await inspect({ action: "members", target: "AbsentFixtureValue777", dll: "A" });
    assert.match(miss, /^WARN:[\s\S]*# Scope: requested=A, checked=1, matched=0, failed=0/);
    const exact = await inspect({ action: "members", dll: "A", limit: 1 });
    assert.match(exact, /^PASS:[\s\S]*# Scope: requested=A, checked=1, matched=1, failed=0/);
  });
  await t.test("partial coverage reports failed selectors and unreadable files separately from hits", async () => {
    const broken = join(managed, "Broken.dll.bytes");
    writeFileSync(broken, "broken");
    try {
      const dll = "A,A.dll,Missing,Broken";
      const hit = await inspect({ dll });
      assert.match(hit, /^PARTIAL:[\s\S]*# Scope: requested=A,A.dll,Missing,Broken, checked=1, matched=1, failed=2\n# Checked DLLs: A.dll.bytes\n# Matched DLLs: A.dll.bytes\n# Failed DLLs: Missing, Broken.dll.bytes/);
      assert.match(hit, /NOTE: Results cover only the successfully checked DLLs\.[\s\S]*NEXT:/);
      assert.doesNotMatch(hit, /Zero matches do not prove/);
      const past = await inspect({ dll, offset: 9999 });
      assert.match(past, /matched=1, failed=2[\s\S]*# Page: returned=0, total=[1-9]/);
      assert.doesNotMatch(past, /Zero matches do not prove/);
      const miss = await inspect({ action: "members", dll, target: "AbsentFixtureValue777", limit: 1 });
      assert.match(miss, /^PARTIAL:[\s\S]*matched=0, failed=2[\s\S]*NOTE: Zero matches do not prove that the name is absent or safe to reuse\.[\s\S]*NEXT:/);
    } finally { rmSync(broken); }
  });
  for (const action of ["search", "strings"]) {
    await t.test(action + " pages reconstruct both DLLs without gaps or repeats", async () => {
      const target = action === "strings" ? "ApiProbe" : "ResolveDlls";
      const full = await inspect({ action, target, dll: "A,B" });
      const expected = rows(full);
      assert.equal(headers(full).length, 2, full);
      assert.ok(expected.length >= 2);
      assert.deepEqual(summary(full), { returned: expected.length, total: expected.length, offset: 0, next: null });
      const perDll = expected.length / 2;
      for (const header of headers(full)) assert.ok(header.endsWith("(dll_total=" + perDll + ", dll_returned=" + perDll + ")"));
      const tiny = await inspect({ action, target, dll: "A,B", limit: 1 });
      assert.match(tiny, /checked=2, matched=2, failed=0[\s\S]*# Matched DLLs: A.dll.bytes, B.dll.bytes/);
      assert.deepEqual(rows(tiny), [expected[0]]);
      assert.deepEqual(summary(tiny), { returned: 1, total: expected.length, offset: 0, next: 1 });
      const actual = [];
      for (let offset = 0; offset < expected.length;) {
        const page = await inspect({ action, target, dll: "A,B", limit: 2, offset });
        const records = rows(page);
        assert.equal(records.length, Math.min(2, expected.length - offset), page);
        actual.push(...records);
        const stats = summary(page);
        assert.deepEqual(stats, { returned: records.length, total: expected.length, offset,
          next: actual.length < expected.length ? actual.length : null });
        if (stats.next === null) break;
        offset = stats.next;
      }
      assert.deepEqual(actual, expected);
      const past = await inspect({ action, target, dll: "A,B", offset: 9999 });
      assert.deepEqual(summary(past), { returned: 0, total: expected.length, offset: 9999, next: null });
      assert.equal(headers(past).length, 0);
      const empty = await inspect({ action, target: "AbsentFixtureValue777", dll: "A,B" });
      assert.match(empty, /^PASS:[\s\S]*0 match/);
      assert.deepEqual(summary(empty), { returned: 0, total: 0, offset: 0, next: null });
      const incomplete = await inspect({ action, target: "AbsentFixtureValue777", dll: "A,Missing" });
      assert.match(incomplete, /# Matched DLLs: none\n# Failed DLLs: Missing\nNOTE: Results cover only the successfully checked DLLs\.\nNOTE: Zero matches do not prove that the name is absent or safe to reuse\./);
      assert.match(incomplete, /^PARTIAL:[\s\S]*No matches in 1 successfully inspected DLL[\s\S]*NEXT:/);
      assert.deepEqual(summary(incomplete), { returned: 0, total: 0, offset: 0, next: null });
    });
  }
  await t.test("the UTF-8 cap preserves the cursor and only counts complete rows", async () => {
    const records = Array.from({ length: 400 }, (_, i) => "RowForAudit" + i + "X".repeat(150));
    const file = join(managed, "Large.dll.bytes");
    cpSync(probe, file);
    appendFileSync(file, "\0" + records.join("\0") + "\0");
    const args = { action: "strings", dll: "Large", target: "RowForAudit" };
    const first = await inspect(args);
    const cursor = summary(first).next;
    assert.ok(cursor > 0 && cursor < 400);
    assert.ok(Buffer.byteLength(first) <= 50 * 1024);
    assert.equal(rows(first).length, cursor);
    const second = await inspect({ ...args, offset: cursor });
    assert.deepEqual(summary(first), { returned: cursor, total: 400, offset: 0, next: cursor });
    assert.deepEqual(summary(second), { returned: 400 - cursor, total: 400, offset: cursor, next: null });
    assert.deepEqual([...rows(first), ...rows(second)], records);
    const partial = await inspect({ ...args, dll: "Large,Missing" });
    assert.match(partial, /^PARTIAL:[\s\S]*Missing[\s\S]*# Page:[\s\S]*NEXT:/);
    assert.deepEqual(summary(partial), { returned: rows(partial).length, total: 400, offset: 0, next: rows(partial).length });
    assert.ok(Buffer.byteLength(partial) <= 50 * 1024);
    const missing = Array.from({ length: 90 }, (_, i) => "MissingForScope" + i);
    const many = await inspect({ ...args, dll: ["Large", ...missing].join(",") });
    assert.match(many, /# Scope: requested=Large,.*\.\.\., checked=1, matched=1, failed=90/);
    assert.match(many, /# Failed DLLs: MissingForScope0, .*\.\.\.\nNOTE:/);
    assert.equal(summary(many).next, rows(many).length);
    assert.ok(Buffer.byteLength(many) <= 50 * 1024);
  });
  const records = Array.from({ length: 2100 }, (_, i) => "ShortMatch" + i);
  appendFileSync(a, "\0" + records.slice(0, 260).join("\0") + "\0");
  appendFileSync(b, "\0" + records.slice(260).join("\0") + "\0");
  const args = { action: "strings", dll: "A,B", target: "ShortMatch" };
  for (const [limit, offset] of [[5, 259], [200, 160], [500, 0], [600, 0]]) {
    await t.test("strings counts " + limit + " matches across two DLL headers", async () => {
      const page = await inspect({ ...args, limit, offset });
      assert.equal(headers(page).length, 2);
      assert.deepEqual(summary(page), { returned: limit, total: records.length, offset, next: offset + limit });
      assert.deepEqual(rows(page), records.slice(offset, offset + limit));
    });
  }
  await t.test("physical line budget advances only by visible matches", async () => {
    const first = await inspect({ ...args, limit: 2000 });
    const cursor = summary(first).next;
    assert.ok(cursor > 600 && cursor < 2000);
    assert.ok(first.split("\n").length <= 2000);
    assert.equal(rows(first).length, cursor);
    const last = await inspect({ ...args, limit: 2000, offset: cursor });
    assert.deepEqual(summary(last), { returned: records.length - cursor, total: records.length, offset: cursor, next: null });
    assert.deepEqual([...rows(first), ...rows(last)], records);
  });
  await t.test("members returns body lines with its own cursor, independent of match pagination", async () => {
    const request = { action: "members", dll: "A", limit: 1 };
    const first = await inspect(request);
    assert.match(first, /# Page: returned=1, total=\d+, offset=0, next_offset=1\n## [^\n]+\n[^\n]+\nNext page: offset=1\.$/);
    const second = await inspect({ ...request, offset: 1 });
    assert.match(second, /# Page: returned=1, total=\d+, offset=1, next_offset=2/);
    assert.notEqual(first.split("\n").at(-2), second.split("\n").at(-2));
  });
  await t.test("standalone CLI rejects invalid ranges and empty DLL tokens", () => {
    const basic = execFileSync("dotnet", [probe, "--managed", managed, "--action", "search", "--dll", "A", "--target", "ApiProbe"], { encoding: "utf8" });
    assert.doesNotMatch(basic, /# Scope:|# Checked DLLs:|# Matched DLLs:/);
    for (const args of [["--limit", "0"], ["--offset", "-1"], ["--limit", "1.5"], ["--dll", "A,"]]) {
      assert.throws(() => execFileSync("dotnet", [probe, "--managed", managed, "--action", "search", "--dll", "A", ...args],
        { stdio: "pipe" }), error => error.status === 2);
    }
  });
});
