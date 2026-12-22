import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("API search and members preserve generic arguments, overloads, parameter directions and accessor shape", async t => {
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = mkdtempSync(join(tmpdir(), "dp-signatures-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const framework = "net" + major + ".0";
  const dir = join(cwd, "probe"), fixture = join(cwd, "fixture");
  cpSync(new URL("../tools/api-probe", import.meta.url), dir, { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  mkdirSync(fixture);
  writeFileSync(join(fixture, "Example.csproj"), "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><TargetFramework>" + framework + "</TargetFramework></PropertyGroup></Project>");
  writeFileSync(join(fixture, "Types.cs"), [
    "using System.Collections.Generic; namespace Sample;",
    "public class Panel {",
    " public int Total;",
    " public string Label { get; set; }",
    " public string Caption => Label;",
    " public Dictionary<string,List<T[]>> Convert<T>(ref int count, out T item, in float value) { item=default; return null; }",
    " public void Convert(short[,] values) {}",
    "}",
  ].join("\n"));
  const dotnet = (...args) => execFileSync("dotnet", args, {cwd, encoding:"utf8"});
  dotnet("build",fixture,"-c","Release","-p:RestoreSources="+dir);
  const inspect = (action,target) => execFileSync(process.env.PI_DESKTOP_DOTNET || "dotnet", [join(dir,"api-probe.dll"),
    "--managed",join(fixture,"bin/Release",framework),"--dll","Example","--action",action,...(target ? ["--target",target] : [])], { encoding: "utf8" });

  const { restoreAccessors } = await import("../.pi/lib/property-access.ts");
  async function signatures(action, target) {
    const result = { stdout: inspect(action,target), stderr: '# query-rows [{"kind":"property","signature":"property System.String Sample.Panel.Label"}]' };
    await restoreAccessors(result, ["--action",action,"--dll",join(fixture,"bin/Release",framework,"Example.dll")], join(import.meta.dirname,".."));
    assert.match(result.stderr, /Sample.Panel.Label \{ get; set; \}/);
    return result.stdout;
  }
  const search = await signatures("search",""), members = await signatures("members","Sample.Panel");
  assert.match(search, /  field System.Int32 Sample.Panel.Total/);
  for (const text of [search, members]) {
    assert.match(text, /  property System.String Sample.Panel.Label \{ get; set; \}/);
    assert.match(text, /  property System.String Sample.Panel.Caption \{ get; \}/);
  }
  for (const result of [search, members]) {
    assert.match(result, /System.Collections.Generic.Dictionary<System.String, System.Collections.Generic.List<T\[\]>> (Sample.Panel.)?Convert<T>\(ref System.Int32 count, out T item, in System.Single value\)/);
    assert.match(result, /System.Void (Sample.Panel.)?Convert\(System.Int16\[,] values\)/);
  }
});
