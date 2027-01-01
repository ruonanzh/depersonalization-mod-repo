import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { roomLayers } from "../tools/room-layout.ts";
import { sceneObjects, scenePictureTarget, replaceScenePicture } from "../tools/scene-objects.mjs";
import { roomStructure } from "../tools/room-structure.ts";
import { readRoomProps, spriteComponents } from "../tools/room-props.ts";
import { scanRoomSources } from "../tools/find-room-content.ts";
import { searchRooms } from "../tools/room-search-index.ts";

const atlas = "GameModule/Common/Texture/Library/books:books_9";
const pathPart = () => ({ __type: "EasySave_Sprite,Project.Scripts.Runtime", _ES3Ref: "6", goID: "3", ResPath: atlas });
const texture = key => ({
  __type: "CustomSpriteRenderEditor,Project.Scripts.Runtime", _ES3Ref: "7", goID: "3",
  Config: { SpriteTexture: { Key: key, ReferenceType: 1021 }, IsCustomPivot: true, SpritePivot: { x: 0.5, y: 0 } },
});
const transform = id => ({
  __type: "Transform", _ES3Ref: id, localPosition: { x: 1, y: 2, z: 0 },
  localScale: { x: 1, y: 2, z: 1 }, localRotation: { x: 0, y: 0, z: 0, w: 1 },
});
function template(...sources) {
  const picture = {
    _ES3Ref: "3", name: "台灯", active: true, children: [],
    components: [
      transform("4"),
      { __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule", _ES3Ref: "5", goID: "3", sprite: null,
        color: { r: 1, g: 0.4, b: 0.5, a: 0.7 }, sortingLayerName: "Front", sortingOrder: 3, flipX: true },
      ...sources,
    ],
  };
  return { Data: { value: { TemplateName: "Lobby" } },
    SceneTemplate: { value: { _ES3Ref: "1", name: "ArtRoot", components: [transform("2")], children: [picture] } } };
}
function swap(data, oldKey, next, resourcePath) {
  const model = projectDefinition("room").open(JSON.stringify(data));
  const objects = sceneObjects(model.scene, 0), o = objects[1];
  const layer = { textureKey: oldKey, textureType: 1021, anchor: { x: 0.25, y: 0.4 } };
  const target = scenePictureTarget(o, layer, objects);
  assert.ok(target);
  replaceScenePicture(o, target, layer, next, undefined, resourcePath);
  return projectDefinition("room").open(model.encode()).scene;
}

test("registered sprite, named atlas slice, plain path and registered sprite round-trip on the same object", () => {
  const original = template(texture("old"));
  const parts = original.SceneTemplate.value.children[0].components;
  parts[1].sprite = { _ES3Ref: "88" };
  const a = swap(original, "old", "path:" + atlas, atlas);
  const after = a.SceneTemplate.value.children[0].components;
  assert.deepEqual(after.slice(0, 2), [parts[0], { ...parts[1], sprite: null }]);
  assert.equal(after.length, 3);
  assert.deepEqual(after[2], { ...pathPart(), _ES3Ref: after[2]._ES3Ref });
  assert.ok(after[2]._ES3Ref && after[2]._ES3Ref !== "7");
  const b = swap(a, atlas, "path:Atlas/RoomSquare", "Atlas/RoomSquare");
  assert.deepEqual(b.SceneTemplate.value.children[0].components[2], { ...after[2], ResPath: "Atlas/RoomSquare" });
  const c = swap(b, "Atlas/RoomSquare", "custom");
  const result = c.SceneTemplate.value.children[0].components;
  assert.equal(result.length, 3);
  assert.equal(result[2].Config.SpriteTexture.Key, "custom");
  assert.deepEqual(result[2].Config.SpritePivot, { x: 0.25, y: 0.4 });
  assert.deepEqual(result[2].Config.SpriteColor, parts[1].color);
});

test("a saved path with an empty editor key can be replaced without leaving a competing source", () => {
  const data = template(pathPart(), texture(""));
  const result = swap(data, atlas, "replacement").SceneTemplate.value.children[0].components;
  assert.equal(result.filter(c => c.ResPath).length, 0);
  assert.equal(result.filter(c => c.Config?.SpriteTexture).length, 1);
  assert.equal(result.find(c => c.Config)?.Config.SpriteTexture.Key, "replacement");
});

test("selecting a path on a raw Sprite reference leaves unrelated components and child nodes intact", () => {
  const collider = { __type: "UnityEngine.BoxCollider2D,UnityEngine.Physics2DModule", _ES3Ref: "24", goID: "3", isTrigger: true };
  const data = template(collider);
  const node = data.SceneTemplate.value.children[0];
  node.components[1].sprite = { _ES3Ref: "72" };
  node.children.push({ name: "Shadow", _ES3Ref: "9", components: [transform("10")] });
  const result = swap(data, "台灯", "path:" + atlas, atlas).SceneTemplate.value.children[0];
  assert.deepEqual(result.children, node.children);
  assert.deepEqual(result.components[2], collider);
  assert.equal(result.components[1].sprite, null);
  assert.equal(result.components[3].ResPath, atlas);
});

test("Agent room search, selection and copying preserve the complete game path and slice name", async t => {
  const root = mkdtempSync(join(tmpdir(), "dp-paths-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = template(pathPart());
  data.SceneTemplate.value.components.push({ __type: "PostProcessAutoAdjust,Assembly-CSharp", ResPath: "GameModule/Common/PostProcess/OnlyVolume" });
  data.SceneTemplate.value.active = false;
  const dir = join(root, "Game/SceneTemplate"), file = join(dir, "Lobby.txt");
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2));
  writeFileSync(join(dir, "Hall.txt"), JSON.stringify({ ...data, Data: { value: { TemplateName: "Hall" } },
    padding: " ".repeat(140000) }, null, 2));
  const choice = { file, root, template: true, branch: 0 };
  assert.equal(roomLayers(root, choice).layers[0].sceneSprite.resourcePath, atlas);
  const { art, props } = roomStructure({ source: data }, 0, [], true);
  assert.equal(art[0].resourcePath, atlas);
  assert.equal(props[0].resourcePath, atlas);
  const [copy] = readRoomProps(choice, ["3"]);
  assert.deepEqual(JSON.parse(copy.text).sprite.components, spriteComponents(data.SceneTemplate.value.children[0], true));
  assert.deepEqual(JSON.parse(copy.text).sprite.components.at(-1), pathPart());
  assert.deepEqual(copy.resourceRefs, []);
  const found = scanRoomSources(root, ["books_9"]);
  assert.equal(found.rows[0].resourcePath, atlas);
  assert.equal(found.groups[0].layers[0].scene.resourcePath, atlas);
  const index = await searchRooms(root, ["books_9"]);
  assert.equal(index.rooms.length, 2);
  for (const row of index.rooms) assert.ok(row.matchedObjects.includes(atlas));
  assert.equal((await searchRooms(root, ["OnlyVolume"])).rooms.length, 0);
});

test("a source sprite under a RectTransform keeps its parent transform when copied", t => {
  const root = mkdtempSync(join(tmpdir(), "dp-props-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = template(pathPart());
  const tr = { ...transform("12"), __type: "UnityEngine.RectTransform,UnityEngine.CoreModule" };
  const scene = data.SceneTemplate.value;
  scene.children = [{ name: "whitesilkMask", components: [tr], children: scene.children }];
  const file = join(root, "ZSKJ_QJZM.txt");
  writeFileSync(file, JSON.stringify(data));
  const [copy] = readRoomProps({ file, root, template: true, branch: 0 }, ["3"]);
  assert.deepEqual(JSON.parse(copy.text).ancestors, [{ localScale: tr.localScale, localRotation: tr.localRotation }]);
});
