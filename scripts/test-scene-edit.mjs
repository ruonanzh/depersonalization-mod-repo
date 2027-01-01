import test from "node:test";
import assert from "node:assert/strict";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
const tr = (id, x = 0) => ({
  __type: "Transform",
  _ES3Ref: id,
  localPosition: { x, y: 0, z: 0 },
  localScale: { x: 1, y: 1, z: 1 },
  localRotation: { x: 0, y: 0, z: 0, w: 1 },
});
const node = (id, ...components) => ({
  name: "obj",
  _ES3Ref: String(id),
  transformID: String(id + 1),
  components: [tr(String(id + 1)), ...components],
  children: [],
});
const sample = () => {
  const root = node(1),
    parent = node(3),
    child = node(
      5,
      {
        __type: "UnityEngine.BoxCollider2D",
        offset: { x: 0, y: 0 },
        size: { x: 2, y: 1 },
        isTrigger: false,
      },
      {
        __type: "UnityEngine.Rendering.Universal.Light2D",
        m_Intensity: 1,
        m_PointLightOuterRadius: 4,
      },
    );
  parent.components[0].localScale.x = 2;
  parent.children.push(child);
  root.children.push(parent);
  return root;
};
function roomCatalog() {
  const source = readFileSync("editors/room/catalog.js", "utf8");
  return JSON.parse(
    source
      .split("const profileCandidates = ")[1]
      .split(";\n")[0]
      .trim()
      .replace(/;$/, ""),
  );
}
test("room picker includes battle scene keys from both shipped catalogs", () => {
  const catalog = roomCatalog();
  for (const [scope, name] of [
    ["base", "城镇"],
    ["MDJX", "海岸溶洞"],
  ])
    assert.ok(catalog[scope].values.sceneBattle.some(([key]) => key === name));
});
const open = (data) => projectDefinition("room").open(JSON.stringify(data));
test("the room editor gets searchable original labels and atlas children without polluting 1021", () => {
  const data = roomCatalog();
  const materials = data.base.materials;
  assert.ok(materials);
  assert.ok(materials.tags.carton_1.includes("Box"));
  assert.ok(materials.paths.some(([path, name]) => path.endsWith("books:books_23") && name === "books_23"));
  assert.ok(!data.base.values.sceneImage.some(([k]) => k === "books_23"));
});
test("exploration draft moves one object under a scaled parent and keeps path data", async () => {
  const m = open({
    Room: {
      value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "r" },
    },
    Design: { value: sample() },
    PathFindScript: { value: "AQID" },
  });
  assert.ok(m.scene);
  const { sceneObjects, moveSceneObject } =
    await import("../tools/scene-objects.mjs");
  const target = sceneObjects(m.scene, 0).find((o) => o.node._ES3Ref === "5");
  moveSceneObject(target, 6, 1);
  const saved = JSON.parse(m.encode());
  assert.equal(
    saved.Design.value.children[0].children[0].components[0].localPosition.x,
    3,
  );
  assert.equal(saved.PathFindScript.value, "AQID");
});
test("template exposes light and scaled collision geometry while preserving unknowns", async () => {
  const m = open({
    Data: { value: { TemplateName: "garden" } },
    SceneTemplate: { value: sample() },
    unknown: 42,
  });
  const { sceneObjects, sceneOverlays } =
    await import("../tools/scene-objects.mjs");
  const layers = sceneOverlays(sceneObjects(m.scene, 0));
  assert.ok(layers.some((l) => l.group === "灯光"));
  assert.deepEqual(
    layers.find((l) => l.group === "辅助框").points[0],
    [-2, -0.5],
  );
  assert.equal(JSON.parse(m.encode()).unknown, 42);
});
test("light object switch survives automatic group changes and preserves brightness", async () => {
  const tree = sample(), parent = tree.children[0], child = parent.children[0];
  parent.active = false;
  child.active = true;
  child.components[2].enabled = false; // Unsupported by the game's Light2D reader.
  tree.components.push({__type:"PostProcessAutoAdjust", Lists:[structuredClone(parent)]});
  const m = open({SceneTemplate:{value:tree}});
  const {sceneObjects,sceneOverlays,setLightActive} = await import("../tools/scene-objects.mjs");
  const lamp = () => sceneOverlays(sceneObjects(m.scene,0)).find(l=>l.light);
  assert.equal(lamp().light.on,true);
  assert.equal(lamp().object.parent.autoSwitch,true);
  for (const state of [false,true]) {
    setLightActive(lamp().object, state);
    assert.equal(lamp().light.on,state);
    assert.equal(lamp().light.off,false);
    const root = JSON.parse(m.encode()).SceneTemplate.value;
    for (const group of [root.children[0],root.components[1].Lists[0]]) {
      assert.equal(group.active,false);
      assert.equal(group.children[0].active,state);
      assert.equal(group.children[0].components[2].m_Intensity,1);
    }
  }
});
test("automatic light groups cannot switch objects with the same ID under another root", () => {
  const design=sample(), light=sample();
  design.children[0].active=light.children[0].active=false;
  light.components.push({__type:"PostProcessAutoAdjust", Lists:[{_ES3Ref:"3"}]});
  const layers=sceneOverlays(sceneObjects({Design:{value:design},Light:{value:light}},0));
  assert.deepEqual(layers.filter(l=>l.light).map(l=>[l.object.section,l.light.on]),[["Design",false],["Light",true]]);
});

test("battle position follows the transform reference and updates its serialized copies", async () => {
  const tree = sample(),
    slot = tr("6");
  tree.components.push({
    __type: "BattleRoomNodeData,Assembly-CSharp",
    HeroPosDatas: [
      { Type: 1, PosNodes: [slot] },
      { Type: 2, PosNodes: [slot] },
    ],
  });
  const m = open({
    Room: {
      value: {
        __type: "BattleRoomConfig,Assembly-CSharp",
        RoomKey: "b",
        CameraSize: 3,
      },
    },
    Design: { value: tree },
  });
  const { sceneObjects, sceneOverlays, moveSceneObject } =
    await import("../tools/scene-objects.mjs");
  const layer = sceneOverlays(sceneObjects(m.scene, 0)).find(
    (l) => l.side === "我方",
  );
  assert.equal(layer.count, 1);
  moveSceneObject(layer.object, 4, 0);
  const d = JSON.parse(m.encode()).Design.value;
  assert.equal(d.components[1].HeroPosDatas[1].PosNodes[0].localPosition.x, 2);
  assert.equal(d.children[0].children[0].components[0].localPosition.x, 2);
});

import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
const jiti = createRequire(
  resolve(process.env.PI_DESKTOP_DIR ?? "../pi-desktop", "package.json"),
)("jiti").createJiti(import.meta.url, { fsCache: false });
test("template clone and remove are draft-only and regenerate IDs", async () => {
  const { draftScene } = await jiti.import("../.pi/lib/edit-room.ts");
  const art = node(3, {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    _ES3Ref: "11",
    sprite: { _ES3Ref: "321" },
  });
  const root = node(1);
  root.children.push(art);
  const source = JSON.stringify({
    SceneTemplate: { value: root },
    Data: { value: { TemplateName: "Garden" } },
  });
  const clone = await draftScene({
    params: {
      source,
      branch: 0,
      operation: {
        op: "clone",
        parentRef: "1",
        nodeRef: "3",
        name: "copy",
        position: { x: 2, y: 1, z: 0 },
      },
    },
  });
  const copied = JSON.parse(clone.source).SceneTemplate.value.children[1];
  assert.notEqual(copied._ES3Ref, "3");
  for (const c of copied.components)
    assert.deepEqual(Object.keys(c).slice(0, 3), ["__type", "_ES3Ref", "goID"]);
  assert.equal(copied.components[0].parent._ES3Ref, "2");
  const deleted = await draftScene({
    params: {
      source: clone.source,
      branch: 0,
      operation: { op: "remove", nodeRef: copied._ES3Ref },
    },
  });
  assert.equal(
    JSON.parse(deleted.source).SceneTemplate.value.children.length,
    1,
  );
});
test("fork template only for selected branch and never overwrite a file", async (t) => {
  const modRoot = mkdtempSync(join(tmpdir(), "scene-copy-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const root = join(modRoot, "Project_Depersonal/Assets/Resources/Config"),
    dir = join(root, "Game/SceneTemplate"),
    filePath = join(root, "GameModules/M/Room/R.txt");
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(root, "GameModules/M/Room"), { recursive: true });
  const template = JSON.stringify({
    Data: { value: { TemplateName: "Old" } },
    SceneTemplate: { value: sample() },
    PathFindScript: { value: "abc" },
  });
  const previous = JSON.stringify({
    Room: {
      value: {
        __type: "ExploreRoomConfig,Assembly-CSharp",
        ArtBranchConfig: [
          { BranchId: 0, BranchSceneKey: "Old" },
          { BranchId: 1, BranchSceneKey: "" },
        ],
      },
    },
  });
  writeFileSync(join(dir, "Old.txt"), template);
  writeFileSync(filePath, previous);
  const { forkScene } = await jiti.import("../.pi/lib/fork-scene.ts");
  const input = {
    modRoot,
    filePath,
    previous,
    content: previous,
    params: { branch: 1, name: "New" },
  };
  const implicit = JSON.stringify({
    ...JSON.parse(previous),
    Design: {
      value: {
        components: [
          {
            __type: "MapRoomDesignRoot,Assembly-CSharp",
            BranchDatas: [{ Node: { _ES3Ref: "99" }, Index: 2 }],
          },
        ],
      },
    },
  });
  const transfer = implicit.replace("ExploreRoomConfig", "TransferMapConfig");
  writeFileSync(filePath, transfer);
  const forkMap = branch => forkScene({
    ...input, previous: transfer, content: transfer, params: { branch, name: "Map" + branch },
  });
  for (const branch of [1, 2]) await assert.rejects(forkMap(branch), /INVALID_BRANCH/);
  assert.deepEqual(JSON.parse(await forkMap(0)).Room.value.ArtBranchConfig, [
    { BranchId: 0, BranchSceneKey: "Map0" }, { BranchId: 1, BranchSceneKey: "" },
  ]);
  for (const branch of [2, 0]) {
    writeFileSync(filePath, implicit);
    const name = "Copy" + branch;
    const copy = await forkScene({
      ...input,
      previous: implicit,
      content: implicit,
      params: { branch, name },
    });
    assert.deepEqual(
      JSON.parse(copy).Room.value.ArtBranchConfig.map((b) => b.BranchSceneKey),
      branch ? ["Old", "", name] : [name, "Old", "Old"],
    );
  }
  writeFileSync(filePath, previous);
  const result = await forkScene(input);
  assert.deepEqual(
    JSON.parse(result).Room.value.ArtBranchConfig.map((b) => b.BranchSceneKey),
    ["Old", "New"],
  );
  assert.equal(
    JSON.parse(readFileSync(join(dir, "New.txt"))).Data.value.TemplateName,
    "New",
  );
  assert.equal(readFileSync(join(dir, "Old.txt"), "utf8"), template);
  const rootOf = (name) => JSON.parse(readFileSync(join(dir, name + ".txt"))).SceneTemplate.value;
  const lights = rootOf("New").children.find(n => n.name === "LightRoot");
  assert.ok(lights, "new template needs a light root");
  const [light] = lights.children;
  assert.deepEqual(lights.components[1].Branchs, []);
  assert.equal(light.name, "DefaultGlobalLight");
  assert.equal(light.active, false);
  assert.equal(light.components[0].parent._ES3Ref, lights.transformID);
  assert.equal(light.components[1].m_LightType, 4);
  assert.equal(light.components[1].goID, light._ES3Ref);
  await forkScene({...input, previous:result, content:result, params:{branch:1, name:"Again"}});
  assert.deepEqual(rootOf("Again").children, rootOf("New").children);
  await assert.rejects(
    forkScene({
      ...input,
      previous: result,
      content: result,
      params: { branch: 0, name: "New" },
    }),
  );
});
test("backup light uses the assigned component before the direct child name without changing existing scenes", () => {
  const root = node(1, {__type:"MapRoomLightRoot,Assembly-CSharp", DefaultLight:null});
  root.name = "LightRoot";
  const global = id => node(id, {__type:"UnityEngine.Rendering.Universal.Light2D", _ES3Ref:String(id+2), m_LightType:4});
  const other = global(4), named = global(7);
  other.name = "Global";
  named.name = "DefaultGlobalLight";
  root.children.push(other);
  const labels = () => sceneOverlays(sceneObjects({Light:{value:root}},0)).map(l=>l.name);
  const original = structuredClone(root);
  assert.deepEqual(labels(), ["Global"]);
  assert.deepEqual(root, original);
  root.children.push(named);
  assert.deepEqual(labels(), ["Global", "备用全局光"]);
  root.components[1].DefaultLight = {_ES3Ref:"6"};
  assert.deepEqual(labels(), ["备用全局光", "DefaultGlobalLight"]);
});

test("workshop templates with only transform IDs support add, clone and delete without rewriting existing IDs", async () => {
  const { draftScene } = await jiti.import("../.pi/lib/edit-room.ts");
  const art = node(3, {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    _ES3Ref: "11",
    sprite: { _ES3Ref: "321" },
  });
  const root = node(1);
  root.children.push(art);
  for (const n of [root, art]) {
    delete n._ES3Ref;
    delete n.transformID;
  }
  const source = JSON.stringify({
    SceneTemplate: { value: root },
    Data: { value: { TemplateName: "Garden" } },
  });
  const clone = await draftScene({
    params: {
      source,
      branch: 0,
      operation: {
        op: "clone",
        parentRef: "2",
        nodeRef: "4",
        name: "copy",
        position: { x: 2, y: 1, z: 0 },
      },
    },
  });
  assert.equal(
    JSON.parse(clone.source).SceneTemplate.value.children[0]._ES3Ref,
    undefined,
  );
  const del = await draftScene({
    params: {
      source: clone.source,
      branch: 0,
      operation: { op: "remove", nodeRef: "4" },
    },
  });
  assert.equal(
    JSON.parse(del.source).SceneTemplate.value.children[0].name,
    "copy",
  );
});

import { sceneObjects, sceneOverlays, reparentSceneObject } from "../tools/scene-objects.mjs";

test("only the active branch is shown, with common objects kept separate", () => {
  const root=node(1,{__type:"MapRoomDesignRoot,Assembly-CSharp",Common:{_ES3Ref:"4"},
    BranchDatas:[{Index:0,Node:{_ES3Ref:"6"}},{Index:1,Node:{_ES3Ref:"8"}}]});
  const common=node(3), first=node(5), second=node(7);
  common.children.push(node(9));
  root.children.push(common,first,second);
  const data={Design:{value:root}};
  for (const branch of [0,1,0]) {
    const rows=sceneObjects(data,branch);
    assert.deepEqual(rows.map(o=>o.node._ES3Ref),["1","3","9",branch?"7":"5"]);
    assert.throws(()=>reparentSceneObject(rows[2],rows[3]));
    assert.equal(common.children.length,1);
  }
});
test("regrouping preserves world geometry, child identity and parent links", () => {
  const root = sample(), parent = root.children[0], item = parent.children[0];
  const child = node(7), target = node(9);
  child.components[0].localPosition.x = 1;
  item.children.push(child);
  item.components[0].localPosition.x = 3;
  parent.components[0].localPosition.y = 5;
  target.components[0].localPosition.x = -1;
  target.components[0].localScale.x = 0.5;
  root.children.push(target);
  const read = () => sceneObjects({ Art: {value:root} },0);
  const [, , from, sub, to] = read();
  assert.throws(()=>reparentSceneObject(from,sub));
  assert.equal(parent.children[0],item);
  reparentSceneObject(from,to);
  assert.equal(parent.children.length,0);
  assert.equal(target.children[0],item);
  assert.deepEqual(item.components[0].parent,{_ES3Ref:target.transformID});
  assert.equal(item.children[0],child);
  const after=read();
  for(const o of [from,sub])assert.deepEqual(after.find(a=>a.node===o.node).position,o.position);
  const before=JSON.stringify(root);
  assert.throws(()=>reparentSceneObject(after.at(-1),sceneObjects({Design:{value:node(15)}},0)[0]));
  assert.equal(JSON.stringify(root),before);
});
const box3 = {
  __type: "UnityEngine.BoxCollider,UnityEngine.PhysicsModule",
  size: { x: 1, y: 1, z: 1 },
  isTrigger: false,
};
test("an interaction box and a linked child stay with the event even without isTrigger", () => {
  const root = node(
    1,
    {
      __type: "MOD_Data_Node,Assembly-CSharp",
      _ES3Ref: "8",
      NodeName: { InputText: "翻找针线篮" },
      EventData: {},
    },
    box3,
  );
  root.children.push(
    node(
      3,
      {
        __type: "MOD_Extend_Link,Assembly-CSharp",
        LinkElement: { _ES3Ref: "8" },
      },
      box3,
    ),
  );
  const objects = sceneObjects({ Design: { value: root } }, 0);
  const rows = sceneOverlays(objects);
  assert.deepEqual(
    rows.map((l) => l.group),
    ["互动范围", "互动范围"],
  );
  assert.equal(rows[1].owner, objects[0]);
  assert.equal(rows[0].component.isTrigger, false);
});
test("group equal helper boxes per object without changing serialized components", () => {
  const root = node(
    1,
    { __type: "UnityEngine.SpriteRenderer" },
    ...Array.from({ length: 224 }, (_, i) => ({
      ...box3,
      _ES3Ref: String(i + 10),
      size: { ...box3.size, x: i < 8 ? 1 : 2 },
    })),
  );
  const before = JSON.stringify(root);
  const rows = sceneOverlays(sceneObjects({ Art: { value: root } }, 0));
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((l) => l.components.length),
    [8, 216],
  );
  assert.ok(
    rows.every((l) => l.group === "辅助框" && !l.name.includes("阻挡")),
  );
  assert.equal(JSON.stringify(root), before);
});
test("only eligible 2D shapes in the scan mask are obstacles, including outside PathFind", () => {
  const data = { Design: { value: sample() }, PathFind: { value: sample() } };
  data.Design.value.children[0].children[0].layer = 6;
  data.PathFind.value.children[0].children[0].layer = 10;
  const rows = sceneOverlays(sceneObjects(data, 0), 64).filter((l) => l.points);
  assert.deepEqual(
    rows.map((l) => l.group),
    ["禁行区域", "辅助框"],
  );
});
test("nearby artwork and interactions are separate from direct links", async () => {
  const { sceneRelations } = await import("../tools/scene-objects.mjs");
  const root = node(1);
  root.children = [
    node(3, { __type: "MOD_Data_Node", EventData: {}, BindNpc: "shop" }, box3),
    node(5, { __type: "MOD_Data_Npc", RoleKey: "shop" }),
    node(7, { __type: "UnityEngine.SpriteRenderer" }),
  ];
  const objects = sceneObjects({ Design: { value: root } }, 0);
  const [event, npc, art] = objects.slice(1).map((object, i) => ({
    object,
    id: i,
    group: ["交互点", "人物", "房间物件"][i],
    x: 0,
    y: 0,
  }));
  const [area] = sceneOverlays(objects);
  area.id = 3;
  const list = [event, npc, art, area];
  const rows = sceneRelations(event, list);
  assert.ok(rows.some((r) => r.layer === npc && r.bound && !r.nearby));
  assert.ok(
    sceneRelations(npc, list).some((r) => r.layer === event && r.bound),
  );
  assert.ok(
    sceneRelations(art, list).some(
      (r) => r.layer === event && !r.bound && r.nearby,
    ),
  );
  assert.ok(rows.some((r) => r.layer === area && !r.nearby));
  assert.ok(rows.some((r) => r.layer === art && r.nearby));
  art.x = 20;
  assert.ok(!sceneRelations(event, list).some((r) => r.layer === art));
});

test("an event links to its referenced prop and back, regardless of distance or embedded name", async () => {
  const {sceneRelations}=await import("../tools/scene-objects.mjs");
  const root=node(1);
  root.children=[
    node(3,{__type:"MOD_Data_Node",Trans_Nodes:[{_ES3Ref:"5",name:"旧名"},{_ES3Ref:"5"},{_ES3Ref:"3"}]}),
    node(5,{__type:"UnityEngine.SpriteRenderer"}),
  ];
  const [,trigger,prop,,other]=sceneObjects({Design:{value:root},Art:{value:{...node(1),children:[node(5)]}}},0);
  const rows=[trigger,prop,other].map((object,id)=>({id,object,group:id?"房间物件":"交互点",x:id*20,y:0}));
  assert.deepEqual(sceneRelations(rows[0],rows).map(r=>[r.layer.id,r.nearby]),[[1,false]]);
  assert.deepEqual(sceneRelations(rows[1],rows).map(r=>[r.layer.id,r.nearby]),[[0,false]]);
});

test("area navigation uses the event as its anchor instead of listing unrelated events", async () => {
  const { sceneRelations } = await import("../tools/scene-objects.mjs");
  const owner = { parts: [] };
  const event = { id: 1, object: owner, group: "交互点", x: 0, y: 0 };
  const area = {
    id: 2,
    object: owner,
    owner,
    group: "互动范围",
    points: [
      [-1, -1],
      [1, 1],
    ],
  };
  const exit = { id: 3, group: "交互点", x: 1, y: 0 };
  const basket = { id: 4, group: "场景模板", x: 0, y: 0.5 };
  const layers = [event, area, exit, basket];
  assert.deepEqual(
    sceneRelations(area, layers).map((r) => r.layer.id),
    [1, 4],
  );
});

test("station positions use translation only and range dragging respects object scale", async () => {
  const { moveSceneGuide } = await import("../tools/scene-objects.mjs");
  const station = (x, IsWorld = false) => ({ IsWorld, Pos: { x, y: 0, z: 0 } });
  const unit = {
    __type: "MOD_Data_Npc",
    Key: "A",
    PosData: station(0),
    InteractivePosDatas: [station(1), station(4, true)],
  };
  const box = {
    __type: "UnityEngine.BoxCollider",
    center: { x: 0, y: 0, z: 3 },
    size: { x: 1, y: 1 },
  };
  const o = {
    node: { name: "npc" },
    position: { x: 2, y: 0, z: 0 },
    ancestors: [
      null,
      {
        localPosition: { x: 2, y: 0, z: 0 },
        localScale: { x: 2, y: 1, z: 1 },
        localRotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    parts: [unit, box],
    slots: [],
  };
  const layers = sceneOverlays([o]);
  const spots = layers.filter((l) => l.group === "互动时的玩家站立位置");
  assert.deepEqual(
    spots.map((l) => l.x),
    [3, 4],
  );
  for (const l of layers) moveSceneGuide(l, 2, 1);
  assert.deepEqual(
    unit.InteractivePosDatas.map((p) => p.Pos.x),
    [3, 6],
  );
  assert.deepEqual(box.center, { x: 1, y: 1, z: 3 });
  assert.equal(o.position.x, 2);
});

test("draft additions return the new reference and standalone lights and obstacles honor deletion references", async () => {
  const { draftScene } = await jiti.import("../.pi/lib/edit-room.ts");
  const draft = (source, operation) =>
    draftScene({ params: { source, branch: 0, operation } });
  for (const type of [
    "UnityEngine.Rendering.Universal.Light2D",
    "UnityEngine.BoxCollider2D",
  ]) {
    const root = node(1);
    if (type === "UnityEngine.BoxCollider2D") delete root.children;
    const addition = node(5, { __type: type, _ES3Ref: "7", m_LightType: 3 });
    const source = JSON.stringify({ SceneTemplate: { value: root } });
    const added = await draft(source, {
      op: "add",
      parentRef: "1",
      node: addition,
    });
    const result = JSON.parse(added.source);
    const id = result.SceneTemplate.value.children[0]._ES3Ref;
    assert.equal(added.nodeRef, id);
    const remove = { op: "remove", nodeRef: id };
    const removed = await draft(added.source, remove);
    assert.equal(
      JSON.parse(removed.source).SceneTemplate.value.children.length,
      0,
    );
    result.SceneTemplate.value.components[0].linked = { _ES3Ref: id };
    assert.equal((await draft(JSON.stringify(result), remove)).blocked, true);
  }
});
test("only independent guides expose whole-object operations", async () => {
  const { independentGuide } = await import("../tools/room-layout.ts");
  const light = node(3, {
    __type: "UnityEngine.Rendering.Universal.Light2D",
    m_LightType: 3,
  });
  assert.ok(independentGuide(light));
  light.components[1].m_LightType = 4;
  assert.ok(!independentGuide(light));
  const box = node(4, { __type: "UnityEngine.BoxCollider2D" });
  assert.ok(independentGuide(box));
  box.components.push({ __type: "MOD_Data_Node" });
  assert.ok(!independentGuide(box));
  box.components.pop();
  box.children.push(node(9));
  assert.ok(!independentGuide(box));
});
