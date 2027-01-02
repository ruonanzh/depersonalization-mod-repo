import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createItemBook, itemGroups } from "../.pi/lib/item-fields.ts";
import { openItem } from "../.pi/lib/item-document.ts";
import { newGameType } from "../.pi/lib/editor-types.ts";
import { sheetTextChanges } from "../.pi/lib/sheet-document.ts";

const book = createItemBook();
const source = readFileSync(new URL("../editors/shared/item-panel.js", import.meta.url), "utf8");
const actions = [];
const { panel, use } = runInNewContext(source + "\n({panel:sheetPanel,use:newItemUse})", {
  createSheetPanel: (_book, _snapshot, config) => config,
  sheetBook: book, sheetSnapshot: {}, itemGroups, newGameType, actions,
  doc: { Data: { __type: "MOD.ItemData,Project.Scripts.Runtime" } },
  sync() {}, render() {},
});

test("use and throw settings use native choices without duplicating event controls", () => {
  assert.equal(book.field("ConfigData").fixedOrder, true);
  for (const path of ["ConfigData[]", "ThrowConfigData"]) {
    const data = { LimitType: 1, TargetSelect: 2, UseTag: 1002, UsageCheck: [], TargetFilter: {}, ConfigResultFuncs: {}, ResultFuncs: {} };
    assert.deepEqual(book.childKeys(path, data).filter(key => key in data), ["LimitType", "TargetSelect", "UseTag"]);
    for (const key of ["LimitType", "TargetSelect", "UseTag"])
      assert.equal(book.field(path + "." + key).control, "enum");
    assert.ok(book.enums[book.field(path + ".TargetSelect").lookup][13]);
    assert.equal(book.field(path + ".TargetFilter.BuffId").lookup, "buff");
  }
  for (const path of ["EquipmentConfigData", "ThrowConfigData"])
    for (const key of ["DiceCheckType", "ResultCheckType"])
      assert.equal(book.field(path + "." + key).control, "enum");
});

test("adding a use keeps its assembly and creates independent result lists", () => {
  const a = use("MOD.ItemData,Project.Scripts.Runtime");
  assert.equal(a.__type, "MOD.EmptyItemInfoData,Project.Scripts.Runtime");
  assert.equal(a.LimitType, 2);
  a.ConfigResultFuncs.SuccessOpts.push({});
  assert.equal(use().ConfigResultFuncs.SuccessOpts.length, 0);
});

test("new descriptions use the appended index and the throw slot for localization", () => {
  const before = { ConfigData: [use()] };
  const after = { ConfigData: [...before.ConfigData, use()], ThrowConfigData: use(null, true) };
  for (const effect of [after.ConfigData[1], after.ThrowConfigData]) {
    assert.equal(effect.EnableOverrideDesc, false);
    assert.equal(effect.IgnoreInfoDesc, false);
    effect.EnableOverrideDesc = true;
    effect.OverrideDesc.InputText = "消耗一点充能。";
  }
  assert.equal(before.ConfigData[0].OverrideDesc.InputText, null);
  assert.deepEqual(sheetTextChanges("item", before, after).map(change => change.field),
    ["throwDescription", "useDescription.1"]);
});

test("toggling throwing preserves other flags and the existing throw effects through save", () => {
  const model = openItem(JSON.stringify({ Data: { value: { ItemId: 1, ItemType: 1, ItemAttrValue: [3, 6] } } }));
  const item = model.data.Data.value;
  function toggle(checked) {
    const path = "ItemAttrValue";
    const html = panel.custom({ path, r: book.field(path), v: item[path], parent: item, hint: () => "" });
    assert.match(html, /checkbox/);
    actions.at(-1)({ checked });
    assert.equal(!!panel.hidden("ThrowConfigData", item), !checked);
  }
  toggle(true);
  assert.equal(item.ThrowConfigData.ExploreSkill, 201);
  assert.equal(item.ThrowConfigData.LimitType, 1);
  item.ThrowConfigData.ConfigResultFuncs.SuccessOpts.push({ amount: 4 });
  toggle(false);
  assert.deepEqual(item.ItemAttrValue, [3, 6]);
  toggle(true);
  const saved = openItem(model.encode()).data.Data.value;
  assert.deepEqual(saved.ItemAttrValue, [3, 6, 5]);
  assert.equal(saved.ThrowConfigData.ConfigResultFuncs.SuccessOpts[0].amount, 4);
});

test("turning throwing off and back on restores the original flag order and file formatting", () => {
  const raw = JSON.stringify({ Data: { value: {
    ItemId: 1, ItemAttrValue: [3, 6, 5, 8], ThrowConfigData: { UsageCheck: [] },
  } } }, null, 2);
  const model = openItem(raw), parent = model.data.Data.value;
  const path = "ItemAttrValue";
  for (const checked of [false, true]) {
    panel.custom({ path, r: book.field(path), v: parent[path], parent, hint: () => "" });
    actions.at(-1)({ checked });
    if (!checked) assert.deepEqual(parent.ItemAttrValue, [3, 6, 8]);
  }
  assert.equal(model.encode(), raw);
});

test("the unequip toggle belongs to gear and leaves disassembly independent", () => {
  const path = "IsCantDisboard";
  const rule = book.field(path);
  assert.match(rule.name, /卸下/);
  assert.match(rule.help, /卸下/);
  assert.equal(rule.group, book.field("EnableEquipRequirements").group);
  for (const ItemType of [1, 2, 3])
    assert.equal(!!panel.hidden(path, { ItemType }), ItemType === 1);

  const Disassemble = { Items: { Type: 7, Ids: [10002] }, PartsCount: 2 };
  const model = openItem(JSON.stringify({ Data: { value: {
    ItemId: 1, ItemType: 3, IsCantDisboard: false, Disassemble,
  } } }));
  for (const enabled of [true, false]) {
    model.data.Data.value.IsCantDisboard = enabled;
    const saved = openItem(model.encode()).data.Data.value;
    const notes = [];
    panel.warnings(saved, notes);
    assert.deepEqual(notes, []);
    assert.equal(saved.IsCantDisboard, enabled);
    assert.deepEqual(saved.Disassemble, Disassemble);
  }
  const other = openItem(JSON.stringify({ Data: { value: {
    ItemId: 2, ItemType: 1, IsCantDisboard: true, Price: 1,
  } } }));
  other.data.Data.value.Price = 2;
  assert.equal(openItem(other.encode()).data.Data.value.IsCantDisboard, true);
});

test("equipment triggers, requirements and charging replacements are independent native lists", () => {
  const eq = "EquipmentConfigData.InfoDatas";
  for (const key of [eq, "EquipRequirements", "ReplaceChargingConfig"])
    assert.equal(book.field(key).control, "list");
  const trigger = book.newEntry(eq);
  assert.deepEqual(trigger, { DisableTrigger: false, TriggerType: 2, ItemCheckList: [], BaseOptions: [] });
  assert.deepEqual(book.childKeys(eq + "[]", trigger), ["TriggerType"]);
  assert.ok(book.enums[book.field(eq + "[0].TriggerType").lookup][33]);
  trigger.BaseOptions.push({});
  assert.deepEqual(book.newEntry("ReplaceChargingConfig"), { DisableTrigger: true, TriggerType: 0, ItemCheckList: [], BaseOptions: [] });
  assert.deepEqual(book.newEntry("EquipRequirements"), { ValueType: 0, Skill: 0, Minimum: 0 });
  assert.equal(panel.hidden("EquipRequirements", { ItemType: 3, EnableEquipRequirements: false }), true);
  assert.equal(panel.hidden("EquipRequirements", { ItemType: 3, EnableEquipRequirements: true }), false);
});
