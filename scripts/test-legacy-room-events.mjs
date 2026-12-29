import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";

const read = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const { eventModel, eventFocus, eventFields, roomEventRows, roomExtraRows } = runInNewContext(
  ["event-model.js", "event-fields.js", "room-story.js"].map(read).join("\n") +
    "\n({ eventModel, eventFocus, eventFields, roomEventRows, roomExtraRows })",
  { eventCatalog: JSON.parse(read("event-catalog.json")), structuredClone });
const path = "Design.value.children[0].components[0]";
const bank = { Item: {}, Buff: {}, Trait: {} };
const step = text => ({
  __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp",
  Localization_Des: { InputText: text },
});
const dice = fields => ({ __type: "GamePlayEvent.DiceCheckOption,Assembly-CSharp", ...fields });

test("A door has a single editable route for both its checks and its actions", () => {
  const route = { Checks: [{ __type: "RecordCheck" }], Options: [step("敲门")] };
  const door = { __type: "MOD_Data_Door,Assembly-CSharp", ConfigBeforeOpts: [],
    InsertOpt: { CheckOptions: [route] } };
  const rows = [...roomEventRows(door, path), ...roomExtraRows(door, path)];
  const { nodes } = eventModel(rows, bank, []);
  for (const field of ["Checks", "Options"]) {
    const key = path + ".InsertOpt.CheckOptions[0]." + field + "[0]";
    assert.equal(nodes.filter(n => n.path === key).length, 1);
    assert.equal(eventFocus(nodes, key).raw, route[field][0]);
  }
});

test("Old room dice results keep their integer keys when editing, adding and reopening", () => {
  const editor = projectDefinition("room");
  const legacy = dice({ IgnoreGreatResult: true, ResultFuncs: { 2: [step("找到了")], 4: [step("没找到")] } });
  const node = { __type: "MOD_Data_Node,Assembly-CSharp",
    EventData: { Triggers: [{ Funcs: [legacy] }] } };
  const source = JSON.stringify({ Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp" } },
    Design: { value: { children: [{ components: [node] }] } } }).replace(/"(2|4)":/g, "$1:");
  const room = editor.open(source);
  const current = room.scene.Design.value.children[0].components[0];
  const build = () => eventModel(roomEventRows(current, path), bank, []);
  const first = build();
  const root = path + ".EventData.Triggers[0].Funcs[0].ResultFuncs";
  const success = eventFocus(first.nodes, root + ".2[0]");
  assert.equal(success.par.label, "成功");
  assert.equal(eventFocus(first.nodes, root + ".4[0]").par.label, "失败");
  assert.equal(success.par.par.branches.length, 2);
  assert.equal(room.encode(), source);
  success.raw.Localization_Des.InputText = "发现线索";
  current.EventData.Triggers[0].Funcs[0].IgnoreGreatResult = false;
  const model = build();
  const fields = eventFields({
    model, bank, tasks: [], commitEdit: change => change(),
    resolve: p => p.split(/[.\[\]]/).filter(Boolean).reduce((v, k) => v[k], room.scene),
  });
  for (const [key, label] of [["1", "大成功"], ["3", "大失败"]]) {
    const branch = eventFocus(model.nodes, root + "." + key);
    assert.equal(branch.label, label);
    fields.addTo(branch, step(label));
  }
  const saved = room.encode();
  assert.doesNotMatch(saved, /ConfigResultFuncs|"[1-4]"\s*:/);
  const reopened = editor.open(saved).scene.Design.value.children[0].components[0];
  assert.deepEqual(reopened.EventData.Triggers[0].Funcs[0].ResultFuncs, {
    1: [step("大成功")], 2: [step("发现线索")], 3: [step("大失败")], 4: [step("没找到")],
  });
});

test("Legacy conversion reads only four keys. Modern results keep difficulty and override old data", () => {
  const old = { 2: [step("旧")], 5: [step("保留")] };
  const options = [
    dice({ ResultFuncs: old, EnableDiffSuc: true }),
    dice({ ResultFuncs: old, DisableResultFuncs: true }),
    dice({ ResultFuncs: old, EnableDiffSuc: true,
      ConfigResultFuncs: { SuccessOpts: [step("新")], DiffSucOpts: [step("困难成功")] } }),
  ];
  const { nodes } = eventModel([{ root: path, r: { options }, steps: "options" }], bank, []);
  const [legacy, disabled, current] = nodes[0].children;
  assert.equal(legacy.branches.length, 4);
  assert.equal(disabled.branches.length, 0);
  assert.equal(current.branches.length, 5);
  assert.equal(current.branches[0].children[0].detail, "新");
  assert.equal(current.branches[4].children[0].detail, "困难成功");
});

test("A copied old check still writes enum keys, without changing ordinary string keys", () => {
  const editor = projectDefinition("room");
  const room = editor.open(JSON.stringify({
    Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp" } },
    Design: { value: { children: [{ components: [{ EventData: { Triggers: [{ Funcs: [] }] } }] }] } },
  }));
  const trigger = room.scene.Design.value.children[0].components[0].EventData.Triggers[0];
  const copy = dice({ ResultFuncs: { 2: [step("旧")] }, untouched: { 2: "原样" } });
  trigger.Funcs.push(copy);
  const saved = room.encode();
  assert.match(saved, /"ResultFuncs"\s*:\s*\{\s*2:/);
  assert.match(saved, /"untouched"\s*:\s*\{\s*"2":/);
});

test("A check inside two old dialogue choices uses the stored Funcs on both answers", () => {
  const panel = answer => ({ __type: "GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp", Options: [answer] });
  const line = step("找到记录");
  const check = dice({ ResultFuncs: { 2: [line] } });
  const trigger = { Funcs: [panel({ Funcs: [panel({ Funcs: [check] })] })] };
  const rows = roomEventRows({ EventData: { Triggers: [trigger] } }, path);
  const { nodes } = eventModel(rows, bank, []);
  const key = path + ".EventData.Triggers[0].Funcs[0].Options[0].Funcs[0].Options[0].Funcs[0].ResultFuncs.2[0]";
  assert.equal(eventFocus(nodes, key).raw, line);
  trigger.Funcs[0].Options[0].ConfigFuncs = [];
  assert.equal(eventFocus(eventModel(rows, bank, []).nodes, key).kind, "branch");
});
