import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

function api() {
  const source = readFileSync(new URL("../editors/shared/story-layout.js", import.meta.url), "utf8");
  return vm.runInNewContext(source + "\n({storyLayout, storyScope, storyTarget, storyView, storyRefreshFocus})");
}
const task = {
  id: "t",
  type: "task",
  module: "旅店",
  chain: "委托",
  task: { NodeKey: "归还" },
  file: "m",
  path: "Nodes[1]",
};
const e = { file: "r", owner: "店员" };
const used = { id: "use", type: "step", e, file: "r", path: "Opts[1]" };
const parts = [{ id: "trigger", e, file: "r", main: true }, used, { id: "other", file: "r", e: {} }];
const graph = {
  nodes: [task, ...parts, { ...task, id: "otherTask", file: "another", module: "另一模块" }],
  edges: [
    { from: "trigger", to: "use", kind: "run" },
    { from: "use", to: "t", kind: "run" },
  ],
};

test("a task view follows its own events across files, keeping unrelated interactions out", () => {
  const { storyScope } = api();
  const ids = storyScope(graph, task);
  assert.deepEqual([...ids].sort(), ["t", "trigger", "use"]);
  assert.deepEqual([...storyScope(graph, { type: "room", file: "r" })].sort(), ["other", "trigger", "use"]);
});

test("a branch merge and a loop stay navigable without overlapping cards or changing ES3 data", () => {
  const { storyLayout } = api();
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: String(i) }));
  const edges = nodes
    .slice(1)
    .map((n) => ({ from: "0", to: n.id }))
    .concat({ from: "1", to: "9" }, { from: "3", to: "9" }, { from: "9", to: "1" }, { from: "4", to: "4" });
  const before = JSON.stringify([nodes, edges]);
  const layout = storyLayout(nodes, edges);
  assert.equal(layout.size, nodes.length);
  for (const [id, a] of layout)
    for (const [key, b] of layout) if (id !== key) assert.ok(Math.abs(a.x - b.x) >= a.w || Math.abs(a.y - b.y) >= a.h);
  assert.equal(JSON.stringify([nodes, edges]), before);
});

test("a task opens the actual node key, a selected line uses its own ES3 path", () => {
  const { storyTarget } = api();
  assert.deepEqual({ ...storyTarget(task) }, { chain: "委托", node: "归还" });
  assert.deepEqual({ ...storyTarget(used, "Opts[1].Dialogs[2].Data") }, { path: "Opts[1].Dialogs[2].Data" });
  const onCreate = { row: { root: "Data.value", steps: "CreateOpts", group: "role" } };
  assert.equal(storyTarget({ e: onCreate }, "Data.value").path, "Data.value.CreateOpts");
  assert.equal(storyTarget({ e: onCreate }, "Data.value.CreateOpts[0]").path, "Data.value.CreateOpts[0]");
});

test("tracing keeps the selected endpoint, only showing its actual upstream paths", () => {
  const { storyView } = api();
  const g = {
    ...graph,
    walk: () =>
      new Map([
        ["t", 0],
        ["use", 1],
      ]),
  };
  const view = storyView(g, task, task, "in", 1);
  assert.deepEqual(
    [...view.list].map((n) => n.id),
    ["t", "use"],
  );
  assert.equal(view.edges.length, 1);
});

test("refresh keeps an existing step, or returns to the trace origin without the deleted step's field path", () => {
  const { storyRefreshFocus } = api();
  const stage = { ...task };
  const step = { ...used };
  const byId = new Map([
    [stage.id, stage],
    [step.id, step],
  ]);
  const refresh = () => storyRefreshFocus(byId, used, task, "Opts[1].Dialogs[2].Data");
  assert.deepEqual({ ...refresh() }, { selected: step, anchor: stage, path: "Opts[1].Dialogs[2].Data" });
  byId.delete(step.id);
  const fallback = refresh();
  assert.equal(fallback.selected, stage);
  assert.equal(fallback.anchor, stage);
  assert.equal(fallback.path, undefined);
  byId.clear();
  assert.equal(refresh(), undefined);
  byId.set(step.id, step);
  assert.equal(refresh()?.selected, step);
  assert.equal(refresh().anchor, undefined);
});

test("task overview keeps each action that advances a stage, details expose the other steps", () => {
  const { storyView } = api();
  const summary = storyView(graph, task, null, "all", 0, true);
  assert.deepEqual(
    [...summary.list].map((n) => n.id),
    ["t", "use"],
  );
  assert.equal(storyView(graph, task, null, "all", 0, false).list.length, 3);
});
