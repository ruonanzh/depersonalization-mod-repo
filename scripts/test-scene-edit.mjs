import test from "node:test";
import assert from "node:assert/strict";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";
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
test("room picker includes battle scene keys from both shipped catalogs", () => {
  const source = readFileSync("editors/room/catalog.js", "utf8");
  const catalog = JSON.parse(
    source
      .split("const profileCandidates = ")[1]
      .split(";\n")[0]
      .trim()
      .replace(/;$/, ""),
  );
  for (const [scope, name] of [
    ["base", "城镇"],
    ["MDJX", "海岸溶洞"],
  ])
    assert.ok(catalog[scope].values.sceneBattle.some(([key]) => key === name));
});
const open = (data) => projectDefinition("room").open(JSON.stringify(data));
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
    layers.find((l) => l.group === "碰撞").points[0],
    [-2, -0.5],
  );
  assert.equal(JSON.parse(m.encode()).unknown, 42);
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
  await assert.rejects(
    forkScene({
      ...input,
      previous: result,
      content: result,
      params: { branch: 0, name: "New" },
    }),
  );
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
