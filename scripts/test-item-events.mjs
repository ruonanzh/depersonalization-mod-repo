import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createItemBook } from "../.pi/lib/item-fields.mjs";
import { openItem } from "../.pi/lib/item-document.mjs";
import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";
import { hiddenStoryFields } from "../.pi/lib/story-event-text.ts";

const book = createItemBook();
function api() {
  const source = readFileSync(new URL("../editors/shared/item-events.js", import.meta.url), "utf8");
  return vm.runInNewContext(source + "\n({itemStoryLists, itemStorySlots, newItemBridge})", {
    sheetPanel: {}, gameTypeName, newGameType, hiddenStoryFields,
  });
}
const tag = name => name + ",Project.Scripts.Runtime";
const step = () => ({ __type: tag("MOD.Item_ConvertToGameOption"), Opts: [] });
const file = fields => openItem(JSON.stringify({ Data: { value: { __type: tag("MOD.ItemData"), ItemId: 1, ...fields } } }));

test("Acquisition uses native checks and separate pass/fail lists, without changing use indices", () => {
  assert.equal(book.field("GetItemOpts").control, "list");
  assert.equal(book.field("ConfigData").fixedOrder, true);
  const row = book.newEntry("GetItemOpts");
  assert.deepEqual(row, { Checks: [], SuccessOpts: [], FailOpts: [] });
  const { itemStoryLists, itemStorySlots, newItemBridge } = api();
  const f = file({ GetItemOpts: [row] });
  const item = f.data.Data.value;
  const lists = itemStoryLists(item.GetItemOpts[0], "Data.value.GetItemOpts[0]", true);
  const check = newItemBridge(lists[0], item.__type);
  check.Check = { __type: tag("RecordCheck"), Key: "第一幕" };
  lists[0].append(check);
  lists[1].append(newItemBridge(lists[1], item.__type));
  lists[2].append(newItemBridge(lists[2], item.__type, true));
  const slots = itemStorySlots(lists);
  assert.equal(slots[0].single, "Check");
  assert.equal(slots[2].steps, "Opts");
  assert.equal(slots[2].path, "Data.value.GetItemOpts[0].FailOpts[0]");
  const saved = openItem(f.encode()).data.Data.value.GetItemOpts[0];
  assert.equal(saved.Checks[0].__type, tag("ItemEvent.Item_ConvertToGameBranchCheck"));
  assert.equal(saved.SuccessOpts[0].__type, tag("MOD.Item_ConvertToGameOption"));
  assert.equal(saved.FailOpts[0].__type, tag("MOD.Item_ToGameFuntionOption"));
});

test("Use and throw prefer live results over cached copies, including conditional effects inside a branch", () => {
  const { itemStoryLists, itemStorySlots } = api();
  const nested = { __type: tag("MOD.Item_CheckOption"), Checks: [], SuccessOpts: [step()], FailOpts: [] };
  const base = { ResultFuncs: { 2: [step()] }, ConfigResultFuncs: { SuccessOpts: [nested], GreatFailOpts: [step()], IgnoreGreatResult: false } };
  const f = file({ ConfigData: [base], ItemAttrValue: [5], ThrowConfigData: base });
  const before = f.encode();
  const item = f.data.Data.value;
  const use = item.ConfigData[0];
  const root = "Data.value.ConfigData[0]";
  let slots = itemStorySlots(itemStoryLists(use, root));
  assert.equal(slots.length, 1);
  assert.equal(slots[0].path, root + ".ConfigResultFuncs.SuccessOpts[0].SuccessOpts[0]");
  assert.equal(f.encode(), before);
  slots[0].remove();
  item.ThrowConfigData.ConfigResultFuncs.IgnoreGreatResult = true;
  slots = itemStorySlots(itemStoryLists(item.ThrowConfigData, "Data.value.ThrowConfigData"));
  assert.equal(slots.length, 2);
  assert.equal(slots[1].path, "Data.value.ThrowConfigData.ConfigResultFuncs.GreatFailOpts[0]");
  slots[1].row.Opts.push({ __type: tag("GamePlayEvent.DelayOption"), Duration: 1 });
  const saved = openItem(f.encode()).data.Data.value;
  assert.equal(saved.ConfigData[0].ConfigResultFuncs.SuccessOpts[0].SuccessOpts.length, 0);
  assert.equal(saved.ThrowConfigData.ConfigResultFuncs.GreatFailOpts[0].Opts.length, 1);
  assert.deepEqual(saved.ConfigData[0].ResultFuncs, base.ResultFuncs);
  assert.deepEqual(saved.ThrowConfigData.ResultFuncs, base.ResultFuncs);
});

test("Legacy dice dictionaries and dormant branches remain intact", () => {
  const { itemStoryLists, itemStorySlots } = api();
  const f = file({ ConfigData: [{ ConfigResultFuncs: null, ResultFuncs: { 2: [{ untouched: 1 }, step()] } }] });
  const root = "Data.value.ConfigData[0]";
  const lists = itemStoryLists(f.data.Data.value.ConfigData[0], root);
  assert.equal(itemStorySlots(lists)[0].path, root + ".ResultFuncs.2[1]");
  lists.find(x => x.path.endsWith(".4")).append(step());
  const use = openItem(f.encode()).data.Data.value.ConfigData[0];
  assert.equal(use.ConfigResultFuncs, null);
  assert.deepEqual(use.ResultFuncs, { 2: [{ untouched: 1 }, step()], 4: [step()] });
});
