import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const read = (file) => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const { types, structs, enums } = JSON.parse(read("battle-effects.json"));
const id = (t) => "BattleSkillEvent." + t;
const fields = (t) => Object.fromEntries(structs[id(t)].map((f) => [f.k, f]));
const params = vm.createContext({});
vm.runInContext(read("battle-params.js"), params);
const { battleEffectVisible: controls, changeStageAdjustment: change, changeBattleSwitch } = params;
const visible = (t, k, o) => controls(t.includes('.') ? t : id(t), k, o) !== false;

test("battle actions omit the empty placeholder and keep branches out of scalar parameters", () => {
  assert.equal(types.length, 108);
  assert.ok(!types.some((t) => t.id === id("EmptyBattleSkillBaseOption")));
  for (const { id, hint, name } of types) {
    assert.ok(hint && name && Array.isArray(structs[id]), id);
  }
  for (const [name, params] of Object.entries(structs)) {
    for (const p of params) {
      assert.ok(p.l && p.h && p.t, name + "." + p.k);
      assert.doesNotMatch(p.t, /BaseOption|QuickFlags|BaseCheck/);
    }
  }
  assert.equal(fields("BattleSkillRandomData").TarRandomValue.def, 1);
  assert.equal(fields("BatchDiceSequenceOption").Stages, undefined);
  assert.equal(fields("ConvertToGameOption").ModuleKey.t, "string");
});

test("multi-hit damage and hook effects retain their native types, defaults and buff references", () => {
  const t = "DirectDamageOption",
    d = fields(t);
  assert.equal(d.IsAwait.def, true);
  assert.equal(d.DamageCount.def, 1);
  assert.equal(d.Damage.t, "MOD.DamageData");
  assert.equal(d.DamageCountBuffId.ref, "Buff");
  assert.equal(d.BaseDamageBonus, undefined);
  assert.ok(visible(t, "DamageCount", {}));
  assert.ok(!visible(t, "DamageCount", { UseBuffLayerCount: true }));
  assert.ok(!visible(t, "DamageCount", { UseActiveCrazyTraitCount: true }));
  assert.ok(!visible(t, "BuffId", {}));
  assert.ok(visible(t, "BuffId", { IsBuffLayer: true }));
  assert.equal(fields("ExecutionerHookEffectOption").DamageOpt.t, id(t));
});

test("batch checks expose the matching skill, attribute and adjustment controls", () => {
  const t = "BatchDiceStageData",
    d = fields(t);
  assert.equal(d.CheckType.def, 1);
  assert.equal(d.CheckDifficulty.def, 2);
  assert.deepEqual(
    enums[d.CheckType.t].map(([value]) => value),
    [1, 2, 3],
  );
  assert.deepEqual(
    enums[d.CheckDifficulty.t].map(([value]) => value),
    [2, 5, 6],
  );
  for (const [i, name] of ["Skill", "Attr", "ExtraAttr"].entries()) {
    assert.equal(visible(t, name, { CheckType: 1 }), i === 0);
    assert.ok(visible(t, name, { CheckType: i + 1 }));
  }
  for (const [i, name] of ["CheckDifficulty", "PenaltyDiceCount", "FixedReductionValue"].entries()) {
    assert.equal(visible(t, name, {}), i === 0);
    assert.ok(visible(t, name, { CheckAdjustmentMode: i }));
  }
  assert.deepEqual(Object.keys(fields("BatchDiceResultRoutingData")), ["Mode"]);
});

test("buff changes switch between adding, removing a category and changing layers", () => {
  const t = "BuffChangeOption",
    remove = { ChangeType: 2, RemoveByEffectType: true };
  assert.ok(visible(t, "BuffId", { ChangeType: 1 }));
  assert.ok(!visible(t, "BuffId", remove));
  assert.ok(visible(t, "ExceptList", remove));
  assert.ok(!visible(t, "LayerValue", remove));
  assert.ok(visible(t, "LayerValue", { ChangeType: 3 }));
  assert.ok(!visible(t, "ExceptList", { ChangeType: 3 }));
  assert.equal(controls("MOD.Other", "BuffId", {}), undefined);
});

test("switching a stage adjustment clears only incompatible dice settings", () => {
  const t = id("BatchDiceStageData");
  const o = { CheckAdjustmentMode: 1, CheckDifficulty: 6, StageKey: "seawall" };
  change(t, "StageKey", o);
  assert.equal(o.CheckDifficulty, 6);
  change(t, "CheckAdjustmentMode", o);
  assert.equal(o.CheckDifficulty, 2);
  assert.equal(o.PenaltyDiceCount, 1);
  o.CheckAdjustmentMode = 2;
  change(t, "CheckAdjustmentMode", o);
  assert.equal(o.PenaltyDiceCount, 0);
  o.FixedReductionValue = 10;
  o.CheckAdjustmentMode = 0;
  change(t, "CheckAdjustmentMode", o);
  assert.equal(o.FixedReductionValue, 0);
  assert.equal(o.StageKey, "seawall");
});

const effect = "BattleSkillEvent.";
const field = (name, key) => structs[effect + name].find(f => f.k === key);

test("battle effects leave lists, checks and child actions to the event tree", () => {
  // MonsterBattleSkill 94 and 101, Magic 25
  assert.equal(field("NyarlathotepAvatarSkillOption", "SourceBuffId").ref, "Buff");
  assert.equal(field("NyarlathotepAvatarSkillOption", "SuccessOpts"), undefined);
  const repeat = "RepeatBattleSkillEffectByCheckOption";
  assert.equal(field(repeat, "PerRoundOptions"), undefined);
  assert.equal(field(repeat, "MaxTotalCount").def, 5);
  assert.equal(field(repeat, "CheckAttribute").def, 3);
  assert.equal(field(repeat, "FrontRowBuffId").ref, "Buff");
  assert.deepEqual(structs[effect + "ReselectTargetOption"], []);
  const summon = "SummonFireVampireSkillOption";
  assert.equal(field(summon, "Opt"), undefined);
  assert.equal(field(summon, "SummonOpt").t, effect + "AddSummonRoleOption");
  assert.deepEqual(field(summon, "SummonOpt").def, {});
  assert.equal(types.some(x => x.id === effect + "IgnoreFrontPositionDamageBonusOption" && x.add), true);
});

test("item filters, health recovery and presentation show the active branch", () => {
  // BattleSkill 1004, MonsterBattleSkill 129
  const item = field("OpenItemSelectOption", "ItemFilterList");
  assert.equal(item.list, true);
  assert.equal(visible(item.t, "DamageAttr", { FilterType: 0 }), false);
  assert.equal(visible(item.t, "DamageAttr", { FilterType: 1 }), true);
  assert.equal(visible(item.t, "TargetSelectList", { FilterType: 1 }), false);
  const recovery = effect + "RecoverOption";
  assert.equal(visible(recovery, "MaxHpRecoverRatio", {}), false);
  assert.equal(visible(recovery, "RecoverValue", { RecoverByMaxHpRatio: true }), false);
  assert.equal(visible(recovery, "RecoverValue", { RecoverByMaxHpRatio: false }), true);
  const action = effect + "PlayRoleAnimationOption";
  assert.equal(visible(action, "SpriteAnim", { RoleAnimationEffectShow: { EffectShows: [] } }), true);
  assert.equal(visible(action, "SpriteAnim", { RoleAnimationEffectShow: { EffectShows: [{}] } }), false);
  assert.equal(visible(effect + "TriggerWeaponThrowEffect", "GreatSuccessRatio", { Result: 1 }), true);
  assert.equal(visible(effect + "TriggerWeaponThrowEffect", "GreatSuccessRatio", { Result: 2 }), false);
  assert.equal(controls("MOD.Item_AddItemOption", "Items", {}), undefined);
});

test("bonus dice can use fixed counts, clues or a check round table", () => {
  const changes = field("RewardAndPunishDiceOption", "DiceChangeList");
  const type = changes.t;
  assert.equal(changes.list, true);
  assert.equal(enums[structs[type].find(f => f.k === "AddType").t].at(-1)[0], 8);
  assert.equal(visible(type, "DiceCount", {}), true);
  assert.equal(visible(type, "DiceCount", { UseCurrentClueCount: true }), false);
  assert.equal(visible(type, "ClueCountBase", { UseCurrentClueCount: true }), true);
  assert.equal(visible(type, "CustomRoundDiceTable", { UseCustomRoundDice: true }), false);
  assert.equal(visible(type, "CustomRoundDiceTable", { UseDiceCheckedCount: true, UseCustomRoundDice: true }), true);
  assert.equal(visible(type, "ExtraAttr", { AddType: 5 }), true);
  assert.equal(visible(type, "Skill", { AddType: 5 }), false);
});

test("switch between battle actions without clearing a previous skill choice", () => {
  const action = effect + "TriggerBattleActionEffect";
  const row = { TriggerBattleSkillEffect: true, BattleSkillId: 3, TriggerMagicEffect: true, MagicSkillId: 25 };
  changeBattleSwitch(action, "TriggerMagicEffect", row);
  assert.equal(visible(action, "BattleSkillId", row), false);
  assert.equal(visible(action, "MagicSkillId", row), true);
  row.TriggerBattleSkillEffect = true;
  changeBattleSwitch(action, "TriggerBattleSkillEffect", row);
  assert.equal(visible(action, "BattleSkillId", row), true);
  assert.equal(visible(action, "MagicSkillId", row), false);
  assert.equal(row.MagicSkillId, 25);
  assert.equal(row.BattleSkillId, 3);
});
