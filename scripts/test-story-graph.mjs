import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { taskUses } from "../.pi/lib/task-uses.ts";

const read = (file) => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const { storyGraph, roomEventRows, roomStoryNodes } = runInNewContext(
  read("event-model.js") +
    read("room-story.js") +
    read("story-graph.js") +
    "\n({storyGraph, roomEventRows, roomStoryNodes})",
  { eventCatalog: JSON.parse(read("event-catalog.json")) },
);

const location = (folder, room) => ({
  module: "梦",
  room,
  file: "GameModules/" + folder + "/" + (room ? "Room/" + room + ".txt" : "ModuleForm.txt"),
});
const step = (name, fields) => ({ __type: "GamePlayEvent." + name, ...fields });
const event = (from, opts, title = "对话") => {
  const row = { root: "Design.value", r: { Opts: opts }, steps: "Opts", title };
  return { ...from, title, row, uses: taskUses({ Design: { value: row.r } }) };
};

test("A real ending traces the exit, record, return and item back to the basket", () => {
  const path = "Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/Room/TailorShop.txt";
  const doc = parseCompatibleEs3(
    readFileSync(new URL("../reference/old_tailor_shop/" + path, import.meta.url), "utf8"),
  );
  const room = { file: path, room: doc.Room.value.RoomKey, module: "OldTailorShop", start: true };
  const events = roomStoryNodes(doc.Design.value).flatMap((n) =>
    roomEventRows(n.c, n.path).map((row) => ({ ...room, row, title: row.title, owner: n.name })),
  );
  const before = JSON.stringify(events);
  const g = storyGraph({ rooms: [room], events, chains: [] }, { Item: { 906001: "银顶针" } });
  const end = g.nodes.find((n) => n.type === "end");
  assert.equal(end.file, path);
  assert.match(end.path, /Opts\[1\]$/);
  const pathToEnd = [...g.walk(end.id, "in").keys()].map((k) => g.byId.get(k));
  const item = pathToEnd.find((n) => n.type === "item" && n.item === 906001);
  assert.match(item.title, /银顶针/);
  assert.ok(g.adjacent(item.id, "out").some((a) => a.kind === "dep" && a.node.title === "把银顶针还给她"));
  assert.ok(pathToEnd.some((n) => n.title === "翻找针线篮"));
  assert.ok(!pathToEnd.some((n) => n.title === "和老太太再聊聊"));
  assert.ok(g.walk(item.id, "out").has(end.id));
  assert.ok(!g.walk(end.id, "in", 1).has(item.id));
  assert.equal(JSON.stringify(events), before);
});

test("Separate choices keep the exact task operation, price and branch even with identical titles", () => {
  const start = { ChainKey: "挂画", NodeKey: "问价", TaskDataType: 0 };
  const buy = (amount) => [
    step("ChangeRoleValueOption", { ChangeDatas: [{ EattrType: 106, ChangeValue: -amount }] }),
    step("Record.SaveTaskChainOption", { taskList: [start] }),
  ];
  const room = location("A", "展厅");
  const trade = event(room, [
    step("ShowSelectPanelOption", {
      NOptions: [
        { ConfigFuncs: buy(850) },
        {
          ConfigFuncs: [
            step("DiceCheckOption", {
              IgnoreGreatResult: true,
              ConfigResultFuncs: { SuccessOpts: buy(550), FailOpts: buy(850) },
            }),
          ],
        },
      ],
    }),
  ]);
  const chains = ["A", "B"].map((folder) => ({
    ...location(folder),
    path: "ModuleRecord.value.TaskChainConfigs[0]",
    chain: { ChainKey: "挂画", Nodes: [{ NodeKey: "问价" }] },
  }));
  const g = storyGraph({ rooms: [room], chains, events: [trade] });
  const [first, other] = g.nodes.filter((n) => n.type === "task");
  const incoming = g.adjacent(first.id, "in").filter((a) => a.kind === "run");
  assert.equal(incoming.length, 3);
  assert.equal(g.adjacent(other.id, "in").length, 0);
  const success = incoming.find((a) => a.node.path.includes("SuccessOpts")).node;
  assert.match(success.route, /成功/);
  assert.match(incoming.find((a) => a.node.path.includes("FailOpts")).node.route, /失败/);
  const route = [...g.walk(success.id, "in").keys()].map((k) => g.byId.get(k));
  assert.equal(route.filter((n) => n.type === "payment").length, 1);
  assert.match(route.find((n) => n.type === "payment").title, /550/);
  assert.ok(route.some((n) => n.type === "test"));
  assert.ok(route.some((n) => n.type === "choice"));
  assert.equal(g.byId.size, g.nodes.length);
});

test("The room overview only connects player transfers, leaving NPC moves on their own steps", () => {
  const rooms = ["博物馆", "大厅", "办公室"].map((name) => location("A", name));
  const moves = event(rooms[0], [
    step("EnterRoomOption", { RoomKey: "大厅", Target_Role: { TargetNpcKey: "特里斯" } }),
    step("EnterRoomOption", { RoomKey: "办公室", Target_Role: { IsHero: true } }),
  ]);
  const g = storyGraph({ rooms, events: [moves] });
  const targets = g
    .adjacent(g.nodes[0].id, "out")
    .map((a) => a.node)
    .filter((n) => n.type === "room");
  assert.equal(targets.length, 1);
  assert.equal(targets[0].room, "办公室");
});

test("Room keys, doors and tasks resolve within the owning module. Cycles stop at visited nodes", () => {
  const rooms = ["A", "B"].flatMap((folder) => [
    { ...location(folder, "诊所"), doors: [{ SelfKey: "前门", TargetKey: "后门" }] },
    { ...location(folder, "走廊"), doors: [{ SelfKey: "后门", TargetKey: "前门" }] },
  ]);
  const move = event(rooms[0], [
    step("Transfer.EnterRoomOption", { Target_Role: { TargetNpcKey: "特里斯" }, RoomKey: "走廊" }),
  ]);
  const g = storyGraph({ rooms, chains: [], events: [move] });
  const [r, dest] = g.nodes.filter((n) => n.type === "room");
  const reachable = g.walk(r.id, "out");
  assert.ok(reachable.has(dest.id));
  assert.equal(reachable.size, 4);
  const npc = g.nodes.find((n) => n.type === "move");
  assert.equal(g.walk(npc.id, "out").size, 2, "A transfer doesn't trigger every interaction at its destination");
  assert.match(npc.title, /特里斯/);
  assert.ok(g.adjacent(npc.id, "out").some((a) => a.kind === "related" && a.node === dest));
  assert.ok([...reachable.keys()].every((k) => g.byId.get(k).file.includes("/A/")));
});

test("Global events only resolve a unique chain. Whole-chain actions don't advance a random stage", () => {
  const chain = { ChainKey: "挂画", Nodes: [{ NodeKey: "取货" }, { NodeKey: "完成" }] };
  const chains = [{ ...location("A"), path: "ModuleRecord.value.TaskChainConfigs[0]", chain }];
  const global = event({ file: "Game/Item/3.txt", module: "" }, [
    step("Record.SaveTaskChainOption", {
      taskList: [
        { ChainKey: "挂画", TaskDataType: 1, NodeKey: "取货", SubTaskDataNodeKey: "完成" },
        { ChainKey: "挂画", TaskDataType: 4 },
      ],
    }),
    step("Record.SaveTaskChainOption", { taskList: [{ ChainKey: "挂画", TaskDataType: 3, NodeKey: "完成" }] }),
  ]);
  const g = storyGraph({ chains, events: [global] });
  const [finish, remove] = g.nodes.filter((n) => n.type === "step");
  assert.equal(g.adjacent(finish.id, "out").find((a) => a.node.task).node.title, "完成");
  assert.equal(g.adjacent(finish.id, "in").find((a) => a.node.task).node.title, "取货");
  assert.equal(remove.chainRefs[0].file, chains[0].file);
  assert.ok(!g.adjacent(remove.id, "out").some((a) => a.node.task));
  chains.push({ ...chains[0], ...location("B") });
  const ambiguous = storyGraph({ chains, events: [global] });
  assert.ok(!ambiguous.edges.some((edge) => ambiguous.byId.get(edge.to).task));
});

test("Generated text command runs its parsed steps, never the original conversion input", () => {
  const value = step("Drop.AddItemOption", { Id: 42 });
  const row = event(location("A", "诊所"), [
    step("OptionsToCommandLine", {
      Options: { ConfigBaseOpts: [value] },
      TextParser: { OptLines: [value] },
    }),
  ]);
  const g = storyGraph({ events: [row] });
  const items = g.nodes.filter((n) => n.item);
  assert.equal(items.length, 1);
  assert.match(items[0].path, /TextParser\.OptLines\[0\]$/);
});

test("Repeated area triggers share a single record link without losing their separate locations", () => {
  const events = Array.from({ length: 8 }, (_, i) =>
    event(location("A", "区" + i), [step("Record.SaveRecordOption", { WorldKey: "计数", RecordType: 1, Result: 4 })]),
  );
  for (const { row } of events) {
    row.check = "Checks";
    row.r.Checks = [{ __type: "RecordCheck", Type: 1, WorldKey: "计数", State: 0 }];
  }
  const g = storyGraph({ events });
  const shared = g.nodes.find((n) => n.aggregate);
  assert.match(shared.title, /计数/);
  assert.equal(g.adjacent(shared.id, "in").length, events.length);
  assert.equal(g.adjacent(shared.id, "out").length, events.length);
  assert.equal(g.walk(shared.id, "out").size, g.nodes.length);
});

test("Unit records stay on their own object. An empty custom world name falls back to WorldKey", () => {
  const room = location("A", "博物馆");
  const local = { ElementKey: "开关" },
    world = { WorldKey: "出口", UseCustomWorldKey: true, CustomWorldKey: "" };
  const write = event(room, [
    step("Record.SaveRecordOption", { RecordType: 0, ...local }),
    step("Record.SaveRecordOption", { RecordType: 1, ...world }),
  ]);
  const object = (i) => "Design.value.children[" + i + "].components[0].EventData.";
  write.row.root = object(0) + "Tags.Tags[0].Config";
  const readers = [0, 1].map((i) => {
    const e = event(room, []);
    e.row.root = object(i) + "Triggers[0]";
    e.row.check = "ConfigChecks";
    e.row.r.ConfigChecks = [
      { __type: "RecordCheck", Type: 0, State: 0, ...local },
      { __type: "RecordCheck", Type: 1, State: 0, ...world },
    ];
    return e;
  });
  const g = storyGraph({ events: [write, ...readers] });
  const [self, other] = g.nodes.filter((n) => n.main && n.e !== write);
  assert.equal(g.adjacent(self.id, "in").length, 2);
  assert.equal(g.adjacent(other.id, "in").length, 1);
});
