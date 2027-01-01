import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { roomReferenceErrors } from "../.pi/lib/room-design.ts";
import { transferRegistration } from "../.pi/lib/transfer-map.ts";
import { compareSceneDepth } from "../tools/room-layout.ts";
import * as scene from "../tools/scene-objects.mjs";

const jiti = createRequire(resolve(process.env.PI_DESKTOP_DIR ?? "../pi-desktop", "package.json"))
  ("jiti").createJiti(import.meta.url, { fsCache: false });
const { draftScene } = await jiti.import("../.pi/lib/edit-room.ts");
const editor = projectDefinition("room");
const path = "UI/Textures/Atlas/ModuleClear/moduleClearPanel_bg";
const point = (x = 0, y = 0) => ({ x, y, z: 0 });
function node(id, name, ...parts) {
  const transform = { __type: "Transform", localPosition: point(), localScale: { x: 1, y: 1, z: 1 },
    localRotation: { ...point(), w: 1 } };
  return { name, _ES3Ref: String(id), transformID: String(id + 1), children: [],
    components: [transform, ...parts].map((part, i) => ({ ...part, _ES3Ref: String(id + i + 1), goID: String(id) })) };
}
function map() {
  const art = node(1, "ArtRoot"), design = node(10, "Design");
  art.active = false;
  art.children.push(node(20, "Map", {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    sprite: null, sortingLayerName: "BG", sortingOrder: 3,
  }, { __type: "EasySave_Sprite,Project.Scripts.Runtime", ResPath: path }));
  design.children.push(node(30, "Pier", {
    __type: "MOD_Data_TransferMapNode,Project.Scripts.Runtime", Key: "Pier", NodeName: { InputText: "码头" },
  }));
  return { Room: { value: { __type: "TransferMapConfig,Project.Scripts.Runtime", RoomKey: "Town" } },
    Art: { value: art }, Design: { value: design } };
}

test("draft map layer creation, cloning and removal keep the inactive art root, places and registration", async () => {
  const original = map();
  let source = JSON.stringify(original);
  const apply = async operation => {
    const next = await draftScene({ params: { source, branch: 0, operation } });
    source = next.source;
    return next.nodeRef;
  };
  const layer = original.Art.value.children[0];
  const fresh = await apply({ op: "add", parentRef: "1", node: layer });
  const copy = await apply({ op: "clone", nodeRef: fresh, parentRef: "1", name: "副本", position: point(1, 2) });
  assert.notEqual(copy, fresh);
  await apply({ op: "remove", nodeRef: fresh });
  const saved = editor.open(source).scene;
  assert.deepEqual(saved.Design, original.Design);
  assert.equal(transferRegistration("GameModules/A/Room/Town.txt", original, saved), undefined);
  assert.equal(saved.Art.value.active, false);
  assert.deepEqual(saved.Art.value.children.map(n => n._ES3Ref), ["20", copy]);
  assert.equal(saved.Art.value.children[1].components[2].ResPath, path);
  assert.deepEqual(roomReferenceErrors(saved), []);
});

test("switching between native paths, scenery and map textures keeps one source and the layer transform", () => {
  const data = map();
  let source = JSON.stringify(data);
  const swap = (textureKey, textureType, key, type, resourcePath) => {
    const doc = editor.open(source), objects = scene.sceneObjects(doc.scene, 0);
    const o = objects.find(o => o.node.name === "Map"), layer = { textureKey, textureType };
    const target = scene.scenePictureTarget(o, layer, objects);
    scene.replaceScenePicture(o, target, layer, key, data.Room.value.__type, resourcePath, type);
    source = doc.encode();
    const parts = editor.open(source).scene.Art.value.children[0].components;
    assert.equal(parts.length, 3);
    assert.deepEqual(parts.slice(0, 2), data.Art.value.children[0].components.slice(0, 2));
    if (resourcePath) assert.equal(parts[2].ResPath, path);
    else assert.deepEqual(parts[2].Config.SpriteTexture, { ReferenceType: type, Key: key });
  };
  swap(path, 1020, "desk", 1021);
  swap("desk", 1021, "chart", 1020);
  swap("chart", 1020, "table", 1021);
  swap("table", 1021, "path:" + path, 1021, path);
});

test("a dormant map layer cannot take a referenced child with it", async () => {
  const data = map(), layer = data.Art.value.children[0];
  layer.children.push(node(50, "Label", {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    sprite: { _ES3Ref: "72" }, sortingLayerName: "BG", sortingOrder: 4,
  }));
  const result = await draftScene({ params: {
    source: JSON.stringify(data), operation: { op: "remove", nodeRef: layer._ES3Ref }, branch: 0,
  } });
  assert.equal(result.blocked, true);
  assert.ok(result.references.some(r => r.kind === "child prop"));
});

test("a map layer moves by one visible step even when depth and sorting orders tie", () => {
  const layers = [-5, 3, 3, 3, 10].map((order, id) => ({
    id, depth: { order, group: "BG", z: 0 }, y: 0,
    object: { parts: [
      { __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule", sortingOrder: order },
      { Config: { SortOrder: order, SpriteTexture: { ReferenceType: 1020 } } },
    ] },
  }));
  const sorted = () => layers.toSorted((a, b) => compareSceneDepth(a.depth, b.depth, a.y, b.y));
  const order = () => sorted().map(l => l.id);
  assert.equal(scene.moveMapLayer(sorted(), layers[4], 1), false);
  assert.equal(scene.moveMapLayer(sorted(), layers[1], 1), true);
  assert.deepEqual(order(), [0, 2, 1, 3, 4]);
  assert.deepEqual([layers[0].depth.order, layers[4].depth.order], [-5, 10]);
  assert.equal(scene.moveMapLayer(sorted(), layers[1], -1), true);
  assert.deepEqual(order(), [0, 1, 2, 3, 4]);
  for (const { depth, object } of layers) {
    assert.equal(object.parts[0].sortingOrder, depth.order);
    assert.equal(object.parts[1].Config.SortOrder, depth.order);
  }
});
