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
  const inspect = async args => (await tool.execute("pages", { dll: "First", target: "Demo", ...args },
    undefined, undefined, { cwd })).content[0].text.replaceAll("\r\n", "\n");

  async function pages(args) {
    const lines = [];
    for (let page = 0; page < 12; page++) {
      const offset = lines.length;
      const text = await inspect({ ...args, offset });
      assert.ok(Buffer.byteLength(text) <= 51200 && text.split("\n").length <= 2000);
      assert.doesNotMatch(text, /output truncated|more lines truncated/);
      if (args.dll?.includes("Missing")) {
        assert.match(text, /^PARTIAL:[\s\S]*# Failed DLLs: .*Missing[\s\S]*\nNEXT:/);
      } else assert.match(text, /^PASS:/);
      const summary = text.match(/^# Page: returned=(\d+), total=(\d+), offset=(\d+), next_offset=(\d+|none)$/m);
      assert.ok(summary, text.slice(0, 500));
      const [, returned, total, start, next] = summary;
      assert.equal(+start, offset);
      const headers = [...text.matchAll(/^## (\w+)\.dll\.bytes /gm)].map(match => match[1]);
      assert.deepEqual(headers, args.dll === "First,Second" ? (offset ? ["Second"] : ["First", "Second"]) : ["First"]);
      const body = text.slice(text.indexOf("## ")).split("\n").filter(s => !/^(## |NEXT:|Next page:)/.test(s));
      assert.equal(body.length, +returned);
      assert.ok(+returned > 0 && +returned <= (args.limit ?? 2000));
      lines.push(...body);
      if (next === "none") {
        assert.equal(lines.length, +total);
        assert.doesNotMatch(text, /^Next page:/m);
        return lines;
      }
      assert.equal(+next, lines.length);
      assert.ok(text.includes("\nNext page: offset=" + next + "."));
    }
    assert.fail("page sequence did not terminate");
  }

  await t.test("byte cap preserves every multibyte field under partial coverage", async () => {
    const lines = await pages({ action: "members", target: "Wide", dll: "First,Missing" });
    assert.deepEqual(lines.filter(s => s.includes("字段")).map(s => s.trim().split(" ").at(-1)), names);
  });
  await t.test("line cap does not lose the end of a long method", async () => {
    const lines = await pages({ action: "decompile", member: "Long" });
    assert.deepEqual(lines.map(s => s.trim()).filter(s => s.startsWith("Log(")), statements);
  });
  await t.test("one oversized body row fails instead of repeating the cursor", async () => {
    const args = { action: "decompile", member: "Huge" };
    const first = await inspect(args);
    const next = first.match(/^Next page: offset=(\d+)\.$/m);
    assert.ok(next && +next[1] > 0);
    await assert.rejects(inspect({ ...args, offset: +next[1] }), /A single body line exceeds the output limit/);
  });
  await t.test("multiple DLLs page across both overloads and keep missing members distinct", async () => {
    const args = { action: "il", member: "Run" };
    const one = await pages(args);
    assert.equal(one.filter(s => s.trim().startsWith(".method")).length, 2);
    const both = await pages({ ...args, dll: "First,Second", limit: one.length + 1 });
    assert.deepEqual(both, [...one, ...one]);
    assert.match(await inspect({ action: "il", member: "Absent", offset: 0 }), /^WARN:[\s\S]*Absent/);
  });
});
