import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { newGameType } from "../.pi/lib/editor-types.ts";

const source = (file) => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const catalog = JSON.parse(source("event-catalog.json"));
const { eventModel, roomEventRows, eventFocus, eventMessage } = vm.runInNewContext(
  source("event-model.js") +
    "\n" +
    source("events.js") +
    "\n({eventModel,roomEventRows,eventFocus,eventMessage})",
  { eventCatalog: catalog, structuredClone, newGameType: (name) => name + ",Assembly-CSharp" },
);
const step = (type, fields) => ({ __type: "GamePlayEvent." + type + ",Assembly-CSharp", ...fields });
const build = (rows) => eventModel(rows, { Item: {}, Buff: {}, Trait: {} }, []);
const config = (opts) => ({ Config: { TagChecks: [], Opts: opts } });
const at = "Design.value.children[2].components[1]";
const rowsFor = (component) => roomEventRows(component, at);

test("Condition and action directory includes the prototype's types and field help", () => {
  assert.equal(catalog.types.filter((t) => !t.k).length, 101);
  assert.equal(catalog.types.filter((t) => t.k).length, 289);
  for (const [i, t] of catalog.types.entries()) {
    assert.equal(t.i, i);
    assert.ok(t.hint && t.group && catalog.structs[t.id], t.id);
  }
  for (const [type, fields] of Object.entries(catalog.structs))
    for (const field of fields) assert.ok(field.h || field.hide, type + "." + field.k);
  assert.equal(catalog.lookup, undefined);
});

test("Interaction, choice, test and sentence effects retain their actual paths", () => {
  const line = {
    Data: { IsNarrator: true, Localization_DesKey: { InputText: "雨停了。" } },
    Opts: [step("DelayOption", { Duration: 1 })],
  };
  const dice = step("DiceCheckOption", {
    IgnoreGreatResult: true,
    ConfigResultFuncs: {
      SuccessOpts: [step("TimeLine.NpcEachDialogOption", { Dialogs: [line] })],
      FailOpts: [],
    },
  });
  const pick = step("ShowSelectPanelOption", {
    NOptions: [{ ConfigFuncs: [] }, { Checks: [{ __type: "HeroAttrCheck" }], ConfigFuncs: [dice] }],
  });
  const component = {
    EventData: {
      Tags: { Tags: [config([]), config([pick, step("DelayOption", { Duration: 2 })])] },
      Triggers: [],
    },
  };
  const before = JSON.stringify(component);
  const rows = rowsFor(component);
  const { nodes } = build(rows);
  const root = rows[1].node;
  assert.equal(root.children.length, 2);
  assert.equal(root.children[0].branches.length, 2);
  assert.equal(root.children[0].branches[1].checks.length, 1);
  const path =
    at +
    ".EventData.Tags.Tags[1].Config.Opts[0].NOptions[1].ConfigFuncs[0].ConfigResultFuncs.SuccessOpts[0].Dialogs[0]";
  const n = eventFocus(nodes, path + ".Opts[0].Target_Node");
  assert.equal(n.path, path + ".Opts[0]");
  assert.equal(n.par.detail, "雨停了。");
  assert.equal(n.par.raw, line.Data);
  assert.equal(n.par.par.par.label, "成功");
  assert.equal(JSON.stringify(component), before);
});

test("Door and area steps are grouped by their actual trigger", () => {
  const opts = [step("DelayOption", { Duration: 1 })];
  const door = rowsFor({
    __type: "MOD_Data_Door",
    ConfigChecks: [],
    ConfigFailOpts: opts,
    ConfigBeforeOpts: [],
    ConfigAfterOpts: opts,
  });
  assert.equal(door.length, 3);
  assert.ok(build(door).nodes.some((n) => n.path === at + ".ConfigAfterOpts[0]"));
  const area = rowsFor({
    __type: "MOD_Data_MultipleAreaNode",
    Checks: [],
    Check: { __type: "RecordCheck" },
    Opts: opts,
  });
  assert.ok(build(area).nodes.some((n) => n.path === at + ".Check"));
});

test("A music or battlefield rule can add checks but never invents an action list", () => {
  const row = {
    root: "Room.value.Auido.AudioTriggers[0]",
    title: "切换背景音乐",
    r: { ConfigChecks: [{ __type: "RoomBranchCheck", BranchIndex: 1 }] },
    check: "ConfigChecks",
  };
  const { nodes } = build([row]);
  assert.equal(nodes[0].stepsPath, undefined);
  assert.equal(nodes[0].checks[0].path, row.root + ".ConfigChecks[0]");
});

test("Trigger-only tags and dialogue scripts expose the stored steps at their native paths", () => {
  const move = step("NPC.RoleMoveRoleNearby", { Target_TarRole: { TargetNodeKey: "展台" } });
  const script = step("TextParserOption", { Content: "原文", List: [], OptLines: [move] });
  const tags = [
    { Config: { __type: "GamePlayTag.OnlyTriggerConfig,Assembly-CSharp", Trigger_Opt: [move] } },
    { Config: { __type: "GamePlayTag.LoopDialogConfig,Assembly-CSharp", Dialogs: [script] } },
  ];
  const rows = rowsFor({ EventData: { Tags: { Tags: tags } } });
  const { nodes } = build(rows);
  assert.equal(rows[0].node.stepsPath, rows[0].root + ".Trigger_Opt");
  assert.equal(eventFocus(nodes, rows[1].root + ".Dialogs[0].OptLines[0]").raw, move);
  assert.equal(script.Content, "原文");
  assert.deepEqual(script.List, []);
});

test("New branch and shortcut types follow the document's assembly", () => {
  const { eventFields } = vm.runInNewContext(source("event-fields.js") + "\n({eventFields})", {
    eventCatalog: catalog,
    newGameType,
  });
  const model = build([]);
  const fields = eventFields({
    model,
    bank: { Item: {} },
    tasks: [],
    assembly: "MOD.BuffTableData,Project.Scripts.Runtime",
  });
  assert.equal(
    fields.fresh("GamePlayEvent.DelayOption").__type,
    "GamePlayEvent.DelayOption,Project.Scripts.Runtime",
  );
  assert.equal(fields.fresh("RecordCheck").__type, "RecordCheck,Project.Scripts.Runtime");
});

test("Buff effects share the same event model without losing their native controls", () => {
  const path = "Data.value.Events[0]",
    fields = [{}];
  const rows = [
    {
      root: path,
      title: "回合开始",
      node: {
        kind: "root",
        path,
        label: "回合开始",
        fields,
        children: [
          {
            path: path + ".Funcs[0]",
            kind: "group",
            scenario: "steps",
            label: "执行剧情操作",
            raw: { Opts: [step("DelayOption", { Duration: 2 })] },
          },
        ],
      },
    },
  ];
  const { nodes } = build(rows);
  assert.equal(nodes[0].fields, fields);
  assert.equal(nodes.at(-1).path, path + ".Funcs[0].Opts[0]");
  assert.equal(
    eventMessage("Game/Buff/1.txt", "受伤", "回合开始", path, "改为加血"),
    "请修改当前模组的 Game/Buff/1.txt。\n事件位置：受伤 › 回合开始（Data.value.Events[0]）\n\n我的要求：改为加血",
  );
});
