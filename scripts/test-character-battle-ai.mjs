import test from "node:test";
import assert from "node:assert/strict";
import { planBattleAi } from "../.pi/lib/character-battle-ai.ts";
import { parseEs3 } from "../.pi/lib/es3.ts";

function fixture() {
  const action = { IsMagic:false, IsMonster:true, Name:"原招", Id:12, PreferData:{ Priority:8, Type:1, BuffId:3 } };
  const AI = { CommonActions:[action, structuredClone(action), {...action, IsItemUsage:true}],
    FixedOrderAction:true, RandomAction:false, ReserveAfterSelect:false, Strategys:[{ Key:"进阶", Actions:[structuredClone(action)] }] };
  const skills = [{kind:"magic", id:12, source:"project", name:'术"式'}, {kind:"monster",id:9,source:"unknown",name:"?"}];
  const set = (row, key, value) => { row[key] = parseEs3('{"v":'+value+'}').v; };
  return { AI, change:(...args)=>planBattleAi({AI}, set, ...args, skills) };
}
test("common action slot changes preserve duplicate slots, strategy and target preferences", () => {
  const {AI,change} = fixture(), before = structuredClone(AI);
  change("ai.1.skill","monster:12","magic:12");
  change("ai.1.priority","8","-3");
  const expected = before.CommonActions[1];
  Object.assign(expected,{ IsMagic:true, IsMonster:false, Name:'术"式', Id:12 });
  expected.PreferData.Priority = -3;
  assert.deepEqual(AI,before);
});
test("common selection mode toggles independently of retention", () => {
  const {AI,change} = fixture();
  change("ai.mode","fixed","random");
  assert.equal(AI.RandomAction,true);
  assert.equal(AI.FixedOrderAction,false);
  change("ai.reserve","false","true");
  change("ai.mode","random","priority");
  assert.equal(AI.RandomAction,false);
  assert.equal(AI.ReserveAfterSelect,true);
});
test("invalid AI edits cannot change the config", () => {
  const {AI,change} = fixture(), before=structuredClone(AI);
  for (const args of [
    ["ai.mode","random","priority"],["ai.mode","fixed","other"],["ai.reserve","false","yes"],
    ["ai.1.skill","monster:12","monster:9"],["ai.1.skill","monster:12","magic:18"],
    ["ai.1.skill","character:12","magic:12"],["ai.2.skill","monster:12","magic:12"],
    ["ai.0.priority","8","2147483648"],["ai.0.priority","7","9"],["ai.3.priority","8","9"],
    ["ai.01.priority","8","9"],["ai.2.priority","8","9"],["ai.strategies.0.priority","8","9"],
  ]) assert.throws(()=>change(...args));
  assert.deepEqual(AI,before);
  AI.CommonActions = [];
  assert.throws(()=>change("ai.mode","fixed","random"));
  assert.throws(()=>planBattleAi({AI:null},()=>{}, "ai.mode","priority","random",[]));
});

test("simple preferences preserve skill, priority, filter data and special strategies", () => {
  const { AI } = fixture(), before = structuredClone(AI);
  const set = (row, key, value) => { row[key] = Number(value); };
  const change = (index, expected, next, enabled = true) => planBattleAi({ AI }, set,
    "ai." + index + ".preference", expected, next, [], (kind, id) => enabled && kind === "monster" && id === 12);
  change(0,"1","3");
  before.CommonActions[0].PreferData.Type = 3;
  assert.deepEqual(AI, before);
  assert.throws(() => change(0,"3","4",false), /INVALID_NPC_FIELDS/);
  assert.throws(() => change(2,"1","3"), /INVALID_NPC_FIELDS/);
  assert.throws(() => change("strategies.0","1","3"), /INVALID_NPC_FIELDS/);
  for (const type of [5,6,7,8,-1,"1",undefined]) {
    AI.CommonActions[0].PreferData.Type = type;
    assert.throws(() => change(0,String(type),"2"), /INVALID_NPC_FIELDS/);
  }
});
