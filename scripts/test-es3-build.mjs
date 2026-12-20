import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import test from "node:test";
import { addedTypes, additionalSlots } from "../.pi/lib/es3-27439983.ts";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { readerBuild } from "../.pi/lib/game-build.ts";

const product = process.env.PI_DESKTOP_DIR ?? resolve(import.meta.dirname, "../../pi-desktop");
const require = createRequire(join(product, "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const { visitRecords } = await jiti.import("../.pi/lib/native-references.ts");
const { slotElementIssue } = await jiti.import("../.pi/lib/native-element-types.ts");
const { checkEs3File, projectTree, validateProject, configDir } = await jiti.import("../.pi/lib/native-project.ts");
const { loadPinyinTable, toPinYin } = await jiti.import("../.pi/lib/pinyin.ts");
const current = "27439983";

test("project type migration preserves base checks and isolates legacy and unknown builds", () => {
  const issue = (tag, build = current) => slotElementIssue({ __type: tag }, { field: "Opts", base: "BaseOption" }, "test", build);
  const type = "GamePlayEvent.Drop.AddItemToEachPlayerOption";
  assert.equal(addedTypes.size, 168);
  for (const suffix of ["", ",Assembly-CSharp", ", Assembly-CSharp-firstpass", ",Project.Data.Runtime",
    ",Project.ES3.Generated", ",Project.Plugins", ",Project.Scripts.Runtime"]) {
    assert.equal(issue(type + suffix), undefined);
  }
  assert.equal(issue(type + ",Assembly-CSharp", "legacy").checked, true);
  assert.equal(issue(type + ",Assembly-CSharp", "unverified").checked, false);
  assert.equal(issue(type + ",Other").checked, false);
  assert.equal(issue("GamePlayEvent.Drop.AddAllItemOption,Assembly-CSharp").checked, false);
  assert.equal(issue("BaseBranchCheck,Project.Scripts.Runtime").checked, true);
  assert.equal(issue("BaseBranchCheck,Assembly-CSharp").checked, true);
  assert.equal(issue(type + ",Assembly-CSharp"), undefined);
});

test("additional generated fields keep list, single and nested element checks", () => {
  const wrong = { __type: "GamePlayEvent.BaseOption,Assembly-CSharp" };
  const errors = [];
  for (const [type, values] of [
    ["ActionCostBaseTriggerData", { Checks: [wrong] }],
    ["BattleSkillEvent.CheckOption", { Check: wrong }],
    ["UnionCheck", { Checks: [[wrong]] }],
    ["MOD.ItemInfoData", { ResultFuncs: { 1: [wrong] } }],
  ]) {
    assert.ok(additionalSlots.has(type));
    visitRecords({ Data: { value: { __type: type + ",Project.Scripts.Runtime", ...values } } }, "",
      () => {}, (issue, path) => errors.push([issue.checked, path]), current);
  }
  assert.deepEqual(errors, [[true, ".Data.value.Checks[0]"], [true, ".Data.value.Check"],
    [true, ".Data.value.Checks[0][0]"], [true, ".Data.value.ResultFuncs.1[0]"]]);
});

test("reader quoting and missing pinyin entries remain build specific", async () => {
  const text = '{"text":"他说“你好”"}';
  assert.equal(parseEs3(text), undefined);
  assert.equal(parseEs3(text, undefined, undefined, undefined, true).text, "他说“你好”");
  assert.equal(parseEs3('{"text":"bad"string"}', undefined, undefined, undefined, true), undefined);
  assert.equal(toPinYin(new Map(), "丒"), undefined);
  assert.equal((await loadPinyinTable(join(import.meta.dirname, "missing/HotfixBaseline/pc"))).ok, false);
});

const assets = process.env.DP_OFFLINE_27439983;
test("offline 27439983 original tables, modules and previous projects", { skip: !assets }, async t => {
  const dir = join(assets, "HotfixBaseline/pc");
  assert.equal(readerBuild(dir), current);
  const pinyin = await loadPinyinTable(dir);
  assert.equal(pinyin.ok, true, pinyin.message);
  assert.equal(toPinYin(pinyin.first, "丒夜"), "U4E12YE");
  assert.equal(toPinYin(pinyin.first, "主神空间"), "ZHUSHENKONGJIAN");
  assert.equal(toPinYin(pinyin.first, "A丒"), "A丒");
  const form = configDir + "/GameModules/Other/ModuleForm.txt";
  assert.equal(checkEs3File(form, '{"Module":{"value":{}}}', dir).errors.length, 1);
  for (const folder of ["Game", "GameModules"]) {
    let count = 0;
    for (const file of readdirSync(join(assets, folder), { recursive: true })) {
      if (!file.endsWith(".txt")) continue;
      const text = readFileSync(join(assets, folder, file), "utf8");
      const report = checkEs3File([configDir, folder, file.replaceAll("\\", "/")].join("/"), text, dir);
      assert.deepEqual(report.errors, [], file);
      assert.deepEqual(report.warnings, [], file);
      count++;
    }
    assert.ok(count > 0);
    t.diagnostic(folder + " checked " + count);
  }
  for (const name of ["abandoned_warehouse", "lost_and_found", "old_tailor_shop"]) {
    const parent = resolve(import.meta.dirname, "../reference", name);
    const report = await validateProject(parent, await projectTree(parent), undefined, assets, dir);
    assert.deepEqual(report.errors, [], name);
    assert.equal(report.partial, false);
    assert.deepEqual(report.warnings.filter(w => !w.startsWith("Project.rtmeta is missing.")), []);
  }
});

const liveAssets = process.env.DP_OFFLINE_27502592;
test("Chinese module directories are checked even when ES3 is unverified", { skip: !liveAssets }, async t => {
  const root = mkdtempSync(join(tmpdir(), "pinyin-project-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(liveAssets, "HotfixBaseline/pc");
  const modules = join(root, "Project_Depersonal", configDir, "GameModules");
  const wrong = join(modules, "YISHEN");
  mkdirSync(wrong, { recursive: true });
  writeFileSync(join(wrong, "ModuleForm.txt"), JSON.stringify({ Module: { value: { ModuleKey: "医生" } } }));
  const check = async managed => validateProject(root, await projectTree(root), undefined, undefined, managed);
  assert.equal(readerBuild(dir), "unverified");
  const mismatch = await check(dir);
  assert.ok(mismatch.errors.some(e => e.includes('ToPinYin(moduleKey) is "YISHENG"')), mismatch.errors.join("\n"));
  const missing = await check(join(root, "HotfixBaseline/pc"));
  assert.equal(missing.partial, true);
  assert.ok(missing.warnings.some(w => w.includes("Search matches do not verify folder names.")));
  assert.ok(!missing.errors.some(e => e.includes("ToPinYin")));
  renameSync(wrong, join(modules, "YISHENG"));
  const match = await check(dir);
  assert.ok(![...match.errors, ...match.warnings].some(e => /ToPinYin|folder names|directory name/.test(e)));
});
test("runtime hierarchy checks new, changed and unresolved types on updated builds", () => {
  const types = new Map([["New", "Intermediate"], ["Intermediate", "MOD.BaseBuffOption"],
    ["MOD.Buff_RoleAttrOption", "GamePlayEvent.BaseOption"], ["Cycle", "Cycle"]]);
  const check = tag => slotElementIssue({ __type: tag }, {field:"Funcs", base:"BaseBuffOption"}, "test", "unverified", types);
  assert.equal(check("New,Project.Scripts.Runtime"), undefined);
  assert.equal(check("MOD.Buff_RoleAttrOption").checked, true);
  for (const tag of ["New,Other", "Unknown", "Cycle"]) assert.equal(check(tag).checked, false);
});
test("updated assemblies check migrated slots by current field and type metadata", () => {
  const hierarchy = new Map([
    ["#BattleSkillEvent.CheckOption.Check", "BattleSkillEvent.BattleSkillBaseCheck"],
    ["GamePlayEvent.BaseOption", "System.Object"],
    ["BattleSkillEvent.BattleSkillBaseCheck", "System.Object"],
  ]);
  const issues = [];
  const row = { __type: "BattleSkillEvent.CheckOption", Check: { __type: "GamePlayEvent.BaseOption,Assembly-CSharp" } };
  const inspect = () => visitRecords({ Data: { value: row } }, "", () => {}, (issue, path) => issues.push([issue.checked, path]), "unverified", hierarchy);
  inspect();
  assert.deepEqual(issues, [[true, ".Data.value.Check"]]);
  hierarchy.set("#BattleSkillEvent.CheckOption.Check", "Other.Check");
  inspect();
  assert.deepEqual(issues[1], [false, ".Data.value.Check"]);
});
test("cold probe outside PATH reads current field types and invalidates changed runtime metadata", async t => {
  const { execFileSync } = await import("node:child_process");
  const { cpSync, symlinkSync } = await import("node:fs");
  const { runtimeHierarchy } = await jiti.import("../.pi/lib/runtime-hierarchy.ts");
  let major;
  try { major = parseInt(execFileSync("dotnet", ["--version"], { encoding: "utf8" }), 10); } catch {}
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const root = mkdtempSync(join(tmpdir(), "dp-runtime-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dotnet = execFileSync(process.platform === "win32" ? "where.exe" : "which", ["dotnet"], { encoding: "utf8" }).trim().split(/\r?\n/)[0];
  const bin = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const userSdk = join(root, ".dotnet", bin);
  const home = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const originalHome = process.env[home];
  const cliHome = process.env.DOTNET_CLI_HOME;
  process.env.DOTNET_CLI_HOME = join(root, "cli-home");
  t.after(() => {
    if (cliHome === undefined) delete process.env.DOTNET_CLI_HOME;
    else process.env.DOTNET_CLI_HOME = cliHome;
    if (originalHome === undefined) delete process.env[home];
    else process.env[home] = originalHome;
  });
  const { dirname } = await import("node:path");
  symlinkSync(dirname(dotnet), join(root, ".dotnet"), process.platform === "win32" ? "junction" : "dir");
  process.env[home] = root;
  writeFileSync(join(root, ".gamer-agent.local.json"), JSON.stringify({ runtime: { dotnet: userSdk, dotnetVersion: major + ".0.0" } }));
  const originalPath = process.env.PATH;
  t.after(() => { process.env.PATH = originalPath; });
  process.env.PATH = root;
  const probe = join(root, "tools", "api-probe");
  cpSync(new URL("../tools/api-probe", import.meta.url), probe, { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  const dir = join(root, "fixture");
  mkdirSync(dir);
  const framework = "net" + major + ".0";
  writeFileSync(join(dir, "Fixture.csproj"), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>' + framework + '</TargetFramework></PropertyGroup></Project>');
  for (const base of ["BaseBuffOption", "BaseBuffCheck"]) {
    writeFileSync(join(dir, "Types.cs"), "namespace MOD; public class " + base + " {} public class Option : " + base + " { public " + base + " Child; }");
    execFileSync(dotnet, ["build", dir, "-c", "Release", "-p:RestoreSources=" + join(probe, "lib")], { cwd: dir });
    cpSync(join(dir, "bin", "Release", framework, "Fixture.dll"), join(dir, "Project.Scripts.Runtime.dll.bytes"));
    const rows = runtimeHierarchy(dir, root);
    assert.equal(rows?.get("MOD.Option"), "MOD." + base);
    assert.equal(rows?.get("#MOD.Option.Child"), "MOD." + base);
    assert.equal(rows, runtimeHierarchy(dir, root));
  }
});
