import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { readFileSync, realpathSync } from "node:fs";
import { scanMod, configRoot } from "../.pi/lib/mod-index.ts";

const read = (name) => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const task = { ChainKey: "微笑死者案", NodeKey: "诊所", SubTaskDataNodeKey: "休假", TaskDataType: 1 };
const room = {
  Room: { value: { RoomKey: "博物馆" } },
  Design: { value: { children: [{ name: "箱子", components: [{ EventData: {
    ConfigChecks: [{ TaskChainKey: task.ChainKey, TaskNodeKey: task.NodeKey }],
    Opts: [{ NOptions: [{ Localization_Description: {InputText:"成交"}, ConfigFuncs: [
      { __type: "GamePlayEvent.Record.SaveTaskChainOption, Project.Scripts.Runtime", taskList: [task] },
    ] }], Options: [{ TaskChainKey: "已废弃" }] }],
  } }] }] } },
};

test("Module reference lookup reuses the current index traversal and keeps the exact step", async () => {
  const hits = [];
  const idx = await scanMod(async () => ({ directories: [], files: ["Museum.txt"] }),
    async () => JSON.stringify(room), (file, root) => hits.push([file, root.Room.value.RoomKey]));
  assert.deepEqual(idx.unreadable, []);
  assert.deepEqual(hits, [[configRoot + "Museum.txt", "博物馆"]]);
  const { taskUses } = await import("../.pi/lib/task-uses.ts");
  const [check, step, duplicate] = taskUses(room);
  assert.equal(duplicate, undefined);
  assert.equal(check.chain, task.ChainKey);
  assert.equal(check.node, task.NodeKey);
  assert.equal(step.next, "休假");
  assert.equal(step.node, "诊所");
  assert.match(step.title, /成交/);
  assert.equal(step.path, "Design.value.children[0].components[0].EventData.Opts[0].NOptions[0].ConfigFuncs[0]");
  assert.equal(taskUses({ ModuleRecord: {value:{TaskChainConfigs:[task]}} }).length, 0);
});

test("A task in a door's extra route opens that route, including its original conditions", () => {
  const rows = vm.runInNewContext(read("event-model.js") + "\nroomEventRows");
  const first = { Checks: [], Options: [] };
  const door = { __type: "MOD_Data_Door,Assembly-CSharp",
    InsertOpt: { CheckOptions: [first] }, ConfigBeforeOpts: [] };
  const route = rows(door, "door").find(r => r.root === "door.InsertOpt.CheckOptions[0]");
  assert.equal(route.r, first);
  assert.equal(route.steps, "Options");
  assert.equal(route.check, "Checks");
});

test("Story cards reuse the two original role slots and read current task names from the module draft", () => {
  const cards = [];
  const { mountRoleEvent, eventTaskChoices } = vm.runInNewContext(
    read("events.js") + "\n" + read("story-events.js") + "\nmountEventCard = capture; ({mountRoleEvent,eventTaskChoices})",
    { capture: (_, props) => cards.push(props), doc: { Data: { value: {} } } });
  const v = { AnimationList: [{ Key: "挥手" }] };
  for (const slot of ["CreateOpts", "DeathOpts"])
    mountRoleEvent({}, v, slot, slot, change => change());
  assert.equal(v.CreateOpts, undefined);
  const row = cards[0].rows[0];
  assert.equal(row.root, "Data.value");
  assert.equal(row.steps, "CreateOpts");
  cards[0].edit(() => (row.r[row.steps] = [{ SpriteAnimName: "挥手" }]));
  assert.equal(v.CreateOpts[0].SpriteAnimName, "挥手");
  assert.equal(v.DeathOpts, undefined);
  const records = { TaskChainConfigs: [{ ChainKey: task.ChainKey, Nodes: [{ NodeKey: "诊所" }] }] };
  const stage = () => eventTaskChoices(records)[0].nodes[0];
  assert.equal(stage().name, "诊所");
  records.TaskChainConfigs[0].Nodes[0].NodeName = { InputText: "去诊所调查" };
  assert.equal(stage().name, "去诊所调查");
  assert.equal(stage().key, "诊所");
});

test("An editor jump survives different path separators, stays in the module and is consumed once", async (t) => {
  const root = resolve(import.meta.dirname, "..");
  const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
  const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
  const ext = await jiti.import(join(root, ".pi/extensions/dp-apply-fields.ts"));
  let actions;
  ext.default({ registerCommand(name, opts) { actions = opts.editorActions; } });
  const openedRoot = mkdtempSync(join(tmpdir(), "dp-event-target-"));
  const modRoot = realpathSync.native(openedRoot);
  t.after(async () => (await import("node:fs/promises")).rm(modRoot, {recursive: true, force: true}));
  for (const folder of ["A", "B"]) {
    const path = join(modRoot, configRoot, "GameModules", folder, "Room");
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "..", "ModuleForm.txt"), JSON.stringify({Module:{value:{ModuleKey:folder}}}));
    writeFileSync(join(path, "Museum.txt"), JSON.stringify(room));
  }
  const file = configRoot + "GameModules/A/ModuleForm.txt";
  const focus = { chain: task.ChainKey, node: task.NodeKey };
  const load = (path) => actions.get_candidates.run({modRoot, filePath: join(openedRoot, path).replaceAll("\\", "/")});
  await actions.event_target.run({ modRoot, params: { file, focus } });
  assert.equal((await load(file.replace("/A/", "/B/"))).focus, undefined);
  const result = await load(file);
  assert.deepEqual(result.focus, focus);
  assert.equal(result.uses.length, 2);
  assert.ok(result.uses.every(x => x.file.includes("/A/Room/")));
  assert.equal((await load(file)).focus, undefined);
  const hit = result.uses[1];
  await actions.event_target.run({modRoot, params:{file:hit.file, focus:{path:hit.path}}});
  assert.equal((await load(hit.file)).focus.path,hit.path);
});
