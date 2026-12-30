import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { openItem } from "../.pi/lib/item-document.mjs";
import { newGameType } from "../.pi/lib/editor-types.ts";

const read = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const game = JSON.parse(read("event-catalog.json"));
const buff = JSON.parse(read("buff-catalog.json"));
test("Item conditions can narrow the skill or record without clearing inactive values", () => {
  const visible = runInNewContext(read("buff-params.js") + "\nbuffFieldVisible");
  assert.equal(visible("ItemEvent.UseMagicCheck", "MagicId", { IsAllMagic: true }), false);
  assert.equal(visible("ItemEvent.ExploreSucCheck", "CheckSkillId", { AnyDiceCheck: true }), false);
  assert.equal(visible("ItemEvent.ItemRecordCheck", "Value", { ContrastType: 2 }), true);
  assert.equal(visible("ItemEvent.Item_FilterCheck", "SelfTraitFilter", { FilterType: 2 }), false);
});
function editor(assembly) {
  const checks = JSON.parse(read("item-checks.json"));
  const catalog = {
    types: game.types,
    nativeTypes: checks.types,
    structs: { ...game.structs, ...buff.structs, ...checks.structs },
    enums: { ...game.enums, ...buff.enums, ...checks.enums },
  };
  const { fresh } = runInNewContext(read("event-fields.js") + "\neventFields({ model: {}, bank: {}, assembly })", {
    eventCatalog: catalog, newGameType, assembly,
  });
  return { checks, catalog, make: name => fresh("ItemEvent." + name) };
}

test("native item checks create separate filters and a trait reference in the item's assembly", () => {
  const { make, checks } = editor("MOD.ItemData,Project.Scripts.Runtime");
  const first = make("Item_FilterCheck"), second = make("Item_FilterCheck");
  assert.equal(first.__type, "ItemEvent.Item_FilterCheck,Project.Scripts.Runtime");
  first.SelfItemFilter.ItemFilter.push({ FilterType: 0, ItemId: 10153 });
  assert.equal(second.SelfItemFilter.ItemFilter.length, 0);
  assert.equal(make("ItemTraitCheck").Id.Type, 4);
  assert.equal(make("ItemRecordCompareCheck").MissingAsZero, true);
  assert.equal(make("BuffCheck").IsExit, true);
  for (const [id, key, ref] of [
    ["BuffCheck", "Id", "Buff"], ["BattleEnemyCharacterIdCheck", "CharacterId", "Charator"],
    ["UseBattleSkillCheck", "SkillId", "BattleSkill"], ["UseMagicCheck", "MagicId", "Magic"],
  ]) assert.equal(checks.structs["ItemEvent." + id].find(f => f.k === key).ref, ref);
});

test("item comparisons offer only the operators the game evaluates", () => {
  const { checks, catalog } = editor("MOD.ItemData,Assembly-CSharp");
  function choices(name, key) {
    const type = checks.structs["ItemEvent." + name].find(f => f.k === key).t;
    return catalog.enums[type].map(([n]) => n);
  }
  for (const name of ["ClueNumCheck", "RoleAttrCheck", "ExploreSucCheck"])
    assert.deepEqual(choices(name, name === "RoleAttrCheck" ? "Type" : "TarType"), [0, 1, 2, 3, 4]);
  assert.deepEqual(choices("ItemRecordCheck", "ContrastType"), [0, 1, 2, 3]);
  assert.deepEqual(choices("ItemCharingCheck", "CompareType"), [0, 1, 2, 3, 4, 5]);
});

test("an equipment check preserves legacy data and avoids the editor-only condition placeholder", () => {
  const { make, checks } = editor("MOD.ItemData,Assembly-CSharp");
  const existing = { __type: "ItemEvent.EnemyDeathCheck,Assembly-CSharp", IsAllDeath: false, Not: true, Id: 0 };
  const item = { ItemId: 2008, EquipmentConfigData: { InfoDatas: [{ ItemCheckList: [existing] }] } };
  const doc = openItem(JSON.stringify({ Data: { value: item } }));
  const list = doc.data.Data.value.EquipmentConfigData.InfoDatas[0].ItemCheckList;
  list.push(make("MechanicalCoreUseCheck"));
  const after = JSON.parse(doc.encode()).Data.value.EquipmentConfigData.InfoDatas[0].ItemCheckList;
  assert.deepEqual(after, [existing, { __type: "ItemEvent.MechanicalCoreUseCheck,Assembly-CSharp" }]);
  assert.ok(!checks.types.some(row => row.id === "ItemEvent.EmptyBaseItemCheck"));
  assert.ok(!checks.structs["ItemEvent.EnemyDeathCheck"].some(f => f.k === "Id"));
  for (const { id, k, name, hint } of checks.types) {
    assert.equal(k, 0);
    assert.ok(name && hint);
    for (const field of checks.structs[id]) assert.ok(field.l && field.h, id + "." + field.k);
  }
});
