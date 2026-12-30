import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { newGameType } from "../.pi/lib/editor-types.ts";

const read = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const family = name => "BattleSkillEvent." + name;
const detail = family("SelfValueCheck+SelfValueCheckData");
function editor() {
  const game = JSON.parse(read("event-catalog.json"));
  const buff = JSON.parse(read("buff-catalog.json"));
  const checks = JSON.parse(read("battle-checks.json"));
  const eventCatalog = {
    types: game.types,
    nativeTypes: checks.types,
    structs: { ...game.structs, ...buff.structs, ...checks.structs },
    enums: { ...game.enums, ...buff.enums, ...checks.enums },
  };
  const { fresh } = runInNewContext(read("event-fields.js") + "\neventFields({ model: {}, bank: {}, assembly })", {
    eventCatalog, newGameType, assembly: "MOD.MagicData,Project.Scripts.Runtime",
  });
  return { ...checks, fresh, make: name => fresh(family(name)) };
}

test("battle checks use the saved fields and leave nested native checks to the event card", () => {
  const { types, make, fresh } = editor();
  const check = make("CheckListOption");
  assert.equal(check.__type, "BattleSkillEvent.CheckListOption,Project.Scripts.Runtime");
  assert.equal(check.AnyReach, false);
  assert.equal(check.PassMode, undefined);
  assert.equal(check.Checks, undefined);
  assert.equal(make("ConvertToGameBranchCheck").Check, undefined);
  assert.equal(make("TargetBehaviorCheck").CheckType, 1);
  assert.equal(make("BattleCanEscapeCheck").Id, undefined);
  assert.equal(make("BulletOrChargeCheck").LeastBulletOrCharge, 1);
  assert.equal(fresh("MOD.Skill_ExtraDiceCountCheck").Condition.Count, 1);
  assert.equal(types.some(t => t.id === family("EmptyBattleSkillBaseCheck")), false);
});

test("battle filters and value checks create independent nested drafts", () => {
  const { fresh, make, structs } = editor();
  const check = make("FilterCheck");
  check.SelfTraitFilter.TraitFilter.push({ TraitId: 9 });
  assert.equal(make("FilterCheck").SelfTraitFilter.TraitFilter.length, 0);
  const value = make("SelfValueCheck");
  value.ValueCheckList.push(fresh(detail, [], true));
  assert.equal(value.ValueCheckList[0].MaxValueRatio, 1);
  assert.equal(make("SelfValueCheck").ValueCheckList.length, 0);
  assert.equal(structs[detail].find(f => f.k === "BuffId").ref, "Buff");
  assert.equal(structs[family("TargetRoleCheck")].find(f => f.k === "Target").ref, "Charator");
});

test("battle checks show the right skill table and parameters for the selected mode", () => {
  const { visible, ref } = runInNewContext(read("battle-check-params.js") + "\n" + read("buff-params.js") +
    "\n({visible: battleCheckVisible, ref: buffReference})");
  const action = family("CheckBattleActionOption");
  assert.equal(editor().structs[action].find(f => f.k === "SkillId").ref, undefined);
  assert.equal(ref(action, "SkillId", {}), "BattleSkill");
  assert.equal(ref(action, "SkillId", { CheckMonsterSkill: true }), "MonsterBattleSkill");
  assert.equal(ref(action, "SkillId", { CheckMagicSkill: true }), "Magic");
  assert.equal(visible(action, "SkillId", { CheckId: true, CheckLastUseRecord: true, CheckHaveLastRecord: true }), false);
  assert.equal(visible(family("ItemChargingCheck"), "ItemId", { CheckMasterWeapon: true }), false);
  assert.equal(visible(family("TargetAttrCheck"), "TargetValue", { CompareWithMaxValue: true }), false);
  assert.equal(visible(detail, "CompareValue", { CheckType: 3, CheckBuffLayer: false }), false);
  assert.equal(visible(detail, "CompareValue", { CheckType: 3, CheckBuffLayer: true }), true);
  assert.equal(visible(detail, "Skill", { CheckType: 1 }), true);
});

test("battle filters and record comparisons use the shared parameter controls", () => {
  const visible = runInNewContext(read("buff-params.js") + "\nbuffFieldVisible");
  assert.equal(visible(family("BattleRecordCheck"), "Not", { IsCompareValue: true }), false);
  assert.equal(visible(family("BattleRecordCheck"), "CompareType", { IsCompareValue: false }), false);
  assert.equal(visible(family("FilterCheck"), "SelfTraitFilter", { FilterType: 2 }), false);
  assert.equal(visible(family("FilterCheck"), "SelfItemFilter", { FilterType: 2 }), true);
});

test("changing the kind of value keeps old attributes from overriding the new comparison", () => {
  const change = runInNewContext(read("battle-check-params.js") + "\nbattleCheckChange");
  const item = { CheckType: 1, Attribute: 2, Skill: 11, ExtraAttr: 0, CompareWithMaxValue: true };
  change(detail, "CheckType", item);
  assert.equal(item.Attribute, 0);
  assert.equal(item.Skill, 11);
  assert.equal(item.CompareWithMaxValue, true);
  item.CheckType = 3;
  change(detail, "CheckType", item);
  assert.equal(item.CompareWithMaxValue, false);
  assert.equal(item.Skill, 0);
});
