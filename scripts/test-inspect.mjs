import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  const guidance = readFileSync(join(root, ".pi/skills/game-inspector/SKILL.md"), "utf8").replace(/\s+/g, " ");
  assert.match(guidance, /one assembly.*exact .*dll.*every query/);
  assert.match(guidance, /reflection.*missing assemblies.*assemblies the query actually read/);
  assert.match(guidance, /PARTIAL.*absence, uniqueness or safe name reuse/);
});

test("inspect rejects invalid parameters before either data access or argument coercion can hide them", async () => {
  for (const [tool, action, bad] of [
    [data, "ids", [{ limit: 0 }, { limit: 201 }, { limit: 1.2 }, { offset: -1 }, { offset: 1.2 }, { typeid: 1 }]],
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
  await assert.rejects(execute(data, { action: "ids", table: "Item", offset: 2 }, root), /INVALID_DATA_PARAMETER: offset/);
  const search = { action: "search", source: "mod", file: "Game/Item/1.txt", field: "_ES3Ref", value: "7052420821697660083", offset: 2 };
  assert.deepEqual(validate(data, search), search);
  assert.equal(validate(api, { action: "strings", offset: 0, limit: 2000 }).limit, 2000);
  assert.equal(validate(data, { action: "tables", limit: 200 }).limit, 200);
});

test("inspect probe handles per-assembly pages, identity and partial coverage", async t => {
  const runtime = process.env.PI_DESKTOP_DOTNET || "dotnet";
  const revision = "vendor/csharp-game-inspector/revision.json";
  const probe = join(root, "tools/api-probe/api-probe.dll");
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
  const a = join(managed, "A.dll.bytes"), b = join(managed, "B.dll.bytes");
  for (const path of [a, b, join(managed, "System.Test.dll.bytes")]) cpSync(probe, path);
  cpSync(join(root, revision), join(cwd, revision));
  const inspect = async args => {
    const result = await execute(api, { action: "search", target: "ApiProbe", ...args }, cwd);
    const text = result.content[0].text;
    const v = result.structuredContent;
    assert.ok(Buffer.byteLength(text) <= 49152);
    assert.ok(text.startsWith(v.status + ":"), text.slice(0, 200));
    if (v.page || v.pages) {
      const pages = v.pages ?? [v.page];
      assert.deepEqual([...text.matchAll(/^# Page: (.+)$/gm)].map(m => JSON.parse(m[1])), pages);
      assert.equal(pages.reduce((sum, p) => sum + p.returned, 0), v.rows.length);
    }
    return v;
  };
  await t.test("canonical paths deduplicate aliases and block external assemblies", async () => {
    const external = join(cwd, "A.dll.bytes");
    cpSync(probe, external);
    const aliases = ["A", a.replaceAll("\\", "/"), "A*"];
    assert.deepEqual((await inspect({ dll: aliases.join(",") })).scanned, ["A"]);
    assert.equal((await inspect({ dll: external })).status, "FAIL");
    for (const dll of ["A.DLL", "A.DLL.BYTES", "A*.DLL", "A*.DLL.BYTES", "a.dll"]) {
      assert.deepEqual((await inspect({ dll })).scanned, ["A"]);
    }
    assert.deepEqual((await inspect({ dll: "*,A" })).scanned, (await inspect({ dll: "*" })).scanned);
    assert.equal((await inspect({ dll: "A*,Missing" })).status, "PARTIAL");
  });
  await t.test("scope separates checked DLLs from hits on a one-row page", async () => {
    appendFileSync(b, "\0OnlyInSecond777\0");
    const args = { action: "strings", target: "OnlyInSecond777", limit: 1 };
    const hit = await inspect(args);
    assert.deepEqual(hit.scanned, ["A", "B"]);
    assert.deepEqual(hit.rows.map(row => row.dll), ["B"]);
    const one = await inspect({ ...args, dll: "A" });
    assert.deepEqual(one.scanned, ["A"]);
    assert.equal(one.rows.length, 0);
    assert.equal((await inspect({ action: "members", target: "AbsentFixtureValue777", dll: "A" })).status, "WARN");
  });
  await t.test("partial coverage reports missing and unreadable DLLs separately", async () => {
    const broken = join(managed, "Broken.dll.bytes");
    writeFileSync(broken, "broken");
    try {
      const dll = "A,A.dll,Missing,Broken";
      for (const extra of [{}, { offset: 9999 }, { action: "members", target: "AbsentFixtureValue777" }]) {
        const hit = await inspect({ dll, ...extra });
        assert.equal(hit.status, "PARTIAL");
        assert.deepEqual(hit.scanned, ["A"]);
        assert.match(hit.failures.join(" "), /Missing/);
        assert.match(hit.failures.join(" "), /Broken/);
        assert.match(hit.message, /NEXT:/);
      }
    } finally { rmSync(broken); }
  });
  for (const action of ["search", "strings"]) {
    await t.test(action + " pages reconstruct both DLLs without gaps or repeats", async () => {
      const first = await inspect({ action, dll: "A,B", limit: 1 });
      assert.deepEqual(first.pages.map(p => p.returned), [1, 0]);
      assert.equal(first.pages[1].next_offset, 0);
      for (const page of first.pages) {
        const dll = page.dll;
        const expected = await inspect({ action, dll });
        const rows = first.rows.filter(row => row.dll === dll);
        for (let offset = page.next_offset; offset !== null;) {
          const next = await inspect({ action, dll, limit: 5, offset });
          assert.ok(next.page.next_offset === null || next.page.next_offset > offset);
          rows.push(...next.rows);
          offset = next.page.next_offset;
        }
        assert.deepEqual(rows, expected.rows);
      }
      const past = await inspect({ action, dll: "A,B", offset: 9999 });
      assert.equal(past.rows.length, 0);
      const empty = await inspect({ action, target: "AbsentFixtureValue777", dll: "A,B" });
      assert.equal(empty.status, "PASS");
      assert.equal(empty.rows.length, 0);
      const incomplete = await inspect({ action, target: "AbsentFixtureValue777", dll: "A,Missing" });
      assert.equal(incomplete.status, "PARTIAL");
      assert.equal(incomplete.rows.length, 0);
      assert.match(incomplete.message, /NEXT:/);
    });
  }
  await t.test("the UTF-8 cap preserves the cursor and counts complete rows", async () => {
    const records = Array.from({ length: 400 }, (_, i) => "RowForAudit" + i + "X".repeat(150));
    const file = join(managed, "Large.dll.bytes");
    cpSync(probe, file);
    appendFileSync(file, "\0" + records.join("\0") + "\0");
    const args = { action: "strings", dll: "Large", target: "RowForAudit" };
    const first = await inspect(args);
    const cursor = first.page.next_offset;
    assert.ok(cursor > 0 && cursor < 400);
    const second = await inspect({ ...args, offset: cursor });
    assert.equal(second.page.next_offset, null);
    assert.deepEqual([...first.rows, ...second.rows].map(row => row.value), records);
    for (const count of [1, 90]) {
      const missing = Array.from({ length: count }, (_, i) => "MissingForScope" + i);
      const partial = await inspect({ ...args, dll: ["Large", ...missing].join(",") });
      assert.equal(partial.status, "PARTIAL");
      assert.equal(partial.page.next_offset, partial.rows.length);
      assert.equal(partial.failures.length, count);
    }
  });
  const records = Array.from({ length: 2100 }, (_, i) => "ShortMatch" + i);
  appendFileSync(a, "\0" + records.slice(0, 260).join("\0") + "\0");
  appendFileSync(b, "\0" + records.slice(260).join("\0") + "\0");
  for (const [limit, offset] of [[5, 259], [200, 160], [500, 0], [600, 0], [2000, 0]]) {
    await t.test("strings counts " + limit + " matches across two DLLs", async () => {
      const page = await inspect({ action: "strings", dll: "A,B", target: "ShortMatch", limit, offset });
      assert.equal(page.rows.length, limit);
      for (const p of page.pages) {
        const source = p.dll === "A" ? records.slice(0, 260) : records.slice(260);
        assert.deepEqual(page.rows.filter(row => row.dll === p.dll).map(row => row.value), source.slice(offset, offset + p.returned));
        assert.equal(p.next_offset, offset + p.returned < source.length ? offset + p.returned : null);
      }
    });
  }
  await t.test("members returns body lines with its own cursor", async () => {
    const request = { action: "members", dll: "A", limit: 1 };
    const first = await inspect(request);
    assert.equal(first.page.next_offset, 1);
    const second = await inspect({ ...request, offset: first.page.next_offset });
    assert.equal(second.page.next_offset, 2);
    assert.notDeepEqual(first.rows, second.rows);
  });
  await t.test("probe CLI reads the standard DLL view directly", () => {
    const basic = execFileSync(runtime, [probe, "--managed", dir, "--action", "search", "--dll", "api-probe", "--target", "ApiProbe"], { encoding: "utf8" });
    assert.match(basic, /TYPE +ApiProbe/);
  });
});
