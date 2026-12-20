import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("API search and members preserve generic arguments, overloads, parameter directions and accessor shape", t => {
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
  for (const project of [dir, fixture])
    dotnet("build",project,"-c","Release","-p:ApiProbeTargetFramework="+framework,"-p:RestoreSources="+join(dir,"lib"));
  const inspect = (action,target) => dotnet(join(dir,"bin/Release",framework,"api-probe.dll"),
    "--managed",join(fixture,"bin/Release",framework),"--dll","Example","--action",action,...(target ? ["--target",target] : []));
  const search = inspect("search",""), members = inspect("members","Sample.Panel");
  assert.match(search, /FIELD System.Int32 Sample.Panel.Total/);
  assert.match(search, /PROPERTY System.String Sample.Panel.Label \{ get; set; \}/);
  assert.match(search, /PROPERTY System.String Sample.Panel.Caption \{ get; \}/);
  for (const result of [search, members]) {
    assert.match(result, /System.Collections.Generic.Dictionary<System.String, System.Collections.Generic.List<T\[\]>> (Sample.Panel.)?Convert<T>\(ref System.Int32 count, out T item, in System.Single value\)/);
    assert.match(result, /System.Void (Sample.Panel.)?Convert\(System.Int16\[,] values\)/);
  }
});
