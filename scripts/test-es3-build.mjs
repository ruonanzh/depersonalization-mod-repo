import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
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

test("reader quoting and missing pinyin entries remain build specific", () => {
  const text = '{"text":"他说“你好”"}';
  assert.equal(parseEs3(text), undefined);
  assert.equal(parseEs3(text, undefined, undefined, undefined, true).text, "他说“你好”");
  assert.equal(parseEs3('{"text":"bad"string"}', undefined, undefined, undefined, true), undefined);
  assert.equal(toPinYin(new Map(), "丒"), undefined);
  assert.equal(loadPinyinTable(join(import.meta.dirname, "missing/HotfixBaseline/pc")).ok, false);
});

const assets = process.env.DP_OFFLINE_27439983;
test("offline 27439983 original tables, modules and previous projects", { skip: !assets }, async t => {
  const dir = join(assets, "HotfixBaseline/pc");
  assert.equal(readerBuild(dir), current);
  const pinyin = loadPinyinTable(dir);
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
