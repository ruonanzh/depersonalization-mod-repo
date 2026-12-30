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
const { toPinYin } = await jiti.import("../.pi/lib/pinyin.ts");
const current = "27439983";

test("ChatParam accepts quoted prose and legacy delimiters without hiding malformed strings", () => {
  const path = configDir + "/Game/ChatParam/test.txt";
  for (const dir of [undefined, resolve("missing/HotfixBaseline/pc")]) {
    for (const source of ['{"Data":{"value":{"Instruction0":"请回答“好的”。"}}}', '{“Data”:{“value”:{}}}'])
      assert.deepEqual(checkEs3File(path, source, dir).errors, []);
    assert.match(checkEs3File(path, '{"Data":{"value":{"Instruction0":"没写完', dir).errors.join(" "), /ES3 string/);
    assert.equal(checkEs3File(path, '{"Data":{"value":{"Instruction0":"没写完“', dir).partial, true);
  }
});

test("required ES3 roots are checked at both entry points without requiring optional fields", async t => {
  const parent = mkdtempSync(join(tmpdir(), "dp-es3-roots-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const files = [
    ["Game/Achievement/1.txt", "Data"],
    ["Game/RelationSkill/1.txt", "Data"],
    ["TestConfig.txt", "Data"],
    ["Voice/Chinese/AISpeaker/Record.txt", "Data"],
    ["Voice/Chinese/AISpeaker/Example/Record.txt", "Data"],
    ["Voice/Chinese/Config/All.txt", "VoiceDubbingForm"],
    ["InternalConfigure.txt", "ResourceReferenceConfigure"],
  ];
  for (const [file] of files) {
    const target = join(parent, "Project_Depersonal", configDir, file);
    mkdirSync(resolve(target, ".."), { recursive: true });
    writeFileSync(target, "{}");
  }
  const report = await validateProject(parent, await projectTree(parent));
  for (const [file, key] of files) {
    const path = configDir + "/" + file;
    const array = key === "VoiceDubbingForm";
    const wrap = value => JSON.stringify({ [key]: { value } });
    for (const text of ["{}", wrap(null), wrap(array ? {} : [])])
      assert.ok(checkEs3File(path, text).errors.some(e => e.includes(key)), path);
    assert.deepEqual(checkEs3File(path, wrap(array ? [] : {})).errors, [], path);
    assert.ok(report.errors.some(e => e.includes(path) && e.includes(key)), path);
  }
  assert.deepEqual(checkEs3File(configDir + "/Voice/Chinese/Notes/Record.txt", "{}").errors, []);

  // Test-party copies do not register gameplay references in the published module.
  const action = { __type: "GamePlayEvent.Drop.AddItemOption", Id: 910001 };
  writeFileSync(join(parent, "Project_Depersonal", configDir, "TestConfig.txt"),
    JSON.stringify({ Data: { value: { Charators: [{ BattleClueOption: action }] } } }));
  const updated = await validateProject(parent, await projectTree(parent));
  assert.equal(updated.references.length, 0);
});

test("offline checks recognize migrated actions without overriding installed reader selection", () => {
  const file = configDir + "/GameModules/Station/Room/WaitingRoom.txt";
  const source = JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
    Opts: [{ __type: "GamePlayEvent.Drop.AddItemToEachPlayerOption,Assembly-CSharp" }],
  } } });
  const offline = checkEs3File(file, source);
  assert.deepEqual(offline.errors, []);
  assert.equal(offline.partial, false);
  const mono = checkEs3File(file, source, resolve("missing/Managed"));
  assert.equal(mono.errors.length, 1);
  const unknown = checkEs3File(file, source, resolve("missing/HotfixBaseline/pc"));
  assert.equal(unknown.partial, true);
});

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

test("reader quoting remains build specific", () => {
  const text = '{"text":"他说“你好”"}';
  assert.equal(parseEs3(text), undefined);
  assert.equal(parseEs3(text, undefined, undefined, undefined, true).text, "他说“你好”");
  assert.equal(parseEs3('{"text":"bad"string"}', undefined, undefined, undefined, true), undefined);
});

test("the offline reader preserves curly punctuation and the main hall's fixed key", () => {
  const file = configDir + "/GameModules/ZHUSHENKONGJIAN/ModuleForm.txt";
  const hall = JSON.stringify({ Module: { value: { __type: "MOD_Pack_MainHall,Assembly-CSharp", Name: "他说“你好”" } } });
  assert.deepEqual(checkEs3File(file, hall), { errors: [], warnings: [], partial: false });
  assert.equal(checkEs3File(file, hall.replace("MOD_Pack_MainHall", "ModuleConfig")).errors.length, 1);
  assert.match(checkEs3File(file, hall.replace("“你好”", "你好"), resolve("missing/Managed")).errors[0], /ModuleKey/);
  const legacy = '{“Module”:{“value”:{“ModuleKey”:“Station”}}}';
  assert.equal(checkEs3File(file, legacy, resolve("missing/Managed")).partial, false);
  assert.equal(checkEs3File(file, legacy).partial, true);
});

const assets = process.env.DP_OFFLINE_27439983;
test("offline 27439983 original tables, modules and previous projects", { skip: !assets }, async t => {
  const dir = join(assets, "HotfixBaseline/pc");
  assert.equal(readerBuild(dir), current);
  assert.equal(toPinYin("丒夜"), "U4E12YE");
  assert.equal(toPinYin("主神空间"), "ZHUSHENKONGJIAN");
  assert.equal(toPinYin("A丒"), "A丒");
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
test("bundled metadata helper reads field types and invalidates changed runtime metadata outside PATH", async t => {
  const { cpSync } = await import("node:fs");
  const { runtimeHierarchy } = await jiti.import("../.pi/lib/runtime-hierarchy.ts");
  const { resolveRuntime } = await import("../.pi/lib/dotnet.ts");
  const root = resolve(import.meta.dirname, "..");
  const runtime = resolveRuntime(root);
  if (!runtime) return t.skip("requires .NET Runtime 10+");
  const dir = mkdtempSync(join(tmpdir(), "dp-runtime-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const old = process.env.PI_DESKTOP_DOTNET, path = process.env.PATH;
  t.after(() => {
    if (old === undefined) delete process.env.PI_DESKTOP_DOTNET;
    else process.env.PI_DESKTOP_DOTNET = old;
    process.env.PATH = path;
  });
  process.env.PI_DESKTOP_DOTNET = runtime.path;
  process.env.PATH = dir;
  const file = join(dir, "Project.Scripts.Runtime.dll.bytes");
  cpSync(join(root, "tools/api-probe/api-probe.dll"), file);
  const rows = runtimeHierarchy(dir, root);
  assert.equal(rows?.get("ApiProbe"), "System.Object");
  assert.equal(rows.get("#ApiProbe.FrameworkDllPrefixes"), "System.String[]");
  assert.equal(rows, runtimeHierarchy(dir, root));
  cpSync(join(root, "tools/dp-metadata/dp-metadata.dll"), file);
  const changed = runtimeHierarchy(dir, root);
  assert.equal(changed?.get("DpMetadata"), "System.Object");
  assert.equal(changed.has("ApiProbe"), false);
});
