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
  const read = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
  const source = ["event-model.js", "native-events.js", "item-events.js"].map(read).join("\n");
  return vm.runInNewContext(source + "\n({row:itemEventRow, insert:itemInsert, eventModel})", {
    sheetPanel: {}, gameTypeName, newGameType, hiddenStoryFields,
    itemTypes: new Map(["item-checks", "item-effects"]
      .flatMap(name => JSON.parse(read(name + ".json")).types).map(t => [t.id, t])),
    eventCatalog: JSON.parse(read("event-catalog.json")),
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
  const { row: build, insert } = api();
  const f = file({ GetItemOpts: [row] });
  const item = f.data.Data.value;
  const root = "Data.value.GetItemOpts[0]";
  const buildTree = () => build(item.GetItemOpts[0], root, "获得").node;
  const tree = buildTree();
  insert(tree.addCheck, { __type: tag("ItemEvent.Item_ConvertToGameBranchCheck"), Check: { __type: tag("RecordCheck"), Key: "第一幕" } });
  insert(tree.branches[0].addEffect, step());
  insert(tree.branches[1].addEffect, { __type: tag("MOD.Item_ToGameFuntionOption"), Opts: [] });
  const rebuilt = buildTree();
  assert.equal(rebuilt.checks[0].scenario, "check");
  assert.equal(rebuilt.checks[0].removeWithCheck, true);
  assert.equal(rebuilt.branches[1].children[0].scenario, "steps");
  assert.equal(rebuilt.branches[1].children[0].path, root + ".FailOpts[0]");
  const saved = openItem(f.encode()).data.Data.value.GetItemOpts[0];
  assert.equal(saved.Checks[0].__type, tag("ItemEvent.Item_ConvertToGameBranchCheck"));
  assert.equal(saved.SuccessOpts[0].__type, tag("MOD.Item_ConvertToGameOption"));
  assert.equal(saved.FailOpts[0].__type, tag("MOD.Item_ToGameFuntionOption"));
});

test("Use and throw prefer live results over cached copies, including conditional effects inside a branch", () => {
  const { row, insert } = api();
  const nested = { __type: tag("MOD.Item_CheckOption"), Checks: [], SuccessOpts: [step()], FailOpts: [] };
  const base = { ResultFuncs: { 2: [step()] }, ConfigResultFuncs: { SuccessOpts: [nested], GreatFailOpts: [step()], IgnoreGreatResult: false } };
  const f = file({ ConfigData: [base], ItemAttrValue: [5], ThrowConfigData: base });
  const before = f.encode();
  const item = f.data.Data.value;
  const use = item.ConfigData[0];
  const root = "Data.value.ConfigData[0]";
  const tree = row(use, root, "使用").node;
  assert.equal(tree.branches.length, 2);
  const success = tree.branches[0].children[0].branches[0];
  assert.equal(success.children[0].path, root + ".ConfigResultFuncs.SuccessOpts[0].SuccessOpts[0]");
  assert.equal(f.encode(), before);
  success.raw.splice(0, 1);
  item.ThrowConfigData.ConfigResultFuncs.IgnoreGreatResult = true;
  const great = row(item.ThrowConfigData, "Data.value.ThrowConfigData", "投掷").node.branches[3];
  assert.equal(great.children[0].path, "Data.value.ThrowConfigData.ConfigResultFuncs.GreatFailOpts[0]");
  great.children[0].raw.Opts.push({ __type: tag("GamePlayEvent.DelayOption"), Duration: 1 });
  const saved = openItem(f.encode()).data.Data.value;
  assert.equal(saved.ConfigData[0].ConfigResultFuncs.SuccessOpts[0].SuccessOpts.length, 0);
  assert.equal(saved.ThrowConfigData.ConfigResultFuncs.GreatFailOpts[0].Opts.length, 1);
  assert.deepEqual(saved.ConfigData[0].ResultFuncs, base.ResultFuncs);
  assert.deepEqual(saved.ThrowConfigData.ResultFuncs, base.ResultFuncs);
});

test("Legacy dice dictionaries and dormant branches remain intact", () => {
  const { row, insert } = api();
  const f = file({ ConfigData: [{ ConfigResultFuncs: null, ResultFuncs: { 2: [{ untouched: 1 }, step()] } }] });
  const root = "Data.value.ConfigData[0]";
  const lists = row(f.data.Data.value.ConfigData[0], root, "使用").node.branches;
  assert.equal(lists[0].children[1].path, root + ".ResultFuncs.2[1]");
  insert(lists.find(x => x.path.endsWith(".4")).addEffect, step());
  const use = openItem(f.encode()).data.Data.value.ConfigData[0];
  assert.equal(use.ConfigResultFuncs, null);
  assert.deepEqual(use.ResultFuncs, { 2: [{ untouched: 1 }, step()], 4: [step()] });
});

test("Equipped and charge replacement events combine grouped checks, single effects and nested story steps", () => {
  const { row, insert, eventModel } = api();
  for (const key of ["EquipmentConfigData.InfoDatas", "ReplaceChargingConfig"]) {
    const data = {}, root = "Data.value." + key + "[0]";
    const build = () => row(data, root, "装备");
    const start = build().node;
    assert.deepEqual(data, {});
    insert(start.addCheck, { __type: tag("ItemEvent.Item_UnionCheck") });
    insert(build().node.checks[0].addGroup, []);
    insert(build().node.checks[0].branches[0].addCheck, { __type: tag("ItemEvent.MechanicalCoreUseCheck") });
    insert(start.addEffect, { __type: tag("MOD.Item_GrowUpCheck") });
    const single = build().node.children[0].branches[0].branches[0];
    assert.equal(single.single, true);
    insert(single.addEffect, { __type: tag("MOD.Item_DiceCheckOption") });
    const dice = build().node.children[0].branches[0].branches[0].children[0];
    insert(dice.branches.find(x => x.path.endsWith(".GreatSuccessOptions")).addEffect, step());
    assert.equal(data.ItemCheckList[0].Checks[0][0].__type, tag("ItemEvent.MechanicalCoreUseCheck"));
    assert.equal(data.BaseOptions[0].Opt.GreatSuccessOptions[0].__type, step().__type);
    const nodes = eventModel([build()], {}, []).nodes;
    assert.equal(nodes.find(n => n.scenario)?.path, root + ".BaseOptions[0].Opt.GreatSuccessOptions[0]");
  }
});

test("The old growth placeholder in 3014 stays empty until an effect is added", () => {
  const { row, insert } = api();
  const growth = { __type: tag("MOD.Item_GrowUpCheck"), Opt: { SourceKey: null } };
  const data = { ResultFuncs: { 2: [growth] } };
  const tree = row(data, "Data.value.ConfigData[0]", "使用").node;
  const extra = tree.branches[0].children[0].branches[0].branches[0];
  assert.equal(extra.children.length, 0);
  assert.deepEqual(growth.Opt, { SourceKey: null });
  insert(extra.addEffect, step());
  assert.deepEqual(growth.Opt, step());
});

test("A missing result configuration stays absent until a player adds an effect", () => {
  const { row, insert } = api();
  const data = {};
  const r = row(data, "Data.value.ConfigData[1]", "使用");
  assert.deepEqual(data, {});
  insert(r.node.branches[0].addEffect, step());
  assert.equal(data.ConfigResultFuncs.SuccessOpts.length, 1);
  assert.equal(data.ResultFuncs, undefined);
});

test("Item cards identify the affected status and the actual charge change before opening the dialog", () => {
  const { row } = api();
  const r = row({
    ItemCheckList: [{ __type: tag("ItemEvent.BuffCheck"), Id: 147, IsExit: false }],
    BaseOptions: [
      { __type: tag("MOD.Item_AddBuffOption"), BuffList: [147] },
      { __type: tag("MOD.Item_ChargingOption"), IsSelf: true, Value: 3, CalculateType: 3 },
    ],
  }, "Data.value.EquipmentConfigData.InfoDatas[0]", "装备时", { Buff: { 147: "专注" } });
  assert.match(r.node.checks[0].detail, /没有.*专注/);
  assert.match(r.node.children[0].detail, /专注/);
  assert.match(r.node.children[1].detail, /减少.*3/);
});
