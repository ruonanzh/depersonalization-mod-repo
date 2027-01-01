import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { projectDefinition, mapDestination, bindMapDestination } from "../.pi/lib/project-sheets.ts";
import { taskUses } from "../.pi/lib/task-uses.ts";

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

const events = runInNewContext(["event-model.js", "room-story.js", "event-fields.js"].map(read).join("\n") +
  "\n({ roomEventRows, roomExtraRows, roomStoryLines, roomStoryNodes, eventModel, eventFields, eventFocus, " +
  "mountExtras: (...args) => mountRoomExtras(...args), relationForm: (...args) => roomRelationForm(...args) })", {
  mountEventCard: (_, options) => options, eventReferences: () => ({ RelationSkill: { 3: "安抚" } }),
  eventCatalog: JSON.parse(read("event-catalog.json")), structuredClone,
  newGameType: name => name + ",Assembly-CSharp",
});
const nodePath = "Design.value.children[0].components[0]";
const graph = rows => events.eventModel(rows, { Item: {}, RelationSkill: { 3: "安抚" } }, []);

test("Inspect is one native operation, with a sequence only after adding another step", () => {
  const original = step("橱窗里摆着一件新衣服。");
  const raw = room("ExploreRoomConfig", { __type: "MOD_Data_Node,Assembly-CSharp",
    EventData: { Tags: { BaseContent: { ConfigOpts: original }, Tags: [] } },
  });
  const model = editor.open(raw), scene = model.scene;
  const nodes = events.roomStoryNodes(scene.Design.value);
  const active = () => events.roomEventRows(nodes[0].c, nodePath);
  const rows = active(), state = graph(rows);
  const path = nodePath + ".EventData.Tags.BaseContent.ConfigOpts";
  assert.equal(rows[0]?.node.stepsPath, path);
  assert.equal(events.eventFocus(state.nodes, path).raw.Localization_Des.InputText, original.Localization_Des.InputText);
  assert.equal(events.roomStoryLines(model.data.Data.value.Lines, nodes).length, 0);
  assert.equal(model.encode(), raw);
  const add = (node, text) => events.eventFields({
    model: state, bank: {}, resolve: key => key.split(/[.\[\]]/).filter(Boolean).reduce((o, k) => o[k], scene),
    commitEdit: change => change(),
  }).addTo(node, step(text));
  add(rows[0].node, "第二步");
  const again = active();
  graph(again);
  add(again[0].node, "第三步");
  const base = JSON.parse(model.encode()).Design.value.children[0].components[0].EventData.Tags.BaseContent;
  assert.deepEqual(base.ConfigOpts.ConfigBaseOpts, [original, step("第二步"), step("第三步")]);
  nodes[0].c.EventData.Tags.BaseContent.ConfigOpts = null;
  const empty = active();
  graph(empty);
  add(empty[0].node, "再次查看");
  assert.deepEqual(nodes[0].c.EventData.Tags.BaseContent.ConfigOpts, step("再次查看"));
});

test("NPC relations keep emptied lists editable and locate the real branch, including bound nodes", () => {
  const relation = {
    Opts: [step("赢得信赖")],
    RelationNodes: [{ TriggerStates: [-1], OverrideOpts: [], TouchOpts: [step("再会")] }],
    RelationTransitions: [{ FromStates: [0, 2], ToStates: [-1], Checks: [], Funcs: [step("放心了")] }],
  };
  const npc = { __type: "MOD_Data_Npc,Assembly-CSharp", EventData: { RelationEvent: relation } };
  const readRows = () => events.roomExtraRows(npc, nodePath);
  const rows = readRows();
  assert.equal(rows.find(r => r.steps === "TouchOpts")?.r, relation.RelationNodes[0]);
  assert.equal(rows.find(r => r.steps === "OverrideOpts")?.r, relation.RelationNodes[0]);
  const transition = rows.find(r => r.steps === "Funcs");
  assert.equal(transition.check, "Checks");
  assert.match(transition.title, /普通.*畏惧.*信赖/);
  const target = events.eventFocus(graph(rows).nodes, nodePath + ".EventData.RelationEvent.RelationTransitions[0].Funcs[0]");
  assert.equal(target.raw, relation.RelationTransitions[0].Funcs[0]);
  relation.Opts.pop();
  assert.equal(readRows().find(r => r.steps === "Opts")?.r, relation);
  const unbound = { __type: "MOD_Data_Node,Assembly-CSharp", EventData: { RelationEvent: { Opts: [] } } };
  assert.deepEqual([...events.roomExtraRows(unbound, nodePath)], []);
  unbound.BindNpc = "淑女";
  assert.equal(events.roomExtraRows(unbound, nodePath)[0].r, unbound.EventData.RelationEvent);
});

test("Removing the last step clears an empty Inspect group without changing other interactions", () => {
  const tags = { BaseContent: { ConfigOpts: {
    __type: "GamePlayEvent.Helper.ListOption,Assembly-CSharp", ConfigOpts: [], ConfigBaseOpts: [step("结束")],
  } }, Tags: [{ Config: { Opts: [step("打开")] } }] };
  const doc = { EventData: { Tags: tags } };
  const rows = events.roomEventRows(doc, "doc"), model = graph(rows);
  const fields = events.eventFields({ model, bank: {}, btn: () => "", esc: text => text,
    modal: () => {}, $: () => ({ querySelectorAll: () => [] }),
    resolve: key => key.split(/[.\[\]]/).filter(Boolean).reduce((o, k) => o[k], { doc }),
    commitEdit: change => change(),
  });
  fields.deleteOrMove(rows[0].node.children[0], 0);
  fields.accept();
  assert.equal(tags.BaseContent.ConfigOpts, null);
  assert.equal(tags.Tags[0].Config.Opts.length, 1);
  const reopened = events.roomEventRows(doc, "doc");
  assert.equal(reopened[0].r, tags.Tags[0].Config);
  assert.equal(reopened[1].r, tags.BaseContent);
});

test("Newly linked NPCs can add a first relationship without writing anything when opened", () => {
  const c = { BindNpc: "护卫", EventData: { RelationEvent: null } };
  const options = { edit: change => change(), name: "护卫", path: nodePath };
  const widget = events.mountExtras({}, c, options);
  assert.equal(c.EventData.RelationEvent, null);
  const first = widget.rows.find(row => row.steps === "Opts");
  widget.edit(() => { first.r.Opts = [step("信赖")]; });
  assert.equal(c.EventData.RelationEvent.Opts[0].Localization_Des.InputText, "信赖");
  const next = widget.readRows().find(row => row.steps === "Opts");
  assert.equal(next.r, c.EventData.RelationEvent);
});

test("Relationship settings keep event contents, edit the right states and delete only the chosen branch", () => {
  const relation = { Opts: [], RelationNodes: [{ TriggerStates: [0], TouchOpts: [step("你好")], OverrideOpts: [] }] };
  const rows = () => events.roomExtraRows({ BindNpc: "医生", EventData: { RelationEvent: relation } }, nodePath);
  let accept, candidates;
  const controls = {
    fields: {
      askForm: (_title, _form, _ok, action) => { accept = action; },
      selectBox: (id, name, items) => { if (id === "skill") candidates = items; return ""; },
      val: id => id === "branch" ? "SkillOverrideNodes" : "3",
    },
    $: id => ({ checked: id === "#TriggerStates-1" }),
    commitEdit: apply => apply(), bank: { RelationSkill: { 2: "救治", 3: "安抚", 4: "进行交易" } },
  };
  events.relationForm(rows()[1], "edit", controls);
  accept();
  assert.deepEqual([...relation.RelationNodes[0].TriggerStates], [-1]);
  assert.equal(relation.RelationNodes[0].TouchOpts[0].Localization_Des.InputText, "你好");
  events.relationForm(rows()[0], "new", controls);
  accept();
  assert.deepEqual(Array.from(candidates, ([id]) => +id), [2, 3]);
  accept();
  assert.equal(relation.SkillOverrideNodes[0].RelationId, 3);
  assert.equal(rows().filter(r => r.skill).length, 2);
  relation.SkillOverrideNodes[0].RelationId = 2;
  assert.equal(rows().filter(r => r.skill).length, 4);
  events.relationForm(rows().at(-1), "delete", controls);
  accept();
  assert.equal(relation.SkillOverrideNodes.length, 0);
  assert.equal(relation.RelationNodes.length, 1);
});

test("Relation skill outcomes use one live source, including old numbered result keys in text rooms", () => {
  const old = { RelationId: 3, ConfigResultFuncs: null, ResultFuncs: { 2: [step("成功")], 4: [] } };
  const current = { RelationId: 1, ConfigResultFuncs: { SuccessOpts: [step("成功")], FailOpts: [], GreatFailOpts: [], GreatSuccessOpts: [] },
    ResultFuncs: { 2: [{ ...step("旧结果"), TaskChainKey: "过期任务" }] } };
  const raw = room("TextRoomConfig", { __type: "MOD_Data_Node,Assembly-CSharp", BindNpc: "海琳娜",
    EventData: { RelationEvent: { SkillOverrideNodes: [old, current] } } });
  const model = editor.open(raw), nodes = events.roomStoryNodes(model.scene.Design.value);
  const rows = events.roomExtraRows(nodes[0].c, nodePath);
  const state = graph(rows);
  const path = nodePath + ".EventData.RelationEvent.SkillOverrideNodes";
  const hit = events.eventFocus(state.nodes, path + "[0].ResultFuncs.2[0]");
  assert.equal(hit.raw.Localization_Des.InputText, "成功");
  assert.equal(events.eventFocus(state.nodes, path + "[1].ConfigResultFuncs.SuccessOpts[0]").raw.Localization_Des.InputText, "成功");
  assert.equal(rows.filter(r => r.root.endsWith(".ConfigResultFuncs")).length, 2);
  assert.equal(rows.filter(r => r.root.endsWith("[1].ResultFuncs")).length, 0);
  assert.equal(events.roomStoryLines(model.data.Data.value.Lines, nodes).length, 0);
  assert.deepEqual(taskUses(model.scene), []);
  assert.equal(model.encode(), raw);
  hit.raw.Localization_Des.InputText = "安抚了她";
  const expected = JSON.parse(raw);
  expected.Design.value.children[0].components[0].EventData.RelationEvent.SkillOverrideNodes[0].ResultFuncs[2][0] = step("安抚了她");
  assert.deepEqual(JSON.parse(model.encode()), expected);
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
  assert.equal(roomExtraRows({ InsertOpt: { CheckOptions: [branch] } }, path).length, 0);
  const c = { __type: "MOD_Data_Node,Assembly-CSharp", EventData: { Triggers: [{ ConfigFuncs: [] }] } };
  assert.equal(roomEventSource("BattleRoomConfig,Assembly-CSharp", "交互点", [c]), c);
  assert.equal(roomEventSource(undefined, "交互点", [c]), undefined);
  assert.equal(roomEventSource("ExploreRoomConfig,Assembly-CSharp", "灯光", [c]), undefined);
});

const editMapEvent = runInNewContext(read("room-story.js") + "\neditMapEvent", { mapDestination });
test("adding a travel step to an empty place never fills the unused direct destination", () => {
  const entry = {
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    RoomKey: "学校大门", Target_Role: { IsHero: true }, Target_Node: { TargetNodeKey: "校门" },
  };
  const direct = { ...entry, RoomKey: "", Target_Node: { TargetNodeKey: "" } };
  const model = editor.open(room("MapRoomConfig", {
    __type: "MOD_Data_MapNode,Assembly-CSharp", EnterRoomOpt: direct, OptionsDatas: [],
  }));
  const point = model.scene.Design.value.children[0].components[0], view = model.data.Data.value.Nodes[0];
  assert.ok(Object.keys(view).includes("EnterRoomOpt"));
  point.OptionsDatas.push({ EType: 3, Checks: [], Options: [entry] });
  editMapEvent(point, () => { entry.RoleDir = 1; });
  assert.deepEqual(point.EnterRoomOpt, direct);
  assert.ok(bindMapDestination(point, view));
  assert.ok(!Object.keys(view).includes("EnterRoomOpt"));
  editMapEvent(point, () => { entry.RoomKey = "校园"; });
  assert.equal(bindMapDestination(point, view), false);
  assert.deepEqual(point.EnterRoomOpt, direct);
  point.OptionsDatas[0].Options.length = 0;
  assert.ok(bindMapDestination(point, view));
  assert.ok(Object.keys(view).includes("EnterRoomOpt"));
  assert.equal(view.EnterRoomOpt.RoomKey, "");
  view.EnterRoomOpt.RoomKey = "城区";
  assert.equal(entry.RoomKey, "校园");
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
  const [branch, enter] = point.OptionsDatas[0].Options;
  editMapEvent(point, () => {
    enter.RoomKey = "海岸线";
    enter.Target_Node.TargetNodeKey = "灯塔";
  });
  assert.equal(point.EnterRoomOpt.RoomKey, "海岸线");
  assert.equal(point.EnterRoomOpt.Target_Node.TargetNodeKey, "灯塔");
  assert.equal(branch.RoomKey, "海岸线");
  const empty = { ...entry, Target_Node: { TargetNodeKey: null } };
  const area = editor.open(room("MapRoomConfig", {
    __type: "MOD_Data_MapNode,Assembly-CSharp", EnterRoomOpt: empty,
    OptionsDatas: [{ EType: 3, Checks: [], Options: [empty] }],
  }));
  const place = area.scene.Design.value.children[0].components[0];
  const destination = place.OptionsDatas[0].Options[0].Target_Node;
  editMapEvent(place, () => { destination.TargetNodeKey = "侧门"; });
  assert.equal(place.EnterRoomOpt.Target_Node.TargetNodeKey, "侧门");
  editMapEvent(place, () => { destination.TargetNodeKey = ""; });
  assert.equal(place.EnterRoomOpt.Target_Node.TargetNodeKey, "");
  const areaView = area.data.Data.value.Nodes[0];
  place.OptionsDatas.length = 0;
  assert.ok(bindMapDestination(place, areaView));
  assert.ok(Object.keys(areaView).includes("EnterRoomOpt"));
  areaView.EnterRoomOpt.RoomKey = "药店";
  assert.equal(place.EnterRoomOpt.RoomKey, "药店");
  point.OptionsDatas[0].Checks.push({ __type: "RecordCheck" });
  editMapEvent(point, () => { enter.RoomKey = "诊所"; });
  assert.equal(point.EnterRoomOpt.RoomKey, "海岸线");
  assert.equal(branch.RoomKey, "海岸线");
});
