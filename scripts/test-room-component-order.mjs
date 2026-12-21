import assert from "node:assert/strict";
import test from "node:test";
import { es3Document } from "../.pi/lib/es3-document.ts";
import { roomReferenceErrors } from "../.pi/lib/room-design.ts";

test("room writer repairs detached node headers without changing ES3 data", () => {
  const source = '{"Design":{"value":{"children":[{"name":"WatchDesk","_ES3Ref":"2","components":[{"__type":"MOD_Data_Node,Assembly-CSharp","Key":"WatchDesk","EventData":{"Tags":[],"x":NaN},"_ES3Ref":9223372036854775806,"goID":"2"}]}]}}}';
  const doc = es3Document(source, true);
  const errors = roomReferenceErrors(doc.data);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /WatchDesk.*components\[0\]: expected __type followed immediately by _ES3Ref before component data/);
  const output = doc.encode(doc.data);
  assert.match(output, /"_ES3Ref": 9223372036854775806/);
  assert.ok(output.includes('"x":NaN'));
  const fixed = es3Document(output, true);
  assert.deepEqual(fixed.data, doc.data);
  assert.deepEqual(roomReferenceErrors(fixed.data), []);
  assert.equal(fixed.encode(fixed.data), output);
});

test("new components put goID third and leave unrelated records and reference-only objects alone", () => {
  const doc = es3Document("{}");
  const node = { Key: "WatchMap", goID: "1", _ES3Ref: "2", __type: "MOD_Data_MapNode", parent: { _ES3Ref: "3" } };
  const room = { Design: { value: { components: [node, { __type: "Transform", localPosition: {} }] } } };
  const out = es3Document(doc.encode(room)).data;
  assert.deepEqual(Object.keys(out.Design.value.components[0]).slice(0, 3), ["__type", "_ES3Ref", "goID"]);
  assert.deepEqual(out, room);
  assert.deepEqual(roomReferenceErrors(out), []);
  assert.deepEqual(Object.keys(es3Document(doc.encode(node)).data), Object.keys(node));
});

test("art headers are checked independently of design and pure references", () => {
  const doc = es3Document('{"Design":{"value":{"components":[{"_ES3Ref":"9"}]}},"Art":{"value":{"components":[{"__type":"Transform","goID":"7","_ES3Ref":"8"}]}}}', true);
  assert.equal(roomReferenceErrors(doc.data).length, 1);
  assert.match(roomReferenceErrors(doc.data)[0], /^Art\.value.*expected __type/);
  const fixed = es3Document(doc.encode(doc.data)).data;
  assert.deepEqual(roomReferenceErrors(fixed), []);
  assert.deepEqual(fixed, doc.data);
});
