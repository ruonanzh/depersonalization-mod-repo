import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileDefinition } from "../.pi/lib/profile-sheets.mjs";

const source = (file) =>
  readFileSync(new URL("../editors/" + file, import.meta.url), "utf8");
const { sheetBook, row, index, eventModel } = runInNewContext(
  [
    source("buff/rules.js"),
    source("shared/buff-events.js"),
    source("shared/event-model.js"),
    'const sheetBook=profileBook("buff"), empty={values:{}};createBuffPanel({});',
    "const index=sheetBook.candidates({base:empty,MDJX:empty},{});",
    "({sheetBook,row:buffEventRow,index,eventModel})",
  ].join("\n"),
  {
    structuredClone,
    eventCatalog: JSON.parse(source("shared/event-catalog.json")),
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
