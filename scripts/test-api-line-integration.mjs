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

test("inspect_game_api returns complete body lines across the extension and probe", async t => {
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = mkdtempSync(join(tmpdir(), "dp-api-pages-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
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
  const dir = join(cwd, "fixture"), tfm = "net" + major + ".0";
  mkdirSync(dir);
  writeFileSync(join(dir, "Demo.csproj"), `<Project Sdk="Microsoft.NET.Sdk">
    <PropertyGroup><TargetFramework>${tfm}</TargetFramework></PropertyGroup></Project>`);
  const names = Array.from({ length: 200 }, (_, i) => "字段".repeat(50) + i);
  const statements = Array.from({ length: 2100 }, (_, i) => "Log(" + i + ");");
  writeFileSync(join(dir, "Demo.cs"), `
    public class Demo {
      public void Run(string name) {}
      public void Run(int count) {}
      static void Log(int i) {}
      public void Long() { ${statements.join("\n")} }
      public string Huge() => "${"字".repeat(18000)}";
    }
    public class Wide { public int ${names.join(",")}; }`);
  execFileSync("dotnet", ["build", dir, "-c", "Release", "-p:NuGetAudit=false"], { cwd });
  for (const dll of ["First", "Second"])
    cpSync(join(dir, "bin/Release", tfm, "Demo.dll"), join(managed, dll + ".dll.bytes"));
  let tool;
  (await jiti.import(join(root, ".pi/extensions/inspect-game-api.ts"))).default({ registerTool(def) { tool = def; } });
  const manifest = "vendor/csharp-game-inspector/revision.json";
  cpSync(join(root, manifest), join(cwd, manifest));
  const inspect = args => tool.execute("pages", { dll: "First", target: "Demo", ...args }, undefined, undefined, { cwd });

  async function pages(args) {
    const lines = [];
    for (let page = 0; page < 12; page++) {
      const offset = lines.length;
      const result = await inspect({ ...args, offset });
      const text = result.content[0].text, data = result.structuredContent;
      assert.ok(Buffer.byteLength(text) <= 49152);
      assert.doesNotMatch(text, /output truncated|more lines truncated/);
      if (args.dll?.includes("Missing")) {
        assert.match(text, /^PARTIAL:[\s\S]*Missing[\s\S]*\nNEXT:/);
      } else assert.match(text, /^PASS:/);
      const cursors = data.pages ?? [data.page];
      assert.deepEqual([...text.matchAll(/^# Page: (.+)$/gm)].map(m => JSON.parse(m[1])), cursors);
      assert.equal(cursors.length, 1);
      const cursor = cursors[0];
      assert.equal(cursor.offset, offset);
      const body = data.rows ? data.rows.map(r => r.signature) : data.text.split("\n");
      assert.equal(body.length, cursor.returned);
      assert.ok(cursor.returned > 0 && cursor.returned <= (args.limit ?? 2000));
      lines.push(...body.map(line => line?.trimEnd()));
      if (cursor.next_offset === null) return lines;
      assert.equal(cursor.next_offset, lines.length);
    }
    assert.fail("page sequence did not terminate");
  }

  await t.test("byte cap preserves every multibyte field under partial coverage", async () => {
    const lines = await pages({ action: "members", target: "Wide", dll: "First,Missing" });
    assert.deepEqual(lines.filter(s => s?.includes("字段")).map(s => s.trim().split(".").at(-1)), names);
  });
  await t.test("line cap does not lose the end of a long method", async () => {
    const lines = await pages({ action: "decompile", member: "Long" });
    assert.deepEqual(lines.map(s => s.trim()).filter(s => s.startsWith("Log(")), statements);
  });
  await t.test("one oversized body row fails instead of repeating the cursor", async () => {
    const args = { action: "decompile", member: "Huge" };
    const first = await inspect(args);
    const next = first.structuredContent.page.next_offset;
    assert.ok(next > 0);
    await assert.rejects(inspect({ ...args, offset: next }), /A single body line exceeds the output limit/);
  });
  await t.test("ambiguous declarations require a DLL and both overloads remain readable", async () => {
    const args = { action: "il", member: "Run" };
    const one = await pages(args);
    assert.equal(one.filter(s => s.trim().startsWith(".method")).length, 2);
    const both = await inspect({ ...args, dll: "First,Second" });
    assert.equal(both.structuredContent.status, "WARN");
    assert.match(both.content[0].text, /Multiple assemblies[\s\S]*First.dll[\s\S]*Second.dll[\s\S]*Specify dll/);
    assert.deepEqual(await pages({ ...args, dll: "Second", limit: 10 }), one);
    assert.match((await inspect({ action: "il", member: "Absent", offset: 0 })).content[0].text, /Absent/);
  });
});
