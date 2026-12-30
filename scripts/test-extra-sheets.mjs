import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { projectSheets } from "../.pi/lib/project-fields.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { ModIndex, configRoot } from "../.pi/lib/mod-index.ts";
const loc = (InputText) => ({ InputText, TarKey: "" });
const source = (type, row) =>
  JSON.stringify({
    Data: {
      __type: "BaseSheetData,Assembly-CSharp",
      value: { __type: type + ",Project.Scripts.Runtime", ...row },
    },
    opaque: "keep",
  }).replace('"keep"', "9223372036854775807");
for (const [id, type, row, path, next] of [
  [
    "common_shop",
    "RTECommonShopConfig",
    { ShopKey: "A", ShopItemData: [{ ItemId: 2, Count: 4 }] },
    "ShopItemData[0].Count",
    9,
  ],
  [
    "chat_param",
    "ChatParamData",
    { Key: "A", AppKey: "opaque", Temperature: 0.2 },
    "Temperature",
    0.7,
  ],
  ...["TermData", "TraitTermData", "WeaponTermData", "ItemKeyWord"].map((t) => [
    "term",
    t,
    { Id: 1, Name: loc("旧") },
    "Name.InputText",
    "新",
  ]),
  [
    "battle_enhance",
    "MOD.BattleEnhanceData",
    { Id: 1, BaseDesc: loc("旧") },
    "BaseDesc.InputText",
    "新",
  ],
  [
    "battle_random_event",
    "MOD.BattleRandomEventData",
    { Id: 1, Name: loc("旧") },
    "Name.InputText",
    "新",
  ],
  [
    "interlude_study",
    "MOD.InterludeStudyConfig",
    { VacatId: 1, RunDecTxt: loc("旧") },
    "RunDecTxt.InputText",
    "新",
  ],
  [
    "interlude_vacat",
    "MOD.InterludeVacationConfig",
    { VacatId: 1, EffectTxt: loc("旧") },
    "EffectTxt.InputText",
    "新",
  ],
  [
    "text_module",
    "MOD.InterludeData",
    {
      ModuleKey: "A",
      Config: {
        All: [
          {
            ChooseKey: "01",
            Segments: [{ NarratorData: { Localization_Des: loc("旧") } }],
          },
        ],
      },
    },
    "Config.All[0].Segments[0].NarratorData.Localization_Des.InputText",
    "新",
  ],
])
  test(type + " edits only the selected field", () => {
    const book = profileBook(id),
      def = projectDefinition(id, book),
      raw = source(type, row),
      doc = def.open(raw);
    assert.equal(doc.encode(), raw);
    assert.ok(book.field(path)?.control);
    for (const f of book.fields)
      for (const k of Object.keys(book.columns))
        assert.ok(f[k], f.path + " " + k);
    const keys = path.replace(/\[(\d+)\]/g, ".$1").split("."),
      k = keys.pop(),
      v = keys.reduce((x, y) => x[y], doc.data.Data.value);
    v[k] = next;
    const saved = doc.encode();
    assert.ok(saved.includes("9223372036854775807"));
    assert.ok(saved.includes(JSON.stringify(next)));
    assert.equal(
      def.textChanges(def.open(raw).data, def.open(saved).data).length,
      k === "InputText" ? 1 : 0,
    );
    assert.throws(() => def.open(source("MOD.ItemData", row)));
    const idx = new ModIndex(),
      table = projectSheets[id].table;
    idx.ingest(configRoot + "Game/" + table + "/test.txt", raw);
    assert.ok(
      idx.first(
        table,
        row.ShopKey ?? row.Key ?? row.Id ?? row.ModuleKey ?? row.VacatId,
      ),
    );
    if (id === "chat_param") {
      assert.ok(!book.field("AppKey"));
      assert.ok(saved.includes("opaque"));
      assert.ok(!JSON.stringify(idx.rows).includes("opaque"));
    }
    if (typeof next === "number") {
      v[k] = "bad";
      assert.throws(() => doc.encode());
    }
  });
test("choose local jumps without dropping leading zeroes and use the active assembly for newly added events", () => {
  const book = profileBook("text_module"),
    character = {
      __type: "MOD.InterludeData,Project.Scripts.Runtime",
      Config: { All: [{ ChooseKey: "01" }, { ChooseKey: "02" }] },
    };
  const catalog = book.candidates({
      base: { values: {} },
      MDJX: { values: {} },
    }),
    p = "Config.All[].InterludeOptions[].Opts";
  const a = book.newEntry(p, "InterludeEvent.JumpToTarChooseOption", {
    character,
    catalog,
  });
  assert.equal(
    a.__type,
    "InterludeEvent.JumpToTarChooseOption,Project.Scripts.Runtime",
  );
  assert.equal(
    book.select(book.field(p + "[].TarKey"), "02", { character, catalog })
      .value,
    "02",
  );
  assert.equal(
    book.newEntry(p, "MOD.BattleEnhance_BuffChangeOption", {
      character,
      catalog,
    }),
    undefined,
  );
});
test("new shop rows bind the effective current mod item id", () => {
  const b = profileBook("common_shop"),
    catalog = b.candidates(
      { base: { values: {} }, MDJX: { values: {} } },
      { item: [[-42, "钥匙"]] },
    );
  assert.deepEqual(
    b.newEntry("ShopItemData", "-42", { character: {}, catalog }),
    { ItemId: -42, Price: 0, Count: 1 },
  );
});

test("ending an interlude adds an executable step without losing earlier steps", () => {
  const b = profileBook("text_module");
  const choice = "Config.All[].InterludeOptions[]";
  const value = { ModuleKey: "雨夜", Config: { All: [{ ChooseKey: "01",
    InterludeOptions: [{ IsCompleteBtn: false, Opts: [
      { __type: "InterludeEvent.SaveRecordOption,Assembly-CSharp", RecordKey: "已读" },
    ] }] }] } };
  const doc = projectDefinition("text_module").open(source("MOD.InterludeData", value));
  const character = doc.data.Data.value;
  const steps = character.Config.All[0].InterludeOptions[0].Opts;
  steps.push(b.newEntry(choice + ".Opts", "InterludeEvent.InterludeCompleteOption", { character }));
  const result = JSON.parse(doc.encode()).Data.value.Config.All[0].InterludeOptions[0];
  assert.equal(result.Opts[0].RecordKey, "已读");
  assert.equal(result.Opts[1].__type, "InterludeEvent.InterludeCompleteOption,Project.Scripts.Runtime");
  assert.equal(result.IsCompleteBtn, false);
  assert.match(b.field(choice + ".Opts").help, /结束幕间/);
  assert.ok(!b.field(choice + ".IsCompleteBtn") || b.field(choice + ".IsCompleteBtn").readOnly);
});

test("deep interlude branches share templates, validation and translation slots", () => {
  const path =
    "Config.All[].Segments[].Complete_Opt[].OptionFailList[].OptionSucList[].FailOpt";
  const b = profileBook("text_module"),
    character = { __type: "MOD.InterludeData,Assembly-CSharp" };
  assert.ok(
    b.newEntry(path, "InterludeEvent.CheckOption", { character }).CheckList,
  );
  const dialogue = b.newEntry(path, "InterludeEvent.ShowCenterDialogOption", {
    character,
  });
  const field =
    path + "[].Localization_Dialog.NarratorData.Localization_Des.InputText";
  assert.ok(b.field(field));
  const v = {
    ModuleKey: "A",
    Config: {
      All: [
        {
          ChooseKey: "01",
          Segments: [
            {
              Complete_Opt: [
                {
                  OptionFailList: [
                    { OptionSucList: [{ FailOpt: [dialogue] }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const d = projectDefinition("text_module"),
    before = d.open(source("MOD.InterludeData", v));
  dialogue.Localization_Dialog.NarratorData.Localization_Des.InputText =
    "新剧情";
  assert.equal(
    d.textChanges(before.data, d.open(source("MOD.InterludeData", v)).data)
      .length,
    1,
  );
});

test("minimal event read by build 27502592 can gain a description without rewriting the wrapper", () => {
  const source =
    '{"Data":{"__type":"BaseSheetData,Assembly-CSharp","value":{"__type":"MOD.BattleRandomEventData,Assembly-CSharp","CheckList":[],"EventEffects":[],"DisposableInBattle":true,"Id":892611}}}';
  const def = projectDefinition("battle_random_event"),
    model = def.open(source);
  assert.equal(model.encode(), source);
  const initial = profileBook("battle_random_event").field("Desc").initial;
  assert.ok(initial);
  model.data.Data.value.Desc = { ...initial, InputText: "天色暗了下来" };
  const saved = model.encode();
  assert.ok(saved.startsWith(source.slice(0, -3)));
  assert.equal(
    def.textChanges(def.open(source).data, def.open(saved).data)[0].field,
    "Desc",
  );
});

const randomEvent = profileBook("battle_random_event");
const { hidden } = runInNewContext(
  readFileSync(new URL("../editors/shared/project-panel.js", import.meta.url), "utf8") +
    "\nsheetPanel",
  {
    createSheetPanel: (_book, _snapshot, config) => config,
    sheetBook: randomEvent,
    sheetSnapshot: { id: "battle_random_event" },
    projectSpec: projectSheets.battle_random_event,
  },
);
const detail = "CheckList[].ValueCheckList[]";
const effect = "EventEffects[]";
function visibleFields(path, row) {
  return randomEvent.childKeys(path, row).filter((key) =>
    randomEvent.field(path + "." + key) && !hidden(path + "." + key, row, key)
  );
}

test("random event checks ignore battle skill flags without losing them on save", () => {
  const check = randomEvent.newEntry("CheckList", undefined, { character: {} });
  check.ValueCheckList.push({
    ...randomEvent.newEntry("CheckList[].ValueCheckList", undefined, { character: {} }),
    CheckBuffLayer: true, CompareWithMaxValue: true, MaxValueRatio: 0.5,
  });
  const raw = source("MOD.BattleRandomEventData", { Id: 206, CheckList: [check] });
  const doc = projectDefinition("battle_random_event").open(raw);
  const row = doc.data.Data.value.CheckList[0].ValueCheckList[0];
  for (const [type, key] of ["Attribute", "Skill", "ExtraAttr"].entries()) {
    row.CheckType = type;
    assert.deepEqual(visibleFields(detail, row), ["CheckType", key, "CompareType", "CompareValue"]);
    row.CheckType = 3;
    assert.deepEqual(visibleFields(detail, row), ["CheckType", "BuffId", "StateType"]);
  }
  row.CheckBuffLayer = false;
  assert.deepEqual(visibleFields(detail, row), ["CheckType", "BuffId", "StateType"]);
  row.CheckBuffLayer = true;
  row.CheckType = 0;
  row.CompareValue = 12;
  assert.equal(doc.encode(), raw.replace('"CompareValue":1', '"CompareValue":12'));
});

test("random event effects follow the active branch and empty item pool fallback", () => {
  const make = (kind) => randomEvent.newEntry("EventEffects", "MOD.BattleRandomEvent_" + kind + "Option", { character: {} });
  const item = make("ItemChange");
  item.UseRandomPool = true;
  assert.ok(visibleFields(effect, item).includes("ItemId"));
  item.ItemPool.push(12);
  assert.ok(!visibleFields(effect, item).includes("ItemId"));
  item.ItemPool.pop();
  assert.ok(visibleFields(effect, item).includes("ItemId"));
  item.ChangeType = 2;
  for (const key of ["EquipOnGet", "RemoveOnBattleEnd"])
    assert.ok(!visibleFields(effect, item).includes(key));
  const value = make("ChangeValue");
  value.ChangeByPercent = true;
  assert.ok(visibleFields(effect, value).includes("Datas"));
  assert.ok(!visibleFields(effect, value).includes("Percent"));
  value.ChangeByValue = false;
  assert.ok(visibleFields(effect, value).includes("Percent"));
  const buff = make("BuffChange");
  assert.equal(buff.RemoveAllInstances, false);
  delete buff.RemoveAllInstances;
  assert.ok(!visibleFields(effect, buff).includes("RemoveAllInstances"));
  buff.ChangeType = 2;
  assert.ok(visibleFields(effect, buff).includes("RemoveAllInstances"));
  assert.ok(!Object.hasOwn(buff, "RemoveAllInstances"));
  assert.ok(visibleFields(effect, buff).includes("IgnoreCannotAdd"));
  buff.BuffChangeType = 1;
  assert.ok(!visibleFields(effect, buff).includes("RemoveAllInstances"));
});

test("random event percentage mode does not hide the extra attribute dice of a fixed change", () => {
  const data = randomEvent.newEntry("EventEffects[].Datas", undefined, { character: {} });
  const path = "EventEffects[].Datas[].ExDiceData";
  assert.ok(visibleFields(path, data.ExDiceData).includes("ExtraAttribute"));
  assert.ok(visibleFields(path + "s[]", data.ExDiceData).includes("ExtraAttribute"));
});

test("random event numeric comparisons, buff classes and dice expose the runtime choices", () => {
  const catalog = randomEvent.candidates({ base: { values: {} }, MDJX: { values: {} } });
  for (const [path, value] of [
    [detail + ".CompareType", 5],
    [detail + ".ExtraAttr", 109],
    [effect + ".BuffType", 5],
    [effect + ".DiceResult", 6],
  ]) {
    const choice = randomEvent.select(randomEvent.field(path), String(value), { catalog });
    assert.equal(choice?.value, value, path);
  }
});
