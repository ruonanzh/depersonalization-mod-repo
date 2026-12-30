import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { ModIndex, configRoot } from "../.pi/lib/mod-index.ts";

const file = key => configRoot + "GameModules/Park/Room/" + key + ".txt";
const door = (SelfKey, TargetKey) => ({
  __type: "MOD_Data_Door,Project.Scripts.Runtime", SelfKey, TargetKey,
});
const room = (key, x, to, module = "公园") => ({
  Room: { value: {
    __type: "MeshRoomConfig,Assembly-CSharp", RoomKey: key, ModuleKey: module,
    Localization_RoomName: { InputText: key + "站" }, Position: { x, y: -30 },
    InitHide: x > 0, ResTrigger: { DefaultIcon: { ReferenceType: 1012, Key: "station" } },
  } },
  Design: { value: { children: [{ components: to }] } },
});

test("mesh rooms carry only map details in the existing mod index, including nested doors", () => {
  const index = new ModIndex(), data = room("北", 200, [{ ...door("出口", "入口"), EventData: { Tags: {} } }]);
  index.ingest(file("N"), JSON.stringify(data));
  assert.deepEqual(index.first("Room", "北").mesh, {
    position: { x: 200, y: -30 }, hidden: true, icon: { ReferenceType: 1012, Key: "station" },
    links: [{ SelfKey: "出口", TargetKey: "入口" }],
  });
  data.Room.value.__type = "ExploreRoomConfig,Assembly-CSharp";
  index.ingest(file("N2"), JSON.stringify(data));
  assert.equal("mesh" in index.rows.at(-1), false);
});

test("mesh map connects reciprocal and one-way doors in the same module and uses the open draft", () => {
  const index = new ModIndex();
  index.ingest(file("A"), JSON.stringify(room("南", 0, [])));
  index.ingest(file("Z"), JSON.stringify(room("北", 100, [door("返回", "前往")])));
  index.ingest(file("B"), JSON.stringify(room("东", 300, [door("东门", "")])));
  index.ingest(file("D"), JSON.stringify(room("北", -500, [door("返回", "")], "其他")));
  const draft = room("南", 42, [door("前往", "返回"), door("出口", "东门"), door("孤门", "未创建")]);
  const nodes = draft.Design.value.children[0].components.map(c => ({ c }));
  const graph = runInNewContext(readFileSync(new URL("../editors/shared/mesh-map.js", import.meta.url), "utf8") + "\nmeshGraph");
  const map = graph(index.rows, draft.Room.value, nodes);
  assert.equal(map.places.length, 3);
  assert.equal(map.current.position.x, 42);
  assert.equal(map.dest(nodes[0]).file, file("Z"));
  assert.equal(map.dest(nodes[1]).name, "东站");
  assert.equal(map.dest(nodes[2]), undefined);
  assert.equal(map.edges.length, 2);
  assert.equal(map.edges.filter(e => e.both).length, 1);
  assert.equal(graph([], draft.Room.value, nodes).places.length, 1);
});
