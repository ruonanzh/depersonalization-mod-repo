import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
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

// Load each editor's own event directory, insert function and story model.
function panel(id) {
  const code = ["rules", "definition", "panel"].map(name =>
    readFileSync(new URL("../editors/" + id + "/" + name + ".js", import.meta.url), "utf8")).join("\n");
  const api = { structuredClone, profileCandidates: { id }, createSheetPanel: () => ({}) };
  api.types = vm.runInNewContext(code + "\neventCatalog.nativeTypes", api);
  return api;
}

const action = "BattleSkillEvent.ConvertToGameOption";
const check = "BattleSkillEvent.ConvertToGameBranchCheck";
test("role, item and trait filters use the owning editor's native condition", () => {
  for (const id of ["career", "battle_skill", "monster_battle_skill", "magic", "trait"]) {
    const { types, eventFields } = panel(id);
    const type = id === "career" ? "MOD.Career_FilterCheck" :
      id === "trait" ? "MOD.TraitEvent.Trait_FilterCheck" : "BattleSkillEvent.FilterCheck";
    assert.ok(types.some(t => !t.k && t.id === type), id);
    assert.ok(!types.some(t => t.id === "MOD.Buff_FilterCheck"));
    const { fresh } = eventFields({ model: {}, bank, assembly: "Sheet,Project.Scripts.Runtime" });
    const row = fresh(type);
    assert.equal(row.__type, type + ",Project.Scripts.Runtime");
    assert.equal(row.FilterType, 1);
    if (id !== "trait") {
      assert.equal(row.CompareType, 4);
      assert.equal(row.CompareValue, 1);
    }
    row.SelfItemFilter.ItemFilter.push({ ItemId: 7 });
    assert.equal(fresh(type).SelfItemFilter.ItemFilter.length, 0);
  }
});

test("rule settlement is a native trigger, including monster skill 117", () => {
  for (const id of ["battle_skill", "monster_battle_skill"]) {
    const book = profileBook(id);
    const catalog = book.candidates({ base: { values: {} }, MDJX: { values: {} } });
    assert.equal(catalog.options("EffectList[].Trigger", {}).find(([n]) => n === 16)?.[1], "战斗规则结算时");
    assert.equal(book.newEntry("EffectList", "16", { character: {}, catalog })?.Trigger, 16);
  }
});

test("empty monster skill checks can be configured without altering the source on open", () => {
  const { battleEventRow, battleInsert } = panel("monster_battle_skill");
  const data = { ShowCheck: null };
  const row = battleEventRow(data, "Data.value", "显示条件", "ShowCheck");
  assert.equal(data.ShowCheck, null);
  const rule = { __type: check + ",Assembly-CSharp" };
  battleInsert(row.node.addCheck, rule);
  assert.equal(data.ShowCheck[0], rule);
});

test("career and battle editors offer their own condition and status effect types", () => {
  for (const id of ["career", "magic", "battle_skill", "monster_battle_skill"]) {
    const { eventFields, types } = panel(id);
    const { fresh } = eventFields({ model: {}, bank, assembly: "MOD.Example,Project.Scripts.Runtime" });
    const entries = id === "career"
      ? ["MOD.Career_ValueCheck", "MOD.Career_BuffChangeOption"]
      : ["BattleSkillEvent.BuffCheck", "BattleSkillEvent.BuffChangeOption"];
    for (const [kind, type] of entries.entries()) {
      assert.ok(types.some(t => t.id === type && t.add && t.k === kind));
      assert.equal(fresh(type).__type, type + ",Project.Scripts.Runtime");
    }
  }
});

test("career attribute changes default to self and keep independent attribute and extra dice lists", () => {
  const { eventFields } = panel("career");
  const { fresh } = eventFields({ model: {}, bank });
  assert.equal(fresh("MOD.Career_InSceneCheck").IsInBattle, true);
  const effect = fresh("MOD.Career_RoleAttrChange");
  assert.equal(effect.TargetType, 0);
  const attributes = fresh("MOD.ChangeAttrData", [], true);
  effect.Datas.push(attributes);
  for (const key of ["RoleAttrs", "RoleExAttrs", "RoleSkills", "RoleSystemAttrs", "ExDiceDatas"])
    assert.equal(attributes[key].length, 0);
  attributes.RoleAttrs.push({ Type: 6, Value: "-15" });
  assert.equal(fresh("MOD.ChangeAttrData", [], true).RoleAttrs.length, 0);
  assert.equal(fresh("DiceParamVariableData<EHeroAttribute>").Value, 0);
});

test("nested magic checks and steps keep separate native paths and owners", () => {
  const { battleEventRow, eventModel, eventFocus } = panel("magic");
  const rule = { __type: "GamePlayEvent.TaskChainCheck,Assembly-CSharp", TaskChainKey: "博物馆" };
  const step = { __type: "GamePlayEvent.DelayOption,Assembly-CSharp", Duration: 2 };
  const data = { EffectOption: [{
    __type: "BattleSkillEvent.CheckOption,Assembly-CSharp",
    Check: { __type: "BattleSkillEvent.CheckListOption,Assembly-CSharp",
      Checks: [{ __type: check + ",Assembly-CSharp", Check: rule }] },
    Opts: [{ __type: action + ",Assembly-CSharp", Opts: [step] }],
  }] };
  const root = "Data.value.MagicEffectList[0]";
  const row = battleEventRow(data, root, "施法");
  const { nodes } = eventModel([row], bank, []);
  const path = root + ".EffectOption[0]";
  const condition = eventFocus(nodes, path + ".Check.Checks[0].Check.TaskChainKey");
  assert.equal(condition.raw, rule);
  assert.equal(condition.path, path + ".Check.Checks[0].Check");
  assert.equal(condition.par.checks.length, 1);
  assert.equal(eventFocus(nodes, path + ".Opts[0].Opts[0]").raw, step);
});

for (const [id, path, key, type, kind] of [
  ["trait", "Data.value.CreateEvent", "Inherent", "MOD.TraitEvent.TraitToGameOption", 1],
  ["trait", "Data.value.WakeEvent.Triggers[0]", "Options", "MOD.TraitEvent.TraitToGameOption", 1],
  ["explore_skill", "Data.value", "DisplayChecks", "Initiative_ConvertToGameBranchCheck", 0],
  ["explore_skill", "Data.value", "Opts", "Initiative_ConvertToGameOption", 1],
  ["magic", "Data.value.MagicEffectList[0]", "EffectOption", action, 1],
  ["magic", "Data.value", "CheckList", check, 0],
  ["battle_skill", "Data.value.EffectList[0]", "EffectOption", action, 1],
  ["battle_skill", "Data.value", "ShowCheck", check, 0],
  ["monster_battle_skill", "Data.value.EffectList[0]", "EffectChecks", check, 0],
  ["monster_battle_skill", "Data.value.EffectList[0]", "EffectOption", action, 1],
]) {
  test(id + " adds a story entry in " + path + "." + key, () => {
    const api = panel(id);
    const row = api.battleEventRow ?? api.growthEventRow;
    const insert = api.battleInsert ?? api.growthInsert;
    const data = {};
    const read = () => row(data, path, "事件", key.startsWith("Effect") ? null : key).node;
    assert.ok(api.types.some(t => t.id === type && t.k === kind && t.add));
    const { fresh } = api.eventFields({ model: {}, bank, assembly: "MOD.Example,Project.Scripts.Runtime" });
    insert(kind ? read().addEffect : read().addCheck, fresh(type));
    const child = kind ? read().children[0] : read().checks[0];
    assert.equal(child.raw, data[key][0]);
    assert.equal(child.raw.__type, type + ",Project.Scripts.Runtime");
    assert.equal(child.path, path + "." + key + "[0]");
    assert.equal(child.scenario, kind ? "steps" : "check");
    if (kind) assert.equal(child.raw.Opts.length, 0);
  });
}

test("relationship skill supports the native free action rule", () => {
  const book = profileBook("relation_skill");
  assert.equal(book.field("RuleModuleActionCostLimit.ActionCost")?.control, "integer");
  assert.equal(book.field("RuleModuleActionCostLimit.LimitCount")?.control, "integer");
  const data = {}, cards = [];
  const field = { append(...children) { for (const child of children) child.parentElement = this; } };
  const api = {
    sheetPanel: { mount() {} }, doc: { Data: { value: data } }, project: {},
    main: { querySelector: selector => selector === '[data-path="RuleModuleActionCostLimit"]' && field },
    document: { createElement: () => ({ dataset: {} }) },
  };
  vm.runInNewContext(source("events.js") + "\n" + source("relation-events.js"), api);
  api.mountEventCard = (_, options) => cards.push(options);
  api.sheetPanel.mount();
  assert.equal(cards.length, 0);
  const rule = { __type: "GamePlayEvent.TaskChainCheck,Assembly-CSharp", TaskChainKey: "博物馆" };
  data.RuleModuleActionCostLimit = { ActionCost: 2, LimitCount: 3, NoCostChecks: [rule] };
  api.sheetPanel.mount();
  assert.equal(cards.length, 1);
  const { nodes } = scope.eventModel(cards[0].rows, bank, []);
  assert.equal(nodes[1].path, "Data.value.RuleModuleActionCostLimit.NoCostChecks[0]");
  assert.equal(nodes[1].raw, rule);
});
