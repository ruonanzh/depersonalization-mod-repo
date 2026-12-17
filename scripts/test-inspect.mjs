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
  await assert.rejects(execute(api, { action: "members", target: "X", offset: 1 }, root), /INVALID_API_PARAMETER/);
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
  const rows = text => text.split("\n").filter(line => !/^(PASS:|Build:|Source:|## |\.\.\.|PARTIAL:|NEXT:|api-probe:)/.test(line));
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
  for (const action of ["search", "strings"]) {
    await t.test(action + " pages reconstruct both DLLs without gaps or repeats", async () => {
      const target = action === "strings" ? "ApiProbe" : "ResolveDlls";
      const full = await inspect({ action, target, dll: "A,B" });
      const expected = rows(full);
      assert.equal(headers(full).length, 2, full);
      assert.ok(expected.length >= 2);
      const tiny = await inspect({ action, target, dll: "A,B", limit: 1 });
      assert.ok(tiny.includes(expected[0]));
      assert.match(tiny, /--offset 1 for the next page/);
      const actual = [];
      for (let offset = 0; offset < expected.length;) {
        const page = await inspect({ action, target, dll: "A,B", limit: 2, offset });
        const records = rows(page);
        assert.ok(records.length > 0, page);
        actual.push(...records);
        offset += records.length;
        const next = page.match(/--offset (\d+) for the next page/);
        if (offset < expected.length) assert.equal(Number(next?.[1]), offset, page);
        else assert.equal(next, null);
      }
      assert.deepEqual(actual, expected);
      assert.match(await inspect({ action, target, dll: "A,B", offset: 9999 }), /offset 9999, showing 0/);
    });
  }
  await t.test("the UTF-8 cap preserves the cursor and only counts complete rows", async () => {
    const records = Array.from({ length: 400 }, (_, i) => "RowForAudit" + i + "X".repeat(150));
    const file = join(managed, "Large.dll.bytes");
    cpSync(probe, file);
    appendFileSync(file, "\0" + records.join("\0") + "\0");
    const args = { action: "strings", dll: "Large", target: "RowForAudit" };
    const first = await inspect(args);
    const cursor = Number(first.match(/--offset (\d+) for the next page/)?.[1]);
    assert.ok(cursor > 0 && cursor < 400);
    assert.ok(Buffer.byteLength(first) <= 50 * 1024);
    assert.equal(rows(first).length, cursor);
    const second = await inspect({ ...args, offset: cursor });
    assert.deepEqual([...rows(first), ...rows(second)], records);
    const partial = await inspect({ ...args, dll: "Large,Missing" });
    assert.match(partial, /^PARTIAL:[\s\S]*--offset \d+ for the next page[\s\S]*NEXT:/);
    assert.ok(Buffer.byteLength(partial) <= 50 * 1024);
  });
  await t.test("standalone CLI rejects invalid ranges and empty DLL tokens", () => {
    for (const args of [["--limit", "0"], ["--offset", "-1"], ["--limit", "1.5"], ["--dll", "A,"]]) {
      assert.throws(() => execFileSync("dotnet", [probe, "--managed", managed, "--action", "search", "--dll", "A", ...args],
        { stdio: "pipe" }), error => error.status === 2);
    }
  });
});
