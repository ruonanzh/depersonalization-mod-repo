import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, {
  moduleCache: false, fsCache: false, alias: { typebox: require.resolve("typebox") },
});

test("API search and members preserve generic arguments, overloads, parameter directions and accessor shape", async t => {
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = mkdtempSync(join(tmpdir(), "dp-signatures-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const previous = process.env.DECOMPILED_ROOT;
  process.env.DECOMPILED_ROOT = join(cwd, "cache");
  t.after(() => {
    if (previous === undefined) delete process.env.DECOMPILED_ROOT;
    else process.env.DECOMPILED_ROOT = previous;
  });
  const gameDir = join(cwd, "game");
  const mac = process.platform === "darwin";
  const data = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  const managed = join(data, "StreamingAssets/HotfixBaseline/pc");
  mkdirSync(join(data, "StreamingAssets/Game"), { recursive: true });
  mkdirSync(managed, { recursive: true });
  writeFileSync(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  cpSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  cpSync(join(root, "tools/api-probe"), join(cwd, "tools/api-probe"), {
    recursive: true, filter: file => !/[\\/](bin|obj)$/.test(file),
  });
  const framework = "net" + major + ".0";
  const fixture = join(cwd, "fixture");
  const manifest = "vendor/csharp-game-inspector/revision.json";
  cpSync(join(root, manifest), join(cwd, manifest));
  mkdirSync(fixture);
  writeFileSync(join(fixture, "Example.csproj"), "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><TargetFramework>" + framework + "</TargetFramework></PropertyGroup></Project>");
  writeFileSync(join(fixture, "Types.cs"), [
    "using System.Collections.Generic; namespace Sample;",
    "public class Panel {",
    " public int Total;",
    " public string Label { get; set; }",
    " public string Caption => Label;",
    " public int Value { get; init; }",
    " public int Hidden { private get; set; }",
    " public int Locked { get; private set; }",
    " public int Limited { get; protected init; }",
    " public int Local { internal get; set; }",
    " public int Narrow { get; private protected set; }",
    " public int Wide { protected internal get; set; }",
    " public int Write { set {} }",
    " public int this[int i] { get => i; protected set {} }",
    " public Dictionary<string,List<T[]>> Convert<T>(ref int count, out T item, in float value) { item=default; return null; }",
    " public void Convert(short[,] values) {}",
    "}",
    "public class Dashboard { public class Panel {} }",
  ].join("\n"));
  execFileSync("dotnet", ["build", fixture, "-c", "Release", "-p:RestoreSources=" + fixture], { cwd });
  cpSync(join(fixture, "bin/Release", framework, "Example.dll"), join(managed, "Example.dll.bytes"));
  let api;
  (await jiti.import(join(root, ".pi/extensions/inspect-game-api.ts"))).default({ registerTool(def) { api = def; } });
  const expected = [
    "property System.String Sample.Panel.Label { get; set; }",
    "property System.String Sample.Panel.Caption { get; }",
    "property System.Int32 Sample.Panel.Value { get; init; }",
    "property System.Int32 Sample.Panel.Hidden { private get; set; }",
    "property System.Int32 Sample.Panel.Locked { get; private set; }",
    "property System.Int32 Sample.Panel.Limited { get; protected init; }",
    "property System.Int32 Sample.Panel.Local { internal get; set; }",
    "property System.Int32 Sample.Panel.Narrow { get; private protected set; }",
    "property System.Int32 Sample.Panel.Wide { protected internal get; set; }",
    "property System.Int32 Sample.Panel.Write { set; }",
    "indexer System.Int32 Sample.Panel.Item[System.Int32 i] { get; protected set; }",
  ].sort();
  for (const query of [{ action: "search" }, { action: "members", target: "Sample.Panel" }]) {
    const response = await api.execute("signature", { ...query, dll: "Example" }, undefined, undefined, { cwd });
    const result = response.content[0].text;
    assert.equal(response.structuredContent.status, "PASS", result);
    if (query.action === "search") {
      const types = response.structuredContent.rows.filter(row => row.kind === "type");
      const textLines = result.split(/\r?\n/);
      for (const fullName of ["Sample.Panel", "Sample.Dashboard.Panel"]) {
        const type = types.find(row => row.type === fullName);
        assert.ok(type, fullName);
        assert.equal(type.name, "Panel", fullName);
        assert.ok(textLines.includes("TYPE  " + fullName), fullName);
      }
    }
    const rows = response.structuredContent.rows.filter(r => ["property", "indexer"].includes(r.kind));
    const lines = result.split(/\r?\n/).map(s => s.trim()).filter(s => /^(property|indexer) /.test(s));
    assert.deepEqual(lines, rows.map(r => r.signature));
    assert.deepEqual(lines.sort(), expected);
    assert.match(result, /field System.Int32 Sample.Panel.Total/);
    assert.match(result, /System.Collections.Generic.Dictionary<System.String, System.Collections.Generic.List<T\[\]>> (Sample.Panel.)?Convert<T>\(ref System.Int32 count, out T item, in System.Single value\)/);
    assert.match(result, /System.Void (Sample.Panel.)?Convert\(System.Int16\[,] values\)/);
  }
});
