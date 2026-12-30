import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";

const read = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const op = (name, fields = {}) => ({ __type: name + ",Assembly-CSharp", ...fields });
function api(id) {
  const catalog = JSON.parse(read("event-catalog.json"));
  const buff = JSON.parse(read("buff-catalog.json"));
  Object.assign(catalog.structs, buff.structs);
  Object.assign(catalog.enums, buff.enums);
  return runInNewContext(["native-events.js", "event-model.js", "event-fields.js", "growth-types.js", "growth-events.js"].map(read).join("\n") +
    "\n({row:growthEventRow,insert:growthInsert,eventModel,types:eventCatalog.nativeTypes,fields:eventCatalog.structs,visible:growthFieldVisible,eventFields})",
    { gameTypeName, newGameType, sheetPanel: {}, sheetDefinition: { id }, sheetBook:profileBook(id), eventCatalog: catalog });
}

test("trait triggers choose exactly one native event domain, including processing and character events", () => {
  const b = profileBook("trait"), path = "CreateEvent.Triggers";
  const catalog = b.candidates({ base: { values: {} }, MDJX: { values: {} } });
  const examples = [[110, "RoleTriggerType"], [2, "TimeTriggerType"], [213, "TriggerType"], [214, "TriggerType"], [215, "TriggerType"]];
  for (const [id, domain] of examples) {
    const row = b.newEntry(path, String(id), { catalog, character: {} });
    assert.equal(row?.[domain], id);
    for (const key of ["TriggerType", "RoleTriggerType", "TimeTriggerType"])
      if (key !== domain) assert.equal(row[key], 0);
  }
});

test("treatment targets use role checks, with separate outcomes and nested initiative branches", () => {
  const {row, insert, types, eventModel} = api("explore_skill");
  const data = {Opts:[op("CheckSelectInitiativeOption",{Data:{},ResultData:{IgnoreGreatResult:true}})]};
  const load = () => row(data,"Data.value","技能","Opts");
  const first = () => load().node.children[0];
  const old = structuredClone(data);
  assert.equal(first().branches.length, 5);
  assert.deepEqual(data,old);
  assert.ok(first().addCheck.only.includes("ChooseRole_TeammateStateCheck"));
  assert.ok(!first().addCheck.only.includes("Initiative_TargetLifeStateCheck"));
  insert(first().addCheck, op("ChooseRole_TeammateStateCheck"));
  insert(first().branches.find(b=>b.path.endsWith(".GreatFailOpts")).addEffect, op("CheckInitiativeOption"));
  const branch = first().branches.find(b=>b.path.endsWith(".GreatFailOpts")).children[0];
  insert(branch.addCheck, op("Initiative_TargetLifeStateCheck"));
  insert(branch.branches[1].addEffect, op("Initiative_ConvertToGameOption"));
  const result = data.Opts[0].ResultData;
  result.GreatFailOpts[0].FailOpts[0].Opts.push(op("GamePlayEvent.DelayOption",{Duration:1}));
  const nodes = eventModel([load()],{},[]).nodes;
  assert.ok(nodes.some(n=>n.path==="Data.value.Opts[0].ResultData.GreatFailOpts[0].FailOpts[0].Opts[0]"));
  result.IgnoreGreatResult=false;
  assert.equal(first().branches.length,3);
  assert.equal(result.GreatFailOpts.length,1);
  data.Opts[0].IsOnlyHero=true;
  assert.equal(first().addCheck,undefined);
  data.Opts[0].IsOnlyHero=false;
  assert.equal(first().checks.length,1);
  assert.ok(types.find(t=>t.id==="HealingInitiativeOption")?.add);
});

test("disabled character conditions and legacy dice branches are left intact", () => {
  const {visible} = api("trait");
  assert.equal(visible("MOD.TraitEvent.ChangeRoleValueDataOption","TargetType",{UseCrazyTraitCount:true}),false);
  assert.equal(visible("MOD.TraitEvent.DiceResultCheckOption","ConfigResultFuncs",{ResultFuncs:{4:[]}}),false);
  assert.equal(visible("MOD.TraitEvent.RoleCheck","IsAlly",{CheckRoleSide:false}),false);
  assert.equal(visible("MOD.TraitEvent.RoleCheck","IsAlly",{CheckRoleSide:true}),true);
  assert.equal(visible("Initiative_SelfValueCheck","CompareValue",{CompareWithOtherAttr:true}),false);
  assert.equal(visible("Initiative_SelfValueCheck","CompareValue",{}),true);
});

test("new check choices expose skill, attribute, extra dice and an item list without a second setup step", () => {
  const { eventFields } = api("explore_skill");
  const { fresh } = eventFields({ model:{}, bank:{Item:{}} });
  const option = fresh("SkillSelectData");
  assert.equal(option.UseCheck?.CheckSkillId,0);
  assert.equal(option.UseCheck.CheckAttr,0);
  assert.equal(option.UseCheck.ExtraDiceValue.DiceCount,0);
  const pass = fresh("BaseSelectData");
  assert.equal(gameTypeName(pass.__type),"ItemAttrSelectPassSelectData");
  assert.equal(pass.Items.Ids.length,0);
  assert.equal(pass.Items.Type,9);
});

test("nested trait effects edit the active dice routes and leave the cache unchanged", () => {
  const {row, insert, types} = api("trait");
  const legacy = {4:[op("MOD.TraitEvent.CounterOption",{Count:3})]};
  const option = op("MOD.TraitEvent.DiceResultCheckOption",{ResultFuncs:legacy});
  const data = {Inherent:[option]};
  const branches = () => row(data,"Data.value.CreateEvent","获得","Inherent").node.children[0].branches;
  const old = structuredClone(legacy);
  assert.equal(branches().find(b=>b.path.endsWith(".4")).children[0].raw.Count,3);
  option.ConfigResultFuncs={IgnoreGreatResult:false};
  assert.equal(branches().length,2);
  insert(branches()[0].addEffect, op("MOD.TraitEvent.CheckOption"));
  const check=branches()[0].children[0];
  insert(check.addCheck, op("MOD.TraitEvent.BuffCheck",{Id:2}));
  insert(check.branches[1].addEffect,op("MOD.TraitEvent.ActiveBuffOption",{BuffId:7}));
  assert.equal(check.raw.Checks[0].Id,2);
  assert.equal(check.raw.FailOpts[0].BuffId,7);
  assert.deepEqual(legacy,old);
  assert.ok(types.find(t=>t.id==="MOD.TraitEvent.Trait_ItemProcessExtraSameItemOption")?.add);
});
