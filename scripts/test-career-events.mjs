import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileDefinition } from "../.pi/lib/profile-sheets.ts";

const panel = ["rules","definition","panel"].map(n =>
  readFileSync(new URL("../editors/career/" + n + ".js", import.meta.url), "utf8")).join("\n");
const api = { structuredClone, profileCandidates:{id:"career"}, createSheetPanel:()=>({}) };
const catalog = runInNewContext(panel + "\neventCatalog", api);
const asm = "MOD.CareerData,Project.Scripts.Runtime";
const bank = {Item:{}, Buff:{}};
function load(data, name, key) {
  const event = api.growthEventRow(data, "Data.value." + name, "专注", key);
  const model = api.eventModel([event], bank, []);
  const fields = api.eventFields({model, bank, tasks:[], assembly:asm});
  return { root:event.node, model, make:t => fields.fresh("MOD.Career_" + t) };
}
const skill = "FocusSkillEffectData1";

test("switching career filters preserves the original assembly and unused role data", () => {
  const type = "MOD.Career_FilterCheck";
  const root = { Id: 7, FocusSkillCheckData2: { CheckData: { Checks: [{
    __type:type + ",Assembly-CSharp", Id:"same-id", FilterType:1, SceneAddFilter:[17],
    RoleFilter:{ RoleFilter:[{ FilterType:18, RoleId:9, Unknown:2 }] }
  }] } } };
  const doc = profileDefinition("career").open(JSON.stringify({ Data:{ value:root } }));
  const owner = doc.data.Data.value.FocusSkillCheckData2.CheckData;
  const node = load(owner, "FocusSkillCheckData2.CheckData", "Checks").root.checks[0];
  for (const [i,key] of ["RoleFilter","SelfItemFilter","SelfTraitFilter"].entries()) {
    assert.equal(api.growthFieldVisible(type,key,{ FilterType:i+1 }),true);
    assert.equal(api.growthFieldVisible(type,key,{ FilterType:(i+1)%3+1 }),false);
  }
  const update = { FilterType:2, SelfItemFilter:{ ItemFilter:[{ FilterType:0, ItemId:30 }] } };
  Object.assign(node.raw,update);
  assert.deepEqual(JSON.parse(doc.encode()).Data.value.FocusSkillCheckData2.CheckData.Checks[0],
    { ...root.FocusSkillCheckData2.CheckData.Checks[0], ...update });
});

test("career checks can combine several groups without flattening the outer any rule", () => {
  const check = "FocusSkillCheckData2.CheckData";
  const row = {AnyReach:true,Checks:[]};
  const current = () => load(row,check,"Checks");
  const { root, make } = current();
  api.growthInsert(root.native.addCheck, make("CheckListCheck"));
  const group = () => current().root.checks[0];
  api.growthInsert(group().native.addCheck, make("RoleRecordCheck"));
  api.growthInsert(group().native.addCheck, make("RoleAttrResultCheck"));
  const nested = row.Checks[0];
  assert.equal(nested.SatisfyAny,false);
  assert.equal(nested.Checks[0].__type,"MOD.Career_RoleRecordCheck,Project.Scripts.Runtime");
  assert.equal(group().checks[1].path,"Data.value." + check + ".Checks[0].Checks[1]");
  assert.equal(row.AnyReach,true);
  assert.ok(root.native.addCheck.only.includes("MOD.Career_DamageCheck"));
  assert.ok(!root.native.addCheck.only.includes("MOD.Career_CheckOption"));
});

test("career result branches keep nested effects, attributes, filters and inactive data after save", () => {
  const def = profileDefinition("career");
  const doc = def.open('{"Data":{"value":{"Id":7,"FocusSkillEffectData1":{"BaseOpts":[{"__type":"Unknown,Assembly-CSharp","value":9223372036854775807}],"AdvanceOpts":[]}}}}');
  const owner = doc.data.Data.value[skill];
  const current = () => load(owner,skill,"BaseOpts");
  const {root, make} = current();
  api.growthInsert(root.native.addEffect,make("CheckOption"));
  const branch = () => current().root.children[1];
  api.growthInsert(branch().native.addCheck,make("FilterCheck"));
  api.growthInsert(branch().branches[1].native.addEffect,make("CheckOption"));
  const sub = () => branch().branches[1].children[0];
  const effect = make("ItemChangeOption");
  effect.ItemIds.push(906001);
  api.growthInsert(sub().branches[0].native.addEffect,effect);
  api.growthInsert(sub().branches[1].native.addEffect,make("RoleAttrChange"));
  assert.equal(sub().branches[1].children[0].path,"Data.value." + skill + ".BaseOpts[1].FailOpts[0].FailOpts[0]");
  assert.equal(make("ItemChangeOption").ItemIds.length,0);
  const saved = doc.encode();
  assert.match(saved,/9223372036854775807/);
  const v = def.open(saved).data.Data.value[skill];
  assert.deepEqual(v.AdvanceOpts,[]);
  const outer = v.BaseOpts[1];
  assert.deepEqual(outer.SuccessOpts,[]);
  assert.deepEqual(outer.Checks[0].SelfItemFilter.ItemFilter,[]);
  assert.deepEqual(outer.FailOpts[0].SuccessOpts[0].ItemIds,[906001]);
  assert.deepEqual(outer.FailOpts[0].FailOpts[0].Datas,[]);
});

test("career controls use the game fields for dice, targets, status and attack filters", () => {
  const visible = (type,key,row) => api.growthFieldVisible("MOD.Career_" + type,key,row);
  assert.equal(visible("DiceResultCheck","DiceCheckElements",{CheckIsCompare:true}),false);
  assert.equal(visible("DiceResultCheck","CheckIsCompare",{CheckDiceType:true,DiceType:1}),false);
  assert.equal(visible("DiceResultCheck","CheckIsCompare",{CheckDiceType:true,DiceType:2}),true);
  assert.equal(visible("DiceResultCheck","CheckIsCompare",{CheckDiceType:true,DiceType:1,CheckIsCompare:true}),true);
  assert.equal(visible("ItemUsageCheck","HaveAlly",{CheckUsageTargets:true}),true);
  assert.equal(visible("ItemUsageCheck","HaveAlly",{CheckUsageTargets:false}),false);
  assert.equal(visible("BuffChangeOption","RemoveAllInstances",{ChangeType:2}),true);
  assert.equal(visible("BuffChangeOption","RemoveAllInstances",{ChangeType:1}),false);
  const damage = catalog.structs["MOD.Career_DamageCheck"];
  assert.ok(damage.find(f=>f.k==="SkillIDs")?.list);
  assert.equal(damage.some(f=>f.k==="SkillID" || f.k==="MonsterSkillId"),false);
  assert.equal(visible("DamageCheck","CheckWeapon",{CheckDamageValue:true}),false);
  assert.equal(visible("DamageCheck","CheckWeapon",{SkillIDs:[17,35]}),false);
  assert.equal(visible("DamageCheck","SkillIDs",{SkillIDs:[17,35]}),true);
  assert.equal(visible("DamageCheck","CheckWeapon",{SkillIDs:[]}),true);
  assert.equal(visible("DamageCheck","CheckTarget",{CheckWeapon:true}),false);
  assert.equal(visible("DamageCheck","WeaponId",{CheckWeapon:true}),true);
  for (const type of catalog.nativeTypes) assert.match(type.id,/^MOD\.Career_/);
});

test("career edits old adjustments in place and creates complete new extra dice entries", () => {
  const {fresh} = api.eventFields({model:{},bank,assembly:asm});
  const row = fresh("MOD.ChangeAttrData",[],true);
  assert.equal(api.growthFieldVisible("MOD.ChangeAttrData","RoleExAttr",row),false);
  assert.equal(api.growthFieldVisible("MOD.ChangeAttrData","ExDiceData",row),false);
  row.RoleExAttr = {Type:102,Value:"2"};
  assert.equal(api.growthFieldVisible("MOD.ChangeAttrData","RoleExAttr",row),true);
  const dice = fresh("MOD.ExDiceData",[],true);
  for (const key of ["ExploreSkill","HeroAttribute","ExtraAttribute"])
    assert.equal(dice[key].Type,0);
});
