import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { newGameType } from "../.pi/lib/editor-types.ts";
import { buffTargetFields } from "../.pi/lib/combat-effects.mjs";

const source = (file) => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const eventCatalog = JSON.parse(source("event-catalog.json"));
const remove = "MOD.Buff_RemoveSelfOption";
const legacy = "MOD.Buff_BuffLayerOption";
const buffCatalog = JSON.parse(source("buff-catalog.json"));
Object.assign(eventCatalog.structs, buffCatalog.structs);
Object.assign(eventCatalog.enums, buffCatalog.enums);
const { eventFields, eventModel } = runInNewContext(
  source("event-model.js") + "\n" + source("event-fields.js") + "\n({eventFields, eventModel})",
  {
    eventCatalog,
    buffCatalog,
    structuredClone,
    newGameType,
    buffLegacyEntries: (k) => (k ? [{ k, id: legacy, name: "调整层数", group: "状态" }] : []),
    buffLegacyCreate: (id) => ({ __type: newGameType(id), IsSelf: true }),
  },
);

test("Buff selection searches its own effects and reuses legacy factories", () => {
  const bank = { Item: {} };
  const list = {},
    search = { focus() {} };
  const fields = eventFields({
    bank,
    model: eventModel([], bank, []),
    assembly: "MOD.BuffTableData,Project.Scripts.Runtime",
    $: (s) => ({ ".dlist": list, ".dcats": {}, "#typeQuery": search })[s],
    esc: String,
    ic: String,
    modal() {},
    dialog: { classList: { add() {} } },
  });
  let result;
  const pick = (term) => {
    search.value = term;
    search.oninput();
    const id = list.innerHTML.match(/data-type-index="(\d+)"/)[1];
    list.onclick({ target: { closest: () => ({ dataset: { typeIndex: id } }) } });
  };
  fields.chooseBuff(1, (x) => (result = x));
  assert.doesNotMatch(list.innerHTML, /探索房未见实例|复用已有步骤/);
  pick("移除当前状态");
  assert.equal(result.__type, remove + ",Project.Scripts.Runtime");
  pick("调整层数");
  assert.equal(result.IsSelf, true);
  fields.chooseBuff(1, () => {}, remove);
  assert.doesNotMatch(list.innerHTML, /调整层数/);
});

const { buffFieldVisible, buffReference, buffModeFields } = runInNewContext(
  source("buff-params.js") + "\n({buffFieldVisible, buffReference, buffModeFields})",
  { buffTargetFields },
);

test("Direct effects omit unused IDs, and new grab effects keep the game's defaults", () => {
  const bank = { Item: {} };
  const fields = eventFields({ bank, model: eventModel([], bank, []) });
  const create = (name) => fields.fresh("MOD.Buff_" + name);
  for (const name of ["ForgetBuff", "ComaBuff", "RandomSelectSkillAndTargetOption", "ForceDodgeOption"]) {
    const effect = create(name);
    assert.equal(effect?.__type?.split(",")[0], "MOD.Buff_" + name);
    assert.ok(!("Id" in effect));
  }
  assert.equal(create("ClearGrabRelationOption").RestoreRolePosition, true);
  assert.equal(create("GrabRelationCheck").RequireBidirectionalRelation, true);
  assert.equal(create("OpposeResultLogOption").OpposeTarget, 29);
});

test("Special effects hide inactive fields without clearing their saved values", () => {
  const cases = [
    ["MOD.Buff_FlashLightEffectOption", "TriggerRemoveEffect", "RewardDiceCount"],
    ["MOD.Buff_WildMaskEffectOption", "IsRemove", "AddSkillValue"],
    ["MOD.Buff_OralLiquidEffectOption", "IsLoad", "Luck"],
  ];
  for (const [type, key, field] of cases) {
    const row = { [key]: true, [field]: 7 };
    assert.ok(!buffFieldVisible(type, field, row), field);
    row[key] = false;
    assert.ok(buffFieldVisible(type, field, row));
    assert.equal(row[field], 7);
  }
});

test("New Buff checks include both dice, with no quick options selected", () => {
  const bank = { Item: {} };
  const fields = eventFields({ bank, model: eventModel([], bank, []) });
  const dice = fields.fresh("MOD.Buff_DiceCheckOption").DiceConfig;
  assert.equal(dice.SelfDiceData?.QuickConfigFlags, 0);
  assert.equal(dice.TargetDiceData?.QuickConfigFlags, 0);
  assert.ok(!buffFieldVisible("MOD.DiceCheckElementData", "QuickConfigFlags", dice.SelfDiceData));
});

test("Damage controls and reference lists follow the selected Buff type", () => {
  const damage = "MOD.Buff_ChangeAddOrReducePercentOption";
  const row = { ChangeByValue: false };
  assert.equal(buffFieldVisible(damage, "Percent", row), true);
  row.ChangeByValue = true;
  assert.equal(buffFieldVisible(damage, "Percent", row), false);
  assert.equal(buffFieldVisible(damage, "ChangeValue", row), true);
  assert.equal(buffReference("MOD.Buff_BattleSkillSkipDiceOption", "Id", { IsMagic: true }), "Magic");
  assert.equal(buffReference("MOD.Buff_DisableBuffOption", "Id", {}), undefined);
  assert.equal(buffCatalog.structs["MOD.DisableBuffElementData"].find((f) => f.k === "Id").ref, "Buff");
  assert.equal(
    buffReference("MOD.Buff_MultiSourceDamageOption", "SourceSkillId", { SourceIsMonsterSkill: true }),
    "MonsterBattleSkill",
  );
});

test("Filters show the selected entity and target, leaving inactive settings alone", () => {
  const t = "BattleSkillEvent.BattleRoleFilter+RoleFilterData";
  const row = { FilterType: 3, BuffId: 111, RoleId: 10 };
  assert.ok(buffFieldVisible(t, "BuffId", row));
  assert.ok(!buffFieldVisible(t, "RoleId", row));
  row.FilterType = 18;
  assert.ok(buffFieldVisible(t, "RoleId", row));
  assert.ok(!buffFieldVisible(t, "BuffId", row));
  assert.equal(row.BuffId, 111);
  const target = "MOD.BaseBuffOption+BuffTargetAdditionalData";
  assert.ok(buffFieldVisible(target, "CharacterIds", {}, 8));
  assert.ok(!buffFieldVisible(target, "CharacterIds", {}, 11));
});

test("Switching a value check to layers changes just the native mode fields", () => {
  const row = { CompareValue: 5, Buff_SelfValueCheckQuickFlags: 8 };
  const id = "MOD.Buff_SelfValueCheck";
  const select = (n) =>
    buffModeFields(id, row, (label, k, value, choices, change) => {
      if (k === "CompareWithMaxValue") change(n);
    });
  select(4);
  assert.equal(row.Buff_SelfValueCheckQuickFlags, 12);
  assert.equal(buffFieldVisible(id, "CompareValue", row), false);
  select(0);
  assert.equal(row.Buff_SelfValueCheckQuickFlags, 8);
  assert.equal(row.CompareValue, 5);
});
