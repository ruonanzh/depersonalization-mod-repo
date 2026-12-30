import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (name) => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const { types, structs, enums } = JSON.parse(read("item-effects.json"));
const params = vm.createContext({});
vm.runInContext(read("item-params.js"), params);
const { itemEffectVisible: visible, itemEffectReference: reference } = params;

test("item options expose editable fields without duplicating nested event branches", () => {
  // Game 10121, 10628, 10646 and MDJX 458489040 have conditional outcomes.
  assert.deepEqual(structs["MOD.Item_CheckOption"], []);
  assert.deepEqual(structs["MOD.Item_ConvertToGameOption"], []);
  assert.deepEqual(structs["MOD.Item_ToGameFuntionOption"], []);
  assert.deepEqual(structs["MOD.MechanicalCoreSummonOption"], []);
  const field = (id, k) => structs["MOD.Item_" + id].find((f) => f.k === k);
  assert.equal(field("GrowUpCheck", "Opt"), undefined);
  assert.equal(field("GrowUpCheck", "State").t, "MOD.EItemUpState");
  assert.equal(field("DiceCheckOption", "DiceConfig").t, "MOD.DiceCheckConfigData");
  assert.equal(field("DiceCheckOption", "GreatSuccessOptions"), undefined);
  assert.equal(field("DamageOption", "DamageRatio").def, 1);
  assert.equal(field("AddAttrMaxValueOption", "AddValue").def, "1");
  assert.equal(field("AddBuffOption", "BuffList").ref, "Buff");
  assert.equal(field("AddBuffOption", "BuffList").list, true);
  assert.equal(field("DestoryItemOption", "IsSelf").def, true);
  assert.equal(types.some((x) => x.id === "MOD.EmptyItemOption"), false);
  for (const { id } of types) assert.ok(Array.isArray(structs[id]), id);
});

test("item targets and battle skill lookups follow the player's choices", () => {
  const damage = "MOD.Item_DamageOption";
  assert.equal(visible(damage, "TargetType", {}), false);
  assert.equal(visible(damage, "TargetType", { OverrideTarget: true }), true);
  for (const [type, key] of [
    ["MOD.Item_CoverBattleSkillOption", "OrginSkill"],
    ["MOD.Item_CoverBattleSkillOption", "CoverSkill"],
    ["MOD.Item_HideBattleSkillOption", "SkillId"],
  ]) {
    assert.equal(reference(type, key, {}), "BattleSkill");
    assert.equal(reference(type, key, { IsMonsterSkill: true }), "MonsterBattleSkill");
  }
  assert.equal(reference("MOD.Item_ChargingOption", "ItemId", {}), undefined);
});

test("switching a record from counting to random reveals the guarantee only after setting a threshold", () => {
  const record = "MOD.Item_SaveRecordOption";
  assert.equal(visible(record, "Value", { Result: 4 }), true);
  assert.equal(visible(record, "Value", { Result: 2 }), false);
  assert.equal(visible(record, "RandomList", { Result: 2 }), true);
  assert.equal(visible(record, "FinalFixedValue", { Result: 2, RecordCount: 0 }), false);
  assert.equal(visible(record, "FinalFixedValue", { Result: 2, RecordCount: 3 }), true);
  assert.equal(visible(record, "FinalFixedValue", { Result: 4, RecordCount: 3 }), false);
});

test("equipment rules expose their own fields, including counter display in item 10820", () => {
  const rule = "MOD.EquipmentRuleData";
  for (const kind of [0, 1, 3, 5, 8, 10, 11, 12, 14, 15, 16, 17, 18, 19, 21, 22, 23]) {
    assert.ok(enums["MOD.EquipmentRuleKind"].some(([value]) => value === kind), String(kind));
  }
  assert.equal(visible(rule, "CounterLabel", { Kind: 19 }), true);
  assert.equal(visible(rule, "Damage", { Kind: 19 }), false);
  assert.equal(visible(rule, "Damage", { Kind: 17 }), true);
  assert.equal(visible(rule, "CounterLabel", { Kind: 17 }), false);
  assert.equal(visible(rule, "BuffIds", { Kind: 23 }), true);
  assert.equal(visible(rule, "BuffIds", { Kind: 1 }), false);
});
