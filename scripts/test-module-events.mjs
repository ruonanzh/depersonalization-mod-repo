import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.mjs";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";

const source = (file) => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const eventCatalog = JSON.parse(source("event-catalog.json"));
const book = profileBook("module");

test("A minimal module can opt in to opening, action, shop and bargain events without changing on open", () => {
  const raw = JSON.stringify({ Module: { __type: "ModuleConfig,Assembly-CSharp", value: {
    ModuleKey: "试验", Shop: [{ ShopKey: "诊所" }],
  } } });
  const model = projectDefinition("module").open(raw);
  const value = model.data.Data.value;
  const fields = book.childKeys("Shop[]", value.Shop[0]);
  assert.ok(fields.includes("OverridePriceConfig") && fields.includes("ItemOptDatas"));
  assert.deepEqual(book.field("Shop[].ItemOptDatas").initial, []);
  assert.equal(model.encode(), raw);
  value.MeshMap = structuredClone(book.field("MeshMap").initial);
  value.IntroduceConfig = structuredClone(book.field("IntroduceConfig").initial);
  const after = JSON.parse(model.encode()).Module.value;
  assert.deepEqual(after.MeshMap, { ActionCostTriggerEvents: [], RuleModuleStageTriggers: [] });
  assert.deepEqual(after.IntroduceConfig.BeforeStartConfig.ConfigOpts, []);
  assert.deepEqual(after.Shop, [{ ShopKey: "诊所" }]);
});

test("Module event settings reuse the item selector and native trigger lists", () => {
  const path = "Shop[].ItemOptDatas";
  assert.equal(book.field(path + "[].TarItemId")?.lookup, "item");
  assert.equal(book.field(path + "[].TarItemId")?.zeroUnset, true);
  assert.equal(book.field(path + "[].AnyItme")?.control, "toggle");
  assert.equal(book.field("Shop[].OverridePriceConfig")?.control, "toggle");
  assert.deepEqual(book.enums[book.field(path + "[].TriType").lookup], ["未指定", "点击商品", "买入商品", "卖出商品"]);
  assert.deepEqual(book.newEntry(path, undefined, {}), {
    TarItemId: 0, AnyItme: true, TriType: 1, Checks: [], options: [],
  });
  for (const key of ["ActionCostTriggerEvents", "RuleModuleStageTriggers"]) {
    const rule = book.newEntry("MeshMap." + key, undefined, {});
    assert.deepEqual(rule.Opts, []);
    assert.deepEqual(rule.Checks, []);
    assert.equal(rule.TriggerLimitCount, 1);
    assert.equal(book.field("MeshMap." + key + "[].TriggerLoc.InputText").control, "text");
    if (key === "RuleModuleStageTriggers") assert.ok(rule.StageKey);
  }
});

// The visible list can be filtered or on another page. Its first entry is not necessarily index 0.
function mount(model) {
  const sections = new Map(), mounted = [];
  const node = () => ({
    dataset: {},
    append(...children) {
      for (const child of children)
        if (child.dataset?.eventRoot) sections.set(child.dataset.eventRoot, child);
    },
  });
  function field(index, items = {}) {
    return {
      ...node(),
      parentElement: { dataset: { index: String(index) } },
      querySelector: (s) => items[s.match(/"(.+?)"/)?.[1]],
      querySelectorAll: (s) => items[s.match(/"(.+?)"/)?.[1]] ?? [],
    };
  }
  const main = field(0, {
    IntroduceConfig: field(0),
    "Shop[]": [field(1, { "Shop[].ItemOptDatas[]": [field(2)] })],
    "MeshMap.ActionCostTriggerEvents[]": [field(0)],
    "MeshMap.RuleModuleStageTriggers[]": [field(0)],
  });
  const { mountModuleEvents, eventModel } = runInNewContext(
    source("event-model.js") + "\n" + source("module-events.js") + "\n({mountModuleEvents,eventModel})",
    { eventCatalog, document: { createElement: node }, main, doc: model.data, sync() {} },
  );
  mountModuleEvents((host, options) => mounted.push(options));
  assert.equal(mounted.length, 0);
  return (path, focusPath) => {
    const details = sections.get("Module.value." + path);
    assert.ok(details, path);
    details.open = true;
    if (focusPath) details.dataset.focusPath = focusPath;
    details.ontoggle();
    const card = mounted.at(-1);
    eventModel(card.rows, { Item: {} }, []);
    return card;
  };
}

test("Opening a card does not write defaults. An edit changes the selected module record only", () => {
  const raw = JSON.stringify({
    Module: { __type: "ModuleConfig,Assembly-CSharp", value: {
      ModuleKey: "远航之国2",
      IntroduceConfig: { BeforeStartConfig: null },
      Shop: [{}, {
        ShopKey: "展览馆纪念物", OpenOpt: [], CloseOpt: [], TouchRoleOpt: [], TouchRoleCheck: [],
        PriceSucOpt: { Checks: [], options: [] }, PriceFailOpt: { Checks: [], options: [] },
        ItemOptDatas: [{}, {}, { TarItemId: 10130, TriType: 1, Checks: [], options: [] }],
      }],
      MeshMap: { ActionCostTriggerEvents: [{ Opts: [], Checks: [] }], RuleModuleStageTriggers: [{ StageKey: "白昼", Opts: [], Checks: [] }] },
    } },
  });
  const model = projectDefinition("module").open(raw);
  const open = mount(model);
  const intro = open("IntroduceConfig.BeforeStartConfig");
  assert.equal(intro.rows.map(r => r.steps).join(), "ConfigOpts,ConfigAfterOpts");
  const shop = open("Shop[1]");
  assert.notEqual(open("Shop[1]"), shop, "reopening refreshes task choices");
  assert.equal(shop.rows.map(r => r.steps).join(), "OpenOpt,CloseOpt,TouchRoleOpt");
  assert.equal(shop.rows[2].check, "TouchRoleCheck");
  for (const key of ["PriceSucOpt", "PriceFailOpt"]) {
    const row = open("Shop[1]." + key).rows[0];
    assert.equal(row.node.stepsPath, "Module.value.Shop[1]." + key + ".options");
    assert.equal(row.check, "Checks");
  }
  for (const key of ["ActionCostTriggerEvents", "RuleModuleStageTriggers"]) {
    const row = open("MeshMap." + key + "[0]").rows[0];
    assert.equal(row.node.stepsPath, "Module.value.MeshMap." + key + "[0].Opts");
    assert.equal(row.check, "Checks");
  }
  const path = "Module.value.Shop[1].ItemOptDatas[2].options";
  const item = open("Shop[1].ItemOptDatas[2]", path);
  assert.equal(item.focusPath, path);
  assert.equal(item.rows[0].node.stepsPath, path);
  assert.equal(model.encode(), raw);
  const step = { __type: "GamePlayEvent.DelayOption,Assembly-CSharp", Duration: 1 };
  intro.edit(() => intro.rows[0].r.ConfigOpts.push(step));
  item.rows[0].r.options.push({ ...step });
  const expected = JSON.parse(raw);
  expected.Module.value.IntroduceConfig.BeforeStartConfig = { ConfigOpts: [step], ConfigAfterOpts: [] };
  expected.Module.value.Shop[1].ItemOptDatas[2].options.push(step);
  assert.deepEqual(JSON.parse(model.encode()), expected);
});
