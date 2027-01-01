import assert from "node:assert/strict";
import test from "node:test";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { es3Document } from "../.pi/lib/es3-document.ts";

const id = "9007199254740997";
const event = text => ({ Triggers: [{ ConfigFuncs: [
  { __type: "GamePlayEvent.ShowNarratorOption,Project.Scripts.Runtime", Localization_Des: { InputText: text } },
] }] });
function sample() {
  const node = { __type:"MOD_Data_Node,Project.Scripts.Runtime", _ES3Ref:id, goID:"5",
    Key:"call", NodeName:{ InputText:"电话" }, EventData:event("投币"), Mid: "1234567890123456789" };
  const actor = { _ES3Ref:"5", name:"电话亭", active:true, components:[node] };
  const { __type, ...bound } = structuredClone(node);
  const copy = structuredClone(actor);
  copy.name = "保留旧名称";
  bound.Key = "old";
  return JSON.stringify({
    Room:{ value:{ __type:"VisualRoomConfig,Assembly-CSharp", RoomKey:"电话亭" } },
    Design:{ value:{ components:[
      { __type:"SceneObjectBindComponent,Assembly-CSharp", NodeList:[bound,{_ES3Ref:id}] },
      { __type:"MOD_Data_Node,Assembly-CSharp", Trans_Nodes:[copy] },
    ], children:[actor] } },
    Art:{ value:{ children:[structuredClone(actor)] } },
  }).replaceAll('"1234567890123456789"', "1234567890123456789");
}

test("one editable event, with no repeated text fields under embedded objects", () => {
  const source = sample();
  const m = projectDefinition("room").open(source);
  assert.equal(m.encode(), source);
  const fields = m.data.Data.value.Lines;
  assert.deepEqual(fields.map(l => l.slot.InputText), ["电话", "投币"]);
});

function verify(saved) {
  const { Design:{value: {components:[bind, related], children:[actor]}}, Art } = JSON.parse(saved);
  const main = actor.components[0];
  assert.deepEqual(main.EventData, event("拨号"));
  assert.deepEqual(bind.NodeList[0].EventData, main.EventData);
  assert.deepEqual(related.Trans_Nodes[0].components[0].EventData, main.EventData);
  assert.equal(related.Trans_Nodes[0].name, "保留旧名称");
  assert.equal(bind.NodeList[0].Key, "old");
  assert.ok(!("__type" in bind.NodeList[0]));
  assert.deepEqual(bind.NodeList[1], {_ES3Ref:id});
  assert.deepEqual(Art.value.children[0].components[0].EventData, event("投币"));
  assert.equal(saved.match(/:\s*1234567890123456789/g)?.length, 4);
}
test("Editor updates every embedded event, preserves distinct fields and can revert", () => {
  const source = sample();
  const m = projectDefinition("room").open(source);
  const text = m.scene.Design.value.children[0].components[0].EventData.Triggers[0].ConfigFuncs[0].Localization_Des;
  text.InputText = "拨号";
  verify(m.encode());
  text.InputText = "投币";
  assert.equal(m.encode(), source);
});

test("Agent document updates the same copies from the primary node", () => {
  const source = sample();
  const doc = es3Document(source, true), { data, revise } = doc;
  const { Design } = data, root = Design.value, actor = root.children[0];
  const node = revise(actor.components[0], { EventData:event("拨号") });
  const value = revise(root, {children:[revise(actor, {components:[node]})]});
  verify(doc.encode(revise(data, {Design:revise(Design, {value})})));
});

test("a recursive Trans_Nodes binding keeps its finite shape, no cross-root edits", () => {
  const room = JSON.parse(sample()), tree = room.Design.value, actor = tree.children[0];
  actor.components[0].Trans_Nodes = [{...structuredClone(actor), children:[{_ES3Ref:"5"}]}];
  const m = projectDefinition("room").open(JSON.stringify(room));
  m.scene.Design.value.children[0].active = false;
  const { Design, Art } = JSON.parse(m.encode()), a = Design.value.children[0];
  const embedded = a.components[0].Trans_Nodes[0];
  assert.equal(embedded.active, false);
  assert.deepEqual(embedded.children, [{_ES3Ref:"5"}]);
  assert.equal(embedded.components[0].Trans_Nodes, undefined);
  assert.equal(Art.value.children[0].active, true);
});

test("moving a child to the same index under another parent updates both embedded lists", () => {
  const parent = (id, child) => ({_ES3Ref:id, children:[{_ES3Ref:child, name:child}]});
  const children = [parent("1","3"), parent("2","4")];
  const embedded = structuredClone(children);
  embedded[0].children[0].name = "旧名称";
  const source = JSON.stringify({SceneTemplate:{value:{children, components:[
    {__type:"PostProcessAutoAdjust", Lists:embedded},
  ]}}});
  const m = projectDefinition("room").open(source);
  const [a,b] = m.scene.SceneTemplate.value.children;
  [a.children[0], b.children[0]] = [b.children[0], a.children[0]];
  const root = JSON.parse(m.encode()).SceneTemplate.value;
  assert.deepEqual(root.components[0].Lists, root.children);
});

test("editing one step leaves a truncated sibling in a deep copy untouched", () => {
  const room = JSON.parse(sample());
  const {children,components} = room.Design.value;
  children[0].components[0].EventData.Triggers[0].ConfigChecks = [{Target_Node:{TargetNodeKey:"A"}}];
  components[0].NodeList[0].EventData.Triggers[0].ConfigChecks = [{Target_Node:{}}];
  const m = projectDefinition("room").open(JSON.stringify(room));
  m.scene.Design.value.children[0].components[0].EventData.Triggers[0].ConfigFuncs = [];
  const r = JSON.parse(m.encode()).Design.value.components[0].NodeList[0].EventData.Triggers[0];
  assert.deepEqual(r.ConfigFuncs, []);
  assert.deepEqual(r.ConfigChecks, [{Target_Node:{}}]);
});
