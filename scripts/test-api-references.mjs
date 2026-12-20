import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test("references analyzes fixture assemblies without executing them", async t => {
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "dp-references-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const tfm = "net" + major + ".0";
  const probeDir = join(cwd, "probe"), managed = join(cwd, "Managed");
  cpSync(join(root, "tools/api-probe"), probeDir, { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  mkdirSync(managed);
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
  for (const project of [probeDir, join(cwd, "Client")]) {
    const build = spawnSync("dotnet", ["build", project, "-c", "Release", "-p:ApiProbeTargetFramework=" + tfm,
      "-p:NuGetAudit=false", "-v:q"], { cwd, encoding: "utf8" });
    assert.equal(build.status, 0, build.stdout + build.stderr);
  }
  for (const name of ["Library", "Client"])
    cpSync(join(cwd, "Client/bin/Release", tfm, name + ".dll"), join(managed, name + ".dll"));
  const probe = join(probeDir, "bin/Release", tfm, "api-probe.dll");
  function run(member, { target = "Sample.Target", dll = "Client", targetDll = "Library", access, extra = [], code = 0 } = {}) {
    const args = [probe, "--managed", managed, "--dll", dll, "--action", "references",
      "--target", target, "--result-codes", "detailed", ...extra];
    if (member) args.push("--member", member);
    if (targetDll) args.push("--target-dll", targetDll);
    if (access) args.push("--access", access);
    const res = spawnSync("dotnet", args, { cwd, encoding: "utf8" });
    const text = res.stdout + res.stderr;
    assert.equal(res.status, code, text);
    return text;
  }

  await t.test("caller signatures include return type and parameter names in declaration order", () => {
    assert.match(run("Frequent"), /WRITE System\.Int32 Sample\.Consumer\.Many\(Sample\.Target target, System\.Int32 value\) count=17 /);
  });
  await t.test("one group reports all 17 distinct IL positions in order", () => {
    const text = run("Frequent", { extra: ["--limit", "1"] });
    assert.match(text, /groups_returned=1, sites_returned=17 /);
    const positions = text.match(/IL_[0-9A-F]+/g);
    assert.equal(positions.length, 17, text);
    assert.deepEqual(positions, [...new Set(positions)].sort());
    assert.match(text, /count=17 IL_[0-9A-F]+(?:,IL_[0-9A-F]+){16} -> /);
  });
  await t.test("generic declaring types accept the full name shown by search", () => {
    assert.match(run("Value", { target:"Sample.Box", access:"read" }), /READ .*Consumer\.Unbox/);
  });
  await t.test("cross-assembly field accesses are classified and grouped by caller", () => {
    const text = run("Counter");
    assert.match(text, /READ .*Consumer\.Read/);
    assert.match(text, /WRITE .*Consumer\.Twice.*count=2.*IL_\w+.*IL_\w+/);
    assert.match(text, /ADDRESS .*Consumer\.ByRef/);
    assert.match(text, /WRITE .*Later/);
    assert.doesNotMatch(text, /Consumer\.Other|InternalRead/);
    assert.match(text, /requested=Client, checked=1, matched=1, failed=0/);
    const write = run("Counter", { access: "write" });
    assert.match(write, /# References: groups_returned=2, sites_returned=3 \(sum of count on this page\)/);
    const one = run("Counter", { access:"write", extra:["--limit","1"] });
    assert.match(one, /groups_returned=1, sites_returned=2 /);
    assert.match(one, /^## [^\r\n]+dll_returned=1\)\r?\nWRITE .*Twice/m);
    assert.match(run("Counter", { access:"write", extra:["--offset","1"] }), /groups_returned=1, sites_returned=1 /);
    assert.match(run("Unused"), /groups_returned=0, sites_returned=0 /);
    assert.match(write, /WRITE .*Twice/);
    assert.doesNotMatch(write, /Consumer\.Read|ByRef/);
    assert.match(run("Counter", { access: "address" }), /ADDRESS .*ByRef/);
  });
  await t.test("overloads, delegates, constructors and properties", () => {
    const calls = run("Run", { access: "call" });
    assert.equal(calls.split("\n").filter(line => /CALL .*Consumer\.Calls/.test(line)).length, 2, calls);
    assert.doesNotMatch(calls, /Consumer\.Other|Capture/);
    assert.match(run("Run", { access: "method_ref" }), /METHOD_REF .*Capture/);
    assert.match(run(".ctor", { access: "call" }), /NEW .*Make/);
    assert.match(run("Level", { access: "read" }), /READ .*Change/);
    assert.match(run("Level", { access: "write" }), /WRITE .*Change/);
  });
  await t.test("global cursor covers multiple assemblies once", () => {
    const args = { dll: "Library,Client", targetDll: null, access: "read" };
    const all = run("Counter", args);
    assert.match(all, /returned=2, total=2, offset=0, next_offset=none/);
    assert.equal(run("Counter", { ...args, extra: ["--limit", "2"] }), all);
    const first = run("Counter", { ...args, extra: ["--limit", "1"] });
    assert.match(first, /returned=1, total=2, offset=0, next_offset=1/);
    const next = run("Counter", { ...args, extra: ["--limit", "1", "--offset", "1"] });
    assert.match(next, /returned=1, total=2, offset=1, next_offset=none/);
    assert.notEqual(first.includes("InternalRead"), next.includes("InternalRead"));
  });
  await t.test("static fields are found inside iterators and generated lambdas", () => {
    const text = run("Iteration");
    assert.match(text, /READ .*Iterate/);
    assert.match(text, /READ .*Lambda/);
    assert.match(text, /WRITE .*Update/);
  });
  await t.test("ambiguity, invalid arguments, missing member, zero references and incomplete coverage differ", () => {
    const duplicate = { dll: "Library,Client", target: "Sample.Duplicate", targetDll: null };
    assert.match(run("Value", { ...duplicate, code: 6 }), /multiple assemblies/);
    assert.match(run("Value", { ...duplicate, targetDll: "Library" }), /returned=0/);
    assert.match(run("Unused"), /Zero static references/);
    assert.match(run("NoSuchMember", { code: 3 }), /Target member not found/);
    run(null, { code: 2 });
    run("Counter", { access: "call", code: 2 });
    run("Counter", { access: "oops", code: 2 });
    run("Counter", { targetDll: "*", code: 2 });
    writeFileSync(join(managed, "Broken.dll"), "invalid");
    const partial = run("Counter", { dll: "Client,Broken", code: 5 });
    assert.match(partial, /WRITE .*Twice/);
    assert.match(partial, /failed=1/);
    assert.match(partial, /Broken/);
  });
  await t.test("hotfix baselines support exact target and caller DLL names", () => {
    for (const name of ["Library", "Client"]) {
      const file = join(managed, name + ".dll");
      cpSync(file, file + ".bytes");
      rmSync(file);
    }
    const text = run("Counter", { dll: "Client.dll.bytes", targetDll: "Library.dll.bytes" });
    assert.match(text, /WRITE .*Twice/);
    assert.match(text, /Client\.dll\.bytes/);
  });
});
