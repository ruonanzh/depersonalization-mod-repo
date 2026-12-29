import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.mjs";
import { taskUses } from "../.pi/lib/task-uses.ts";

const source = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const scope = { eventCatalog: JSON.parse(source("event-catalog.json")), structuredClone };
vm.runInNewContext(source("event-model.js") + "\n" + source("events.js"), scope);
const bank = { Item: {} };
vm.runInNewContext(source("event-fields.js"), scope);

test("the first step can be edited before a new item effect is attached", () => {
  const row = { root: "Data.value.ConfigData[0].ConfigResultFuncs.SuccessOpts[2]",
    r: { Opts: [] }, steps: "Opts", title: "成功时" };
  const model = scope.eventModel([row], bank, []);
  const fields = scope.eventFields({ model, bank, resolve: () => undefined,
    commitEdit: change => change() });
  const step = { __type: "GamePlayEvent.WaitOption,Assembly-CSharp" };
  fields.addTo(row.node, step);
  assert.equal(row.r.Opts[0], step);
});

test("task references skip the obsolete copy of an item's successful result", () => {
  const opt = { Check: { TaskChainKey: "古物收藏家" } };
  const data = { Data: { value: { ConfigData: [{
    ConfigResultFuncs: { SuccessOpts: [opt] }, ResultFuncs: { 2: [opt] },
  }] } } };
  assert.deepEqual(taskUses(data).map(t => t.path), ["Data.value.ConfigData[0].ConfigResultFuncs.SuccessOpts[0].Check"]);
});
const ctx = { character: { __type: "MOD.Example,Project.Scripts.Runtime" } };
const action = "BattleSkillEvent.ConvertToGameOption";
const check = "BattleSkillEvent.ConvertToGameBranchCheck";
test("rule settlement is a native trigger, including monster skill 117", () => {
  for (const id of ["battle_skill", "monster_battle_skill"]) {
    const book = profileBook(id);
    const catalog = book.candidates({ base: { values: {} }, MDJX: { values: {} } });
    assert.equal(catalog.options("EffectList[].Trigger", {}).find(([n]) => n === 16)?.[1], "战斗规则结算时");
    assert.equal(book.newEntry("EffectList", "16", { character: {}, catalog })?.Trigger, 16);
  }
});

test("empty monster skill checks can be configured without altering the source on open", () => {
  const book = profileBook("monster_battle_skill");
  assert.deepEqual(book.field("ShowCheck").initial, []);
});

test("nested magic checks and steps keep separate native paths and owners", () => {
  const rule = { __type: check + ",Assembly-CSharp" };
  const effect = { __type: action + ",Assembly-CSharp", Opts: [] };
  const data = { MagicEffectList: [{ EffectOption: [{
    Check: { Checks: [rule] }, Opts: [effect],
  }] }] };
  const { combatStorySlots } = vm.runInNewContext(source("combat-story.js") + "\n({combatStorySlots})", {
    sheetBook: profileBook("magic"), sheetPanel: {}, gameTypeName: tag => tag?.split(",")[0],
  });
  const [first, second] = combatStorySlots(data);
  assert.equal(first.row, rule);
  assert.equal(first.path, "Data.value.MagicEffectList[0].EffectOption[0].Check.Checks[0]");
  assert.equal(first.single, "Check");
  assert.equal(second.row, effect);
  assert.equal(second.path, "Data.value.MagicEffectList[0].EffectOption[0].Opts[0]");
  assert.equal(second.steps, "Opts");
  assert.match(second.title, /满足条件时/);
});

for (const [id, path, type, field] of [
  ["trait", "CreateEvent.Inherent", "MOD.TraitEvent.TraitToGameOption", "Opts"],
  ["trait", "WakeEvent.Triggers[].Options", "MOD.TraitEvent.TraitToGameOption", "Opts"],
  ["explore_skill", "DisplayChecks", "Initiative_ConvertToGameBranchCheck", "Check"],
  ["explore_skill", "Opts", "Initiative_ConvertToGameOption", "Opts"],
  ["magic", "MagicEffectList[].EffectOption", action, "Opts"],
  ["magic", "CheckList", check, "Check"],
  ["battle_skill", "EffectList[].EffectOption", action, "Opts"],
  ["battle_skill", "ShowCheck", check, "Check"],
  ["monster_battle_skill", "EffectList[].EffectChecks", check, "Check"],
  ["monster_battle_skill", "EffectList[].EffectOption", action, "Opts"],
]) {
  test(id + " offers native story entries in " + path + " alongside its original default", () => {
    const rules = profileBook(id);
    assert.notEqual(rules.newEntry(path, undefined, ctx).__type, type + ",Project.Scripts.Runtime");
    assert.ok(rules.field(path).templates[type]);
    assert.deepEqual(rules.newEntry(path, type, ctx), {
      __type: type + ",Project.Scripts.Runtime", [field]: field === "Check" ? null : [],
    });
  });
}

test("a bridge owns one condition object at its exact ES3 path, never a list", () => {
  const root = "Data.value.ShowCheck[0]";
  const row = { root, r: { Check: null }, single: "Check", title: "显示条件" };
  const before = scope.eventModel([row], bank, []);
  assert.equal(before.slotCheck(row.node), "Check");
  row.r.Check = { __type: "GamePlayEvent.TaskChainCheck,Assembly-CSharp", TaskChainKey: "博物馆" };
  const after = scope.eventModel([row], bank, []);
  assert.equal(row.node.checks.length, 1);
  assert.equal(row.node.checks[0].raw, row.r.Check);
  assert.equal(scope.eventFocus(after.nodes, root + ".Check.TaskChainKey"), row.node.checks[0]);
});

test("relationship skill supports the native free action rule", () => {
  const book = profileBook("relation_skill");
  assert.equal(book.field("RuleModuleActionCostLimit.ActionCost")?.control, "integer");
  assert.equal(book.field("RuleModuleActionCostLimit.LimitCount")?.control, "integer");
});
