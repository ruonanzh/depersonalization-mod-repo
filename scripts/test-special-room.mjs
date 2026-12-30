import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { gameTypeName } from "../.pi/lib/editor-types.ts";
import { taskUses } from "../.pi/lib/task-uses.ts";

const load = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
const catalog = JSON.parse(load("event-catalog.json"));
function fixture(withSearch = true) {
  const c = (key, data) => ({ __type:"MOD_Data_Node,Assembly-CSharp", Key:key, EventData:data });
  const source = JSON.stringify({
    Room:{value:{ __type:"MeshRoomConfig,Assembly-CSharp", ModuleKey:"Park", RoomKey:"Square" }},
    Design:{ value:{components: [
      c("enter",{Triggers:[{Type:13,ConfigFuncs:[]}]}),
      c("square",{Scenario:{IsRoomScenario:true,Data:{ScenarioDescriptions:[]}}}),
      ...(withSearch ? [c("look",{Search:{SearchTags:[{_baseKey:"old",Opts:[],TagChecks:[]}]}})] : []),
    ]} },
  });
  const { rooms, create, graph } = runInNewContext(["event-model.js","room-story.js","special-room.js"].map(load).join("\n") +
    "\n({ rooms: specialRoomData, create: addRoomSearch, graph: eventModel })", {gameTypeName,crypto,eventCatalog:catalog});
  const editor = projectDefinition("room").open(source);
  return {editor, source, create, graph, data:()=>rooms(editor.scene)};
}
test("search belongs to the original node and uses the real condition and step paths", () => {
  const { editor,source,create,graph,data } = fixture();
  assert.equal(data().search.length,1);
  assert.equal(editor.encode(),source);
  const n = create(data().owner, "查看告示");
  const search=data().search[1];
  assert.equal(search.item,n);
  assert.equal(search.path,"Design.value.components[2].EventData.Search.SearchTags[1]");
  n.Opts.push({__type:"GamePlayEvent.ShowNarratorOption,Assembly-CSharp",Localization_Des:{InputText:"停业"}});
  const row = { r:n,root:search.path,title:"查看告示",steps:"Opts",check:"TagChecks" };
  const event = graph([row],{Item:{}},[]);
  assert.equal(event.nodes[1].path,search.path+".Opts[0]");
  const saved = JSON.parse(editor.encode()).Design.value.components;
  assert.deepEqual(saved.slice(0,2),JSON.parse(source).Design.value.components.slice(0,2));
  const list = saved[2].EventData.Search.SearchTags;
  assert.equal(list[0]._baseKey,"old");
  assert.equal(list[1].Localization_ButtonName.InputText,"查看告示");
  assert.ok(list[1]._baseKey);
});
test("a location without search uses the room scenario, never a branch event", () => {
  const { data,create,editor,source } = fixture(false);
  assert.equal(data().search.length,0);
  assert.equal(editor.encode(),source);
  const a=create(data().owner,"调查");
  const b=create(data().owner,"调查");
  assert.notEqual(a._baseKey,b._baseKey);
  assert.equal(data().search.length,2);
  assert.equal(data().search[0].c.Key,"square");
});

test("a bound button links to the event in the editable tree just once", () => {
  const node = {_ES3Ref:"56", EventData:{Triggers:[{ConfigChecks:[{TaskChainKey:"Guide"}]}]}};
  const binding = {__type:"SceneObjectBindComponent,Assembly-CSharp", NodeList:[structuredClone(node)]};
  const uses = taskUses({Design:{value:{components:[binding],children:[{components:[node]}]}}});
  assert.deepEqual(uses.map(u=>u.path),["Design.value.children[0].components[0].EventData.Triggers[0].ConfigChecks[0]"]);
});

test("empty scenario placeholders do not become duplicate text entries", () => {
  const { data } = fixture(false);
  const room=data().scenario.c.EventData.Scenario;
  assert.equal(data().texts.length,0);
  room.Data.ScenarioTitle = {InputText:"售票处"};
  assert.equal(data().texts.length,1);
});

test("task links open the exact search, free-action rule or description on a shared node", () => {
  const {data, create} = fixture();
  const n = data().owner;
  n.c.EventData.Triggers = [{Type:13, ConfigFuncs:[]}];
  n.c.EventData.Scenario = {Data:{ScenarioDescriptions:[{Checks:[]}]}};
  create(n,"翻看告示");
  const room = data();
  const find = runInNewContext(load("special-room.js") + "\nspecialRoomTarget");
  const search = find(room,room.search[1].path + ".ActionCostLimit.NoCostChecks[0]");
  assert.equal(search.node,room.search[1]);
  assert.equal(search.tab,"props");
  const story = find(room,n.path + ".EventData.Search.SearchTags[0].Opts[0]");
  assert.equal(story.node,room.search[0]);
  assert.equal(story.tab,"events");
  assert.equal(find(room,n.path + ".EventData.Scenario.Data.ScenarioDescriptions[0].Checks[0]").mode,"texts");
  assert.equal(find(room,n.path + ".EventData.Triggers[0].ConfigFuncs[0]").mode,"events");
});
