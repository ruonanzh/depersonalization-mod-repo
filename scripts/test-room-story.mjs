import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.mjs";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";
import { mapRoute } from "../.pi/lib/room-text-fields.ts";

const editor = projectDefinition("room");
const read = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const step = text => ({
  __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp",
  Localization_Des: { InputText: text, TarKey: "" },
});
const room = (type, ...components) => JSON.stringify({
  Room: { value: { __type: type + ",Assembly-CSharp" } },
  Design: { value: { children: [{ name: "门口", components }] } },
});

test("Map and transfer events edit the owning component, including ordinary nodes on a transfer map", () => {
  const raw = room("TransferMapConfig", {
    __type: "MOD_Data_MapNode,Assembly-CSharp",
    OptionsDatas: [{ EType: 4, Checks: [], Options: [step("打开地图")] }],
  }, {
    __type: "MOD_Data_TransferMapNode,Assembly-CSharp",
    DisplayChecks: [], TriggerChecks: [], ExtraDesList: [],
  });
  const model = editor.open(raw), view = model.data.Data.value;
  const book = profileBook("room"), path = "Nodes[].OptionsDatas";
  assert.equal(view.Nodes.length, 2);
  assert.equal(view.EventLines[0].slot.InputText, "打开地图");
  assert.equal(view.Nodes[1].location, "Design.value.children[0].components[1]");
  assert.equal(model.encode(), raw);
  const timing = book.enums[book.field(path + "[].EType").lookup];
  assert.deepEqual(Object.keys(timing), ["0", "1", "3", "4"]);
  const entry = book.newEntry(path, undefined, {});
  assert.deepEqual(entry, { EType: 1, Checks: [], Options: [] });
  entry.Options.push(step("选中地点"));
  view.Nodes[1].OptionsDatas = [entry];
  const expected = JSON.parse(raw);
  expected.Design.value.children[0].components[1].OptionsDatas = [entry];
  assert.deepEqual(JSON.parse(model.encode()), expected);
});

test("Text node options, door and trigger rows keep native paths and leave standalone text editable", () => {
  const data = room("TextRoomConfig", {
    __type: "MOD_Data_Door,Assembly-CSharp",
    ConfigBeforeOpts: [step("开门")],
    EventData: { Tags: { Tags: [{ Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [step("门口")] } }] },
      Triggers: [{ ConfigChecks: [], ConfigFuncs: [step("开场")] }] },
  }, step("独立旁白"));
  const model = editor.open(data);
  const { roomStoryNodes, roomStoryLines } = runInNewContext(
    read("event-model.js") + "\n" + read("room-story.js") + "\n({roomStoryNodes,roomStoryLines})");
  const nodes = roomStoryNodes(model.scene.Design.value);
  assert.equal(nodes[0].path, "Design.value.children[0].components[0]");
  const lines = model.data.Data.value.Lines;
  assert.equal(lines.length, 4);
  const visible = roomStoryLines(lines, nodes);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].slot.InputText, "独立旁白");
  assert.equal(model.encode(), data);
});

test("NPC alerts, fight outcomes, door branches and battle nodes only expose their own events", () => {
  const { roomExtraRows, roomEventSource } = runInNewContext(
    read("room-story.js") + "\n({roomExtraRows,roomEventSource})");
  const path = "Design.value.children[0].components[2]";
  const npc = { AlertChecks: [], OverrideFight: { ConfigSuc_Opt: [step("胜利")], ConfigFail_Opt: [] } };
  const rows = roomExtraRows(npc, path);
  assert.equal(rows[0].check, "AlertChecks");
  const win = rows.find(r => r.steps === "ConfigSuc_Opt");
  assert.equal(win.r, npc.OverrideFight);
  assert.equal(win.root, path + ".OverrideFight");
  const branch = { Checks: [], Options: [step("先敲门")] };
  const door = roomExtraRows({ InsertOpt: { CheckOptions: [branch] } }, path)[0];
  assert.equal(door.r, branch);
  assert.equal(door.root + "." + door.steps, path + ".InsertOpt.CheckOptions[0].Options");
  const c = { __type: "MOD_Data_Node,Assembly-CSharp", EventData: { Triggers: [{ ConfigFuncs: [] }] } };
  assert.equal(roomEventSource("BattleRoomConfig,Assembly-CSharp", "交互点", [c]), c);
  assert.equal(roomEventSource(undefined, "交互点", [c]), undefined);
  assert.equal(roomEventSource("ExploreRoomConfig,Assembly-CSharp", "灯光", [c]), undefined);
});

test("A paired transfer edits the destination in its event and leaves unrelated routes untouched", () => {
  const entry = {
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    RoomKey: "博物馆", Target_Role: { IsHero: true }, Target_Node: { TargetNodeKey: "大门" },
  };
  const swap = {
    __type: "GamePlayEvent.Transfer.SwitchRoomIndexOption,Assembly-CSharp",
    RoomKey: "博物馆", Index: 1,
  };
  const model = editor.open(room("TransferMapConfig", {
    __type: "MOD_Data_TransferMapNode,Assembly-CSharp", EnterRoomOpt: entry,
    OptionsDatas: [{ EType: 3, Checks: [], Options: [swap, entry] }],
  }));
  const point = model.scene.Design.value.children[0].components[0], view = model.data.Data.value.Nodes[0];
  assert.ok(!Object.keys(view).includes("EnterRoomOpt") && !Object.keys(view).includes("Branch"));
  const { editMapEvent } = runInNewContext(read("room-story.js") + "\n({editMapEvent})", {
    mapRoute, visitSheetRows: function walk(row, path, visit) {
      if (row && typeof row === "object") {
        visit(row, path);
        for (const child of Object.values(row)) walk(child, path, visit);
      }
    },
  });
  const [branch, enter] = point.OptionsDatas[0].Options;
  editMapEvent(point, view, () => {
    enter.RoomKey = "海岸线";
    enter.Target_Node.TargetNodeKey = "灯塔";
  });
  assert.equal(point.EnterRoomOpt.RoomKey, "海岸线");
  assert.equal(point.EnterRoomOpt.Target_Node.TargetNodeKey, "灯塔");
  assert.equal(branch.RoomKey, "海岸线");
  point.OptionsDatas[0].Checks.push({ __type: "RecordCheck" });
  editMapEvent(point, view, () => { enter.RoomKey = "诊所"; });
  assert.equal(point.EnterRoomOpt.RoomKey, "海岸线");
  assert.equal(branch.RoomKey, "海岸线");
});
