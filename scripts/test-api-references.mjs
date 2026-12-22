import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createRequire } from "node:module";
import { resolveRuntime } from "../.pi/lib/dotnet.ts";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test("references analyzes fixture assemblies without executing them", async t => {
  if (!resolveRuntime(root)) return t.skip("requires .NET Runtime 10+");
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "dp-references-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const tfm = "net" + major + ".0";
  const gameDir = join(cwd, "Depersonalization");
  const data = join(gameDir, "Depersonalization-Release_Data");
  const managed = join(data, "Managed");
  const assets = join(data, "StreamingAssets");
  mkdirSync(managed, { recursive: true });
  mkdirSync(join(assets, "Game"), { recursive: true });
  writeFileSync(join(gameDir, "Depersonalization-Release.exe"), "");
  writeFileSync(join(managed, "Assembly-CSharp.dll"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({gameDir}));
  cpSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  cpSync(join(root, "vendor/csharp-game-inspector/revision.json"), join(cwd, "vendor/csharp-game-inspector/revision.json"));
  cpSync(join(root, "tools/api-probe"), join(cwd, "tools/api-probe"), { recursive:true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? join(root, "../pi-desktop"), "package.json"));
  const jiti = require("jiti").createJiti(import.meta.url, { alias: { typebox: require.resolve("typebox") } });
  const extension = await jiti.import(join(root, ".pi/extensions/inspect-game-api.ts"));
  let tool;
  extension.default({ registerTool(definition) { tool = definition; } });
  function fixture(name, source, refs = "") {
    const dir = join(cwd, name);
    mkdirSync(dir);
    writeFileSync(join(dir, name + ".csproj"), `<Project Sdk="Microsoft.NET.Sdk">
      <PropertyGroup><TargetFramework>${tfm}</TargetFramework></PropertyGroup>
      <ItemGroup>${refs}</ItemGroup></Project>`);
    writeFileSync(join(dir, "Types.cs"), source);
  }
  fixture("Library", `
    namespace Sample;
    public class Duplicate { public int Value; }
    public class Box<T> { public T Value; }
    public class Target {
      public int Counter;
      public int Frequent;
      public int Unused;
      public static int Iteration;
      public int Level {get;set;}
      public static void Run(int arg) {}
      public static void Run(string arg) {}
      public int InternalRead() => Counter;
    }`);
  fixture("Client", `
    using System;
    using System.Threading.Tasks;
    namespace Sample;
    public class Duplicate { public int Value; }
    public class Impostor { public int Counter; public static void Run(int arg) {} }
    public class Consumer {
      public int Unbox(Box<int> box) => box.Value;
      public void Twice(Target t) { t.Counter = 1; t.Counter = 2; }
      public int Many(Target target, int value) {
        ${"target.Frequent = value; ".repeat(17)}
        return value;
      }
      public int Read(Target t) => t.Counter;
      public ref int ByRef(Target t) => ref t.Counter;
      public void Other(Impostor t) { t.Counter = 5; Impostor.Run(0); }
      public void Calls() { Target.Run(10); Target.Run("hello"); }
      public Action<int> Capture() => Target.Run;
      public Target Make() => new Target();
      public int Change(Target t) => ++t.Level;
      public System.Collections.Generic.IEnumerable<int> Iterate() { yield return Target.Iteration; }
      public void Update() => Target.Iteration = 9;
      public Func<int> Lambda() => () => Target.Iteration;
      public async Task Later(Target t) { await Task.Yield(); t.Counter = 3; }
    }`, '<ProjectReference Include="../Library/Library.csproj" />');
  {
    const project = join(cwd, "Client");
    const build = spawnSync("dotnet", ["build", project, "-c", "Release", "-p:RestoreSources=" + cwd,
      "-p:NuGetAudit=false", "-v:q"], { cwd, encoding: "utf8" });
    assert.equal(build.status, 0, build.stdout + build.stderr);
  }
  for (const name of ["Library", "Client"])
    cpSync(join(cwd, "Client/bin/Release", tfm, name + ".dll"), join(managed, name + ".dll"));
  async function run(member, options = {}) {
    const args = { action:"references", member, target:"Sample.Target", dll:"Client", targetDll:"Library", ...options };
    if (!args.targetDll) delete args.targetDll;
    const result = await tool.execute("test", args, undefined, undefined, { cwd });
    const value = result.structuredContent;
    const text = result.content[0].text;
    assert.ok(value, text);
    if (value.page) assert.deepEqual(value.page, JSON.parse(text.match(/^# Page: (.*)$/m)[1]));
    return { ...value, text };
  }
  await t.test("caller signatures and all 17 ordered IL offsets for one group", async () => {
    const { rows, page } = await run("Frequent", { limit:1 });
    assert.equal(rows[0].caller, "System.Int32 Sample.Consumer.Many(Sample.Target target, System.Int32 value)");
    assert.equal(rows[0].kind, "WRITE");
    assert.equal(page.returned, 1);
    assert.equal(page.sites_returned, 17);
    const positions = rows[0].ilOffsets;
    assert.equal(positions.length, 17);
    assert.deepEqual(positions, [...new Set(positions)].sort((a,b) => a-b));
  });
  await t.test("generic declaring types accept the name shown by search", async () => {
    assert.match((await run("Value", { target:"Sample.Box", access:"read" })).text, /READ .*Consumer\.Unbox/);
  });
  await t.test("cross-assembly field accesses are classified and grouped by caller", async () => {
    const { text, rows } = await run("Counter");
    assert.match(text, /READ .*Consumer\.Read/);
    assert.match(text, /ADDRESS .*Consumer\.ByRef/);
    assert.match(text, /WRITE .*Later/);
    assert.doesNotMatch(text, /Consumer\.Other|InternalRead/);
    assert.deepEqual([...new Set(rows.map(r => r.dll))], ["Client"]);
    const write = await run("Counter", { access:"write" });
    assert.equal(write.page.returned, 2);
    assert.equal(write.page.sites_returned, 3);
    assert.doesNotMatch(write.text, /Consumer\.Read|ByRef/);
    const one = await run("Counter", { access:"write", limit:1 });
    const next = await run("Counter", { access:"write", offset:one.page.next_offset });
    assert.deepEqual([...one.rows,...next.rows], write.rows);
    assert.equal(write.rows.find(row => row.caller.includes("Twice")).ilOffsets.length, 2);
    assert.match((await run("Counter", { access:"address" })).text, /ADDRESS .*ByRef/);
  });
  await t.test("overloads, delegates, constructors and properties", async () => {
    const calls = await run("Run", { access:"call" });
    assert.equal(calls.rows.filter(row => row.caller.includes("Consumer.Calls")).length, 2);
    assert.doesNotMatch(calls.text, /Consumer\.Other|Capture/);
    assert.match((await run("Run", { access:"method_ref" })).text, /METHOD_REF .*Capture/);
    assert.match((await run(".ctor", { access:"call" })).text, /NEW .*Make/);
    assert.match((await run("Level", { access:"read" })).text, /READ .*Change/);
    assert.match((await run("Level", { access:"write" })).text, /WRITE .*Change/);
  });
  await t.test("global cursor covers multiple assemblies once", async () => {
    const args = { dll:"Library,Client", targetDll:null, access:"read" };
    const all = await run("Counter", args);
    assert.equal(all.page.total, 2);
    assert.deepEqual((await run("Counter", { ...args, limit:2 })).rows, all.rows);
    const first = await run("Counter", { ...args, limit:1 });
    assert.equal(first.page.next_offset, 1);
    const next = await run("Counter", { ...args, limit:1, offset:first.page.next_offset });
    assert.equal(next.page.next_offset, null);
    assert.deepEqual([...first.rows,...next.rows], all.rows);
    assert.notEqual(first.text.includes("InternalRead"), next.text.includes("InternalRead"));
  });
  await t.test("static fields are found inside iterators and generated lambdas", async () => {
    const {text} = await run("Iteration");
    assert.match(text, /READ .*Iterate/);
    assert.match(text, /READ .*Lambda/);
    assert.match(text, /WRITE .*Update/);
  });
  await t.test("ambiguity, invalid arguments, missing member, zero references and incomplete coverage differ", async () => {
    const duplicate = { dll:"Library,Client", target:"Sample.Duplicate", targetDll:null };
    assert.equal((await run("Value", duplicate)).status, "WARN");
    assert.equal((await run("Value", { ...duplicate, targetDll:"Library" })).page.returned, 0);
    const unused = await run("Unused");
    assert.match(unused.text, /Zero static references/);
    assert.equal(unused.page.sites_returned, 0);
    assert.equal((await run("NoSuchMember")).status, "WARN");
    await assert.rejects(run(undefined), /MISSING_API_MEMBER/);
    for (const args of [{access:"call"}, {access:"oops"}, {targetDll:"*"}])
      await assert.rejects(run("Counter", args), /INVALID_/);
    writeFileSync(join(managed, "Broken.dll"), "invalid");
    const partial = await run("Counter", { dll:"Client,Broken" });
    assert.equal(partial.status, "PARTIAL");
    assert.match(partial.text, /WRITE .*Twice/);
    assert.match(partial.text, /Broken/);
  });
  await t.test("hotfix baselines support exact target and caller DLL names", async () => {
    const hotfix = join(assets, "HotfixBaseline/pc");
    mkdirSync(hotfix, {recursive:true});
    for (const name of ["Library", "Client"])
      cpSync(join(managed, name + ".dll"), join(hotfix, name + ".dll.bytes"));
    const result = await run("Counter", { dll:"Client.dll.bytes", targetDll:"Library.dll.bytes" });
    assert.match(result.text, /WRITE .*Twice/);
    assert.equal(result.rows[0].dll, "Client");
    assert.ok(result.text.includes(hotfix));
  });
});
