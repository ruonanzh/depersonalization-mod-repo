import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileDefinition } from "../.pi/lib/profile-sheets.ts";

const source = (file) =>
  readFileSync(new URL("../editors/" + file, import.meta.url), "utf8");
const { sheetBook, row, index, eventModel, insert } = runInNewContext(
  [
    source("buff/rules.js"),
    source("shared/buff-events.js"),
    source("shared/native-events.js"),
    source("shared/event-model.js"),
    'const sheetBook=profileBook("buff"), empty={values:{}}, buffTypes=new Map(buffCatalog.types.map(t=>[t.id,t]));createBuffPanel({});',
    "const index=sheetBook.candidates({base:empty,MDJX:empty},{});",
    "({sheetBook,row:buffEventRow,index,eventModel,insert:buffInsert})",
  ].join("\n"),
  {
    structuredClone,
    eventCatalog: JSON.parse(source("shared/event-catalog.json")),
    buffCatalog: JSON.parse(source("shared/buff-catalog.json")),
  },
);

test("A new Buff can check an exploration condition and run a separate list of story steps", () => {
  const ctx = {
    character: { __type: "MOD.BuffTableData,Project.Scripts.Runtime" },
  };
  const check = sheetBook.newEntry(
    "Events[].Checks",
    "MOD.Buff_ConvertToGameBranchCheck",
    ctx,
  );
  const action = () =>
    sheetBook.newEntry(
      "Events[].Funcs[].SuccessList",
      "MOD.Buff_ConvertToGameOption",
      ctx,
    );
  assert.equal(
    check?.__type,
    "MOD.Buff_ConvertToGameBranchCheck,Project.Scripts.Runtime",
  );
  assert.equal(check.Check, null);
  const first = action();
  assert.equal(
    first?.__type,
    "MOD.Buff_ConvertToGameOption,Project.Scripts.Runtime",
  );
  first.Opts.push({
    __type: "GamePlayEvent.DelayOption,Project.Scripts.Runtime",
    Duration: 1,
  });
  assert.equal(action().Opts.length, 0);
  assert.equal(
    sheetBook.newEntry("Events[].Checks", "MOD.Buff_ConvertToGameOption", ctx),
    undefined,
  );
});

test("Nested Buff checks reuse the original condition and action controls without moving fields", () => {
  const branch = "Events[].Funcs[].SuccessList";
  const test = sheetBook.newEntry(branch, "MOD.Buff_CheckOption", {});
  assert.ok(test);
  const nested = branch + "[].CheckList";
  test.CheckList.push(sheetBook.newEntry(nested, "MOD.Buff_LayerCheck", {}));
  assert.equal(test.CheckList[0].Value, 1);
  assert.equal(sheetBook.field(nested + "[].Value").control, "integer");
  const action = sheetBook.newEntry(
    branch + "[].FailList",
    "MOD.Buff_BuffLayerOption",
    {},
  );
  assert.equal(action.LayerCount.Value, "1");
  assert.equal(
    sheetBook.field(
      "Events[0].Funcs[1].SuccessList[2].FailList[0].LayerCount.Value",
    ).control,
    "text",
  );
});

test("Buff cards separate trigger checks, sequential effects and the two condition branches", () => {
  const event = sheetBook.newEntry("Events", "2", {
    catalog: index,
    owner: {},
    character: {},
  });
  event.Checks.push(
    sheetBook.newEntry("Events[].Checks", "MOD.Buff_InSceneCheck", {}),
  );
  event.DiceCheckElements.push(
    sheetBook.newEntry("Events[].DiceCheckElements", undefined, {}),
  );
  const test = sheetBook.newEntry("Events[].Funcs", "MOD.Buff_CheckOption", {});
  test.CheckList.push({
    __type: "MOD.Buff_ConvertToGameBranchCheck,Assembly-CSharp",
    Check: {
      __type: "RecordCheck,Assembly-CSharp",
      WorldKey: "计数",
      Value: 4,
    },
  });
  test.SuccessList.push({
    __type: "MOD.Buff_ConvertToGameOption,Assembly-CSharp",
    Opts: [
      {
        __type: "GamePlayEvent.Record.SaveRecordOption,Assembly-CSharp",
        Value: -1,
      },
    ],
  });
  event.Funcs.push(
    test,
    sheetBook.newEntry("Events[].Funcs", "MOD.Buff_BuffLayerOption", {}),
  );
  const card = row(event, 1);
  const { node, title } = card;
  assert.equal(title, sheetBook.enums.trigger[2]);
  assert.equal(node.checks.length, 2);
  assert.equal(node.children.length, 2);
  const branch = node.children[0];
  assert.equal(branch.checks[0].scenario, "check");
  assert.equal(branch.checks[0].raw.Check, test.CheckList[0].Check);
  assert.equal(branch.branches.length, 2);
  const [yes, no] = branch.branches;
  assert.equal(yes.children[0].scenario, "steps");
  assert.equal(yes.children[0].raw.Opts, test.SuccessList[0].Opts);
  assert.equal(
    yes.children[0].path,
    "Data.value.Events[1].Funcs[0].SuccessList[0]",
  );
  assert.equal(no.path, "Data.value.Events[1].Funcs[0].FailList");
  assert.equal(no.children.length, 0);
  assert.equal(node.children[1].raw, event.Funcs[1]);
  const { nodes } = eventModel([card], { Item: {}, Buff: {}, Trait: {} }, []);
  const record = nodes.find((n) => n.path.endsWith("CheckList[0].Check"));
  record.raw.Value = 5;
  assert.equal(test.CheckList[0].Check.Value, 5);
  assert.equal(
    nodes.find((n) => n.path.endsWith("SuccessList[0].Opts[0]")).raw,
    test.SuccessList[0].Opts[0],
  );
});

test("Adding a status uses the selected ID even when remove-self was enabled earlier", () => {
  const effect = sheetBook.newEntry(
    "Events[].Funcs",
    "MOD.Buff_BuffChangeOption",
    {},
  );
  Object.assign(effect, { BuffId: 103, ChangeType: 1, IsSelf: true });
  const event = { EBuffTrigger: 1, Funcs: [effect] };
  assert.match(row(event).node.children[0].label, /103/);
  effect.ChangeType = 2;
  assert.doesNotMatch(row(event).node.children[0].label, /103/);
});

const buff = (key, props = {}) => ({
  __type: "MOD.Buff_" + key + ",Assembly-CSharp", ...props,
});
function graph(event) {
  return eventModel([row(event)], { Item: {}, Buff: {}, Trait: {} }, []).nodes;
}

test("Deleting a Buff story condition removes its wrapper, including in a nested check", () => {
  const condition = () => buff("ConvertToGameBranchCheck", { Check: { __type: "HeroAttrCheck" } });
  const branch = buff("CheckOption", { CheckList: [condition()] });
  const nodes = graph({ Checks: [condition()], Funcs: [branch] });
  const checks = nodes.filter(n => n.scenario === "check");
  assert.equal(checks.length, 2);
  for (const n of checks) assert.equal(n.native.removeWithCheck, true);
});

test("Random attribute effects identify each alternative by its actual attribute", () => {
  const choices = [
    { RoleExAttr: { Type: 106, Value: "80" } },
    { RoleExAttr: { Type: 0 }, RoleExAttrs: [{ Type: 107, Value: "1" }] },
  ].map((data) => buff("RoleAttrOption", { Datas: [data] }));
  const nodes = graph({ Funcs: [buff("RandomOption", { Opts: choices })] });
  assert.match(nodes[2].detail, /金币.*80/);
  assert.match(nodes[3].detail, /子弹.*1/);
});

test("Damage-based layer changes need no fixed layer count (1030 and 1112)", () => {
  for (const fields of [{ LayerCount: { Value: null }, ChangeToSpecLayer: false }, {}]) {
    const change = buff("BuffLayerOption", { IsSelf: true, BuffLayerChangeMode: 2, ...fields });
    assert.match(graph({ Funcs: [change] })[1].label, /损失.*生命/);
    const keys = sheetBook.childKeys("Events[].Funcs[]", change);
    assert.ok(!keys.includes("LayerCount") && !keys.includes("ChangeToSpecLayer"));
  }
});

test("Status summaries reflect the configured amount, direction, record and probability", () => {
  const change = buff("ChangeAddOrReducePercentOption", { ChangeType: 1, Percent: -0.15 });
  const check = buff("BattleRecordCheck", { Key: "熔炉心脏生效", Not: true });
  const roll = buff("ChanceCheck", { Value: 33 });
  const nodes = graph({ Checks: [check, roll], Funcs: [change] });
  assert.match(nodes[1].detail, /没有.*熔炉心脏生效/);
  assert.match(nodes[2].detail, /33%/);
  assert.match(nodes[3].detail, /受到.*减少.*15%/);
  change.ChangeType = 0;
  change.Percent = 0.5;
  assert.match(graph({ Funcs: [change] })[1].detail, /造成.*增加.*50%/);
});

test("Buff groups preserve all/any and negate the entire group, including empty lists", () => {
  const check = buff("DamageCheck", { DamageType: 2 });
  const group = buff("UnionCheck", {
    Checks: [[buff("NotCheck", { NotChecks: [check] })], []],
  });
  const nodes = graph({ Checks: [group] });
  const union = nodes.find(n => n.raw === group);
  assert.equal(union.branches.length, 2);
  assert.match(union.detail, /任一/);
  assert.equal(nodes.find(n => n.raw === check).path,
    "Data.value.Events[0].Checks[0].Checks[0][0].NotChecks[0]");
  insert(union.branches[1].native.addCheck, check);
  assert.deepEqual(group.Checks[1], [check]);
  assert.equal(group.Checks[0][0].NotChecks.length, 1);
});

test("Buff random choices own native effects while story steps use the story directory", () => {
  const role = buff("RoleAttrOption", { Datas: [] });
  const story = buff("ConvertToGameOption", { Opts: [] });
  const random = buff("RandomOption", { Opts: [story, role] });
  const nodes = graph({ Funcs: [random] });
  const pick = nodes.find(n => n.raw === random);
  assert.match(pick.detail, /随机/);
  assert.ok(pick.native.addEffect);
  assert.equal(nodes.find(n => n.raw === story).native.addEffect, undefined);
  const check = buff("CheckOption");
  insert(pick.native.addEffect, check);
  assert.equal(random.Opts[2], check);
  assert.equal(check.SuccessList.length, 0);
  assert.equal(story.Opts.length, 0);
});

test("Only active dice results are shown, switching does not discard the other paths", () => {
  const old = buff("BuffChangeOption", { BuffId: 123 });
  const roll = buff("DiceCheckOption", {
    DiceType: 2, UseCompareOutcomeBranches: true,
    SuccessOptions: [old], CompareFailOptions: [],
  });
  const event = { Funcs: [roll] };
  const before = JSON.stringify(event);
  const dice = () => graph(event).find(n => n.raw === roll);
  assert.equal(dice().branches.length, 2);
  assert.equal(JSON.stringify(event), before);
  const clear = buff("ClearGrabRelationOption");
  insert(dice().branches[1].native.addEffect, clear);
  assert.equal(roll.CompareFailOptions[0], clear);
  roll.UseCompareOutcomeBranches = false;
  assert.equal(dice().branches.length, 4);
  assert.equal(graph(event).find(n => n.raw === old).path, "Data.value.Events[0].Funcs[0].SuccessOptions[0]");
  assert.equal(roll.CompareFailOptions[0], clear);
});

test("Two targets can both run, and a single-effect field stays a single object", () => {
  const hit = buff("DamageEffectOption", { AttackerOptFirst: true });
  const drain = buff("VampirismBuff");
  const marker = buff("CourtMarkerOption");
  const nodes = graph({ Funcs: [hit, drain, marker] });
  assert.match(nodes[1].branches[0].path, /AttackerOptions$/);
  assert.equal(nodes[1].native.ordered, true);
  const side = nodes.find(n => n.raw === drain).branches[1];
  const skill = buff("BuffChangeOption", { BuffId: 99 });
  insert(side.native.addEffect, skill);
  assert.equal(drain.TargetOption, skill);
  assert.equal(nodes.find(n => n.raw === marker).native.addCheck.only, "MOD.Buff_DamageCheck");
});

test("Buff cards use the open document for edits and preserve unrecognised steps", () => {
  const definition = profileDefinition("buff");
  const damage = {
    __type: "MOD.Buff_DamageOption,Project.Scripts.Runtime",
    Damage: { Value: "1D3" },
    UseBuffLayer: true,
  };
  const other = { __type: "MOD.Unknown,Assembly-CSharp", Other: 12 };
  const model = definition.open(
    JSON.stringify({
      Data: {
        value: {
          Id: 103,
          Events: [{ EBuffTrigger: 2, Funcs: [damage, other] }],
        },
      },
    }),
  );
  const event = model.data.Data.value.Events[0];
  const { node } = row(event);
  assert.match(node.children[0].label, /1D3/);
  assert.match(node.children[1].detail, /保留.*源码/);
  node.children[0].raw.Damage.Value = "2D3";
  assert.match(row(event).node.children[0].label, /2D3/);
  const saved = JSON.parse(model.encode()).Data.value.Events[0];
  assert.equal(saved.Funcs[0].Damage.Value, "2D3");
  assert.deepEqual(saved.Funcs[1], other);
  assert.equal(row({ EBuffTrigger: 12, Funcs: [] }).node.children.length, 0);
});
