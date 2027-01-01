import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { sceneObjects, moveSceneObject } from "../tools/scene-objects.mjs";
import { findSceneTransform, positionInRoot } from "../tools/room-layout.ts";
import { gameTypeName } from "../.pi/lib/editor-types.ts";
import { transferRegistration } from "../.pi/lib/transfer-map.ts";

const source = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const { transferBranches, transferEntries, transferStacks, transferCaption } = runInNewContext(
  ["room-story.js", "transfer-map.js"].map(source).join("\n") +
    "\n({transferBranches,transferEntries,transferStacks,transferCaption})",
  { findSceneTransform, positionInRoot, gameTypeName },
);
const editor = projectDefinition("room");
const transform = (id, x = 0, scale = 1) => ({
  __type: "Transform", _ES3Ref: id, localPosition: { x, y: 0, z: 0 },
  localScale: { x: scale, y: 1, z: 1 }, localRotation: { x: 0, y: 0, z: 0, w: 1 },
});
const place = (id, Key) => ({
  name: "Node_" + Key, components: [transform(id, 2), {
    __type: "MOD_Data_TransferMapNode,Assembly-CSharp", Key, NodeName: { InputText: Key },
    NodeReference: { ReferenceType: 0, Key: "" }, DisplayChecks: [],
    OptionsDatas: [{ EType: 3, Options: [] }],
  }],
});
const raw = JSON.stringify({
  Room: { value: { __type: "TransferMapConfig,Assembly-CSharp", RoomKey: "Chart",
    ArtBranchConfig: [{BranchId:7, BranchSceneKey:"Harbor"}] } },
  Design: { value: {
    components: [transform("1"), { __type: "MapRoomDesignRoot,Assembly-CSharp",
      BranchDatas: [{ Index: 2, Node: {_ES3Ref:"21"} }, { Index: 7, Node: {_ES3Ref:"73"} }] }],
    children: [
      { name:"Common", components:[transform("11")], children:[{
        name:"Node_行动力恢复触发", components:[transform("12"), { __type:"MOD_Data_MapNode,Assembly-CSharp", Key:"", OptionsDatas:[] }] }] },
      { name:"7-雨夜", components:[transform("73", 3, 2)], children:[place("74","南码头"),place("75","北码头")] },
      { name:"2-未开启", components:[transform("21")], children:[] },
    ],
  } },
});
function branch(model, id) {
  return transferEntries(sceneObjects(model.scene, id), model.data.Data.value);
}
test("map uses Design references, keeps empty branches and separates common events from places", () => {
  const model = editor.open(raw);
  assert.deepEqual(Array.from(transferBranches(model.scene), b => [b.BranchId,b.title]), [[2,"未开启"],[7,"雨夜"]]);
  const empty = branch(model,2);
  assert.equal(empty.places.length,0);
  assert.equal(empty.events.length,1);
  assert.equal(empty.events[0].name,"行动力恢复触发");
  const { places, events } = branch(model,7);
  assert.equal(places.length,2);
  assert.equal(events.length,1);
  assert.equal(places[0].row.NodeName.InputText,"南码头");
  assert.equal(places[0].object.position.x,7);
  assert.equal(transferStacks(places)[0].length,2);
  assert.equal(model.encode(), raw);
});
test("same-name pins offer distinct labels without changing the visible place names", () => {
  const {places} = branch(editor.open(raw), 7);
  for (const p of places) p.row.NodeName.InputText = "码头";
  assert.deepEqual(Array.from(places, p => transferCaption(p, places)), ["码头 · 南码头", "码头 · 北码头"]);
  assert.equal(places[1].row.NodeName.InputText, "码头");
});
test("dragging one stacked place updates its local coordinates and registration, preserving events", () => {
  const model = editor.open(raw), {places} = branch(model,7);
  moveSceneObject(places[1].object,11,-2);
  const saved = editor.open(model.encode());
  const after = branch(saved,7);
  assert.equal(transferStacks(after.places).length,2);
  assert.equal(after.places[1].object.position.x,11);
  const plan = transferRegistration("GameModules/Port/Room/Chart.txt",editor.open(raw).scene,saved.scene);
  assert.deepEqual(plan.after.NodeList.map(n=>n.Pos.x),[2,4]);
  assert.equal(after.places[1].row.Position.y,-2);
  assert.deepEqual(after.places[1].row.OptionsDatas,places[1].row.OptionsDatas);
});
