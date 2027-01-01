import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { roomReferenceErrors } from "../.pi/lib/room-design.ts";
import { planTransferMap, transferRegistration } from "../.pi/lib/transfer-map.ts";
import { sceneObjects } from "../tools/scene-objects.mjs";

const jiti = createRequire(resolve(process.env.PI_DESKTOP_DIR ?? "../pi-desktop", "package.json"))
  ("jiti").createJiti(import.meta.url, { fsCache: false });
const { draftScene } = await jiti.import("../.pi/lib/edit-room.ts");
const editor = projectDefinition("room");
const vector = (x = 0, y = 0, z = 0) => ({ x, y, z });
const unit = (id, name, ...parts) => ({
  _ES3Ref: String(id), name, transformID: String(id + 1), children: [],
  components: [{ __type: "Transform", _ES3Ref: String(id + 1), goID: String(id),
    localPosition: vector(), localScale: vector(1, 1, 1), localRotation: { ...vector(), w: 1 } }, ...parts],
});
function location(id, key) {
  return unit(id, key, {
    __type: "MOD_Data_TransferMapNode,Project.Scripts.Runtime", _ES3Ref: String(id + 2), goID: String(id),
    Key: key, NodeName: { InputText: key, TarKey: "" }, IsBornNode: true,
    NodeReference: { ReferenceType: 1012, Key: "house" },
    OptionsDatas: [{ EType: 3, Checks: [], Options: [{
      __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp", RoomKey: "Pier",
    }] }],
  });
}
function map() {
  const design = unit(1, "Design", {
    __type: "MapRoomDesignRoot,Project.Scripts.Runtime", _ES3Ref: "3", goID: "1",
    BranchDatas: [{ Index: 0, Node: { _ES3Ref: "11" } }, { Index: 4, Node: { _ES3Ref: "21" } }],
  });
  const first = unit(10, "Day"), empty = unit(20, "Night");
  empty.components[0].localPosition = vector(2, 3);
  empty.components[0].localScale = vector(2, 1, 1);
  first.children.push(location(30, "家"), location(40, "码头"));
  design.children.push(first, empty);
  return { Design: { value: design }, Room: { value: {
    __type: "TransferMapConfig,Project.Scripts.Runtime", RoomKey: "Town", NodeKeys: ["家", "码头"],
  } } };
}
const draft = (data, operation, branch = 0) =>
  draftScene({ params: { source: JSON.stringify(data), operation, branch } });
async function registered(before, after) {
  const info = transferRegistration("GameModules/A/Room/Town.txt", before, after);
  const original = structuredClone(info.before);
  original.NodeList[1].Pos.y = 9;
  const writes = [{ file: join(".", info.file), bytes: Buffer.from(JSON.stringify({
    Module: { value: { TransferMap: { List: [original] } } },
  })) }];
  await planTransferMap(writes, ".", info);
  return JSON.parse(writes[0].bytes).Module.value.TransferMap.List[0].NodeList;
}
test("deleting an earlier location does not relocalize other places or unkeyed map events", () => {
  const data = map();
  data.Design.value.children[0].children.push(unit(50, "Recover", {
    __type: "MOD_Data_MapNode,Assembly-CSharp", _ES3Ref: "52", goID: "50",
    Key: "", NodeName: { InputText: "", TarKey: "" },
  }));
  const before = editor.open(JSON.stringify(data));
  data.Design.value.children[0].children.shift();
  assert.deepEqual(editor.textChanges(before.data, editor.open(JSON.stringify(data)).data), []);
});
test("the scene draft adds a transfer place to the room's node list", async () => {
  const { source } = await draft(map(), { op: "add", parentRef: "10", node: location(50, "银行") });
  assert.deepEqual(editor.open(source).scene.Room.value.NodeKeys, ["家", "码头", "银行"]);
});
test("deleting a transfer place removes its own events and both registrations only", async () => {
  const data = map();
  const { source } = await draft(data, { op: "remove", nodeRef: "30" });
  const after = editor.open(source).scene;
  assert.deepEqual(after.Room.value.NodeKeys, ["码头"]);
  assert.deepEqual(after.Design.value.children[0].children, data.Design.value.children[0].children.slice(1));
  assert.deepEqual((await registered(data, after)).map(n => [n.NodeKey, n.Pos.y]), [["码头", 9]]);
});
test("add to an empty branch converts the position, keeps other branches and registers the destination", async () => {
  const { transferPlaceOperation } = await import("../tools/transfer-places.mjs");
  const data = map(), branch = 4;
  const op = transferPlaceOperation(data, branch, { op: "add", name: "家", roomKey: "Pier", position: vector(4, 2) });
  const { source, nodeRef } = await draft(data, op, branch);
  const model = editor.open(source);
  const entry = sceneObjects(model.scene, branch).find(o => o.node._ES3Ref === nodeRef);
  assert.deepEqual(entry.position, vector(4, 2));
  assert.deepEqual(entry.transform.localPosition, vector(1, -1));
  assert.deepEqual(model.scene.Design.value.children[0], data.Design.value.children[0]);
  assert.deepEqual(roomReferenceErrors(model.scene), []);
  const place = model.data.Data.value.Nodes.at(-1);
  assert.equal(place.NodeName.InputText, "家");
  assert.notEqual(place.Key, "家");
  assert.equal(place.EnterRoomOpt.RoomKey, "Pier");
  const nodes = await registered(data, model.scene);
  assert.equal(nodes.at(-1).NodeKey, place.Key);
  assert.equal(nodes.at(-1).EnterRoomOpt.RoomKey, "Pier");
  assert.equal(nodes[1].Pos.y, 9);
});
test("a new place can receive its direct destination later without duplicating event targets", async () => {
  const { transferPlaceOperation } = await import("../tools/transfer-places.mjs");
  const data = map();
  const op = transferPlaceOperation(data, 4, { op: "add", name: "商店" });
  const { source } = await draft(data, op, 4);
  const model = editor.open(source);
  const place = model.data.Data.value.Nodes.at(-1);
  assert.equal(place.EnterRoomOpt?.RoomKey, "");
  place.EnterRoomOpt.RoomKey = "Store";
  const after = editor.open(model.encode()).scene;
  assert.equal((await registered(data, after)).at(-1).EnterRoomOpt.RoomKey, "Store");
  const eventOnly = JSON.parse(source);
  eventOnly.Design.value.children[1].children[0].components[1].OptionsDatas =
    data.Design.value.children[0].children[0].components[1].OptionsDatas;
  const eventView = editor.open(JSON.stringify(eventOnly)).data.Data.value.Nodes.at(-1);
  assert.ok(!Object.keys(eventView).includes("EnterRoomOpt"));
});
test("copy preserves event routes and icon, but has its own name, key and references", async () => {
  const { transferPlaceOperation } = await import("../tools/transfer-places.mjs");
  const data = map();
  const object = sceneObjects(data, 0).find(o => o.node._ES3Ref === "30");
  const place = object.parts[1];
  place.NodeName.TarKey = "shared";
  const op = transferPlaceOperation(data, 0, { op: "copy", object });
  const { source } = await draft(data, op);
  const model = editor.open(source);
  assert.deepEqual(roomReferenceErrors(model.scene), []);
  const copy = model.scene.Design.value.children[0].children.at(-1).components[1];
  assert.deepEqual(copy.OptionsDatas, place.OptionsDatas);
  assert.deepEqual(copy.NodeReference, place.NodeReference);
  assert.notEqual(copy.Key, place.Key);
  assert.notEqual(copy.NodeName.InputText, place.NodeName.InputText);
  assert.ok(!copy.NodeName.TarKey && !copy.IsBornNode);
  assert.equal(place.NodeName.TarKey, "shared");
  assert.equal(editor.textChanges(editor.open(JSON.stringify(data)).data, model.data).length, 1);
  const remove = transferPlaceOperation(data, 0, { op: "remove", object });
  data.Design.value.children[0].children[1].components[1].Trans_Nodes = [{ _ES3Ref: "31" }];
  assert.equal((await draft(data, remove)).blocked, true);
});
