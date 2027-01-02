import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { ModIndex, configRoot } from "../.pi/lib/mod-index.ts";
import { sceneObjects, moveSceneObject } from "../tools/scene-objects.mjs";
import { positionInRoot } from "../tools/room-layout.ts";
import { roomStructure } from "../tools/room-structure.ts";
import { areaBackground, areaPoint, transferNodes, transferStacks } from "../tools/transfer-map-layout.mjs";
import { registerHooks } from "node:module";
const hooks = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith(".") && !/\.\w+$/.test(name) ? name + ".ts" : name, context);
}});
const { previewMessage } = await import("../.pi/lib/project-room-preview.ts");
hooks.deregister();

const raw = JSON.stringify({
  Room: { value: { __type: "MapRoomConfig,Assembly-CSharp", RoomKey: "校园",
    MapBgTrigger: { DefaultMapBg: { ReferenceType: 1020, Key: "campus" }, TriggerDatas: [] } } },
  Design: { value: { components: [transform(0,0,1)], children: [{ components: [transform(1,1,2)], children: [{
    components: [transform(2,-.5,1), {
      __type: "MOD_Data_MapNode,Assembly-CSharp", _ES3Ref:"321", Key:"gate", NodeName:{InputText:"校门"},
      UseCustomPoint:false, TarUIPos:{x:3,y:-8,z:4}, Consume:2, IsRepeatConsume:false, IsStartNode:true,
      DisplayChecks:[], OptionsDatas:[{ EType:3, Options:[{__type:"GamePlayEvent.Transfer.EnterRoomOption",RoomKey:"学校大门"}]}],
    }],
  }] }] } },
});
function transform(id,x,scale) {
  return {__type:"Transform",_ES3Ref:String(id),localPosition:{x,y:0,z:0},
    localScale:{x:scale,y:1,z:1},localRotation:{x:0,y:0,z:0,w:1}};
}
const editor = projectDefinition("room");
const helpers = () => runInNewContext(["room-story","transfer-map","area-map"].map(name =>
  readFileSync(new URL("../editors/shared/"+name+".js",import.meta.url),"utf8")).join("\n") +
  "\n({transferEntries, moveAreaPoint, areaCoords, areaTrip, setAreaMode})",
  { moveSceneObject, areaPoint, positionInRoot, transferNodes });
function place(model) {
  const { places, events } = helpers().transferEntries(sceneObjects(model.scene,0), model.data.Data.value,true);
  assert.equal(events.length,0);
  assert.equal(places.length,1);
  return places[0];
}
test("area drag uses the parent transform or the manual marker, never both", () => {
  const m = editor.open(raw), p = place(m);
  const {moveAreaPoint, areaCoords, setAreaMode} = helpers();
  assert.deepEqual({...areaCoords(p)}, {x:320,y:180});
  moveAreaPoint(p, .075, -.37);
  assert.deepEqual({...areaCoords(p)}, {x:327.5,y:217});
  assert.equal(p.object.transform.localPosition.x, -.4625);
  assert.equal(p.c.TarUIPos.x,3);
  const pos = {...p.object.transform.localPosition};
  setAreaMode(p,true);
  assert.deepEqual({...areaCoords(p)}, {x:327.5,y:217});
  moveAreaPoint(p,-.014,.53);
  const q = place(editor.open(m.encode()));
  assert.deepEqual({...areaCoords(q)}, {x:318.6,y:127});
  assert.deepEqual(q.c.TarUIPos,{x:-1.4,y:53,z:4});
  assert.deepEqual(q.object.transform.localPosition,pos);
  assert.equal(transferStacks([p,q],true).length,1);
  setAreaMode(q,false);
  assert.deepEqual({...areaCoords(q)}, {x:327.5,y:217});
  assert.equal(q.c.TarUIPos.x,-1.4);
});
test("game preview charges repeats only when configured and does not touch ES3", () => {
  const m = editor.open(raw), p = place(m), before = m.encode();
  const trip = helpers().areaTrip(3);
  assert.equal(trip.cost(p),2);
  assert.equal(trip.enter(p),2);
  assert.equal(trip.enter(p),0);
  assert.equal(trip.remaining,1);
  assert.equal(before,m.encode());
  p.c.IsRepeatConsume = true;
  assert.equal(trip.enter(p),undefined);
  assert.equal(trip.remaining,1);
});
test("area preview gets starting power from the module, including zero", () => {
  const index = new ModIndex();
  for (const MovePower of [0,8]) {
    const ModuleKey = "校园" + MovePower;
    index.ingest(configRoot+"GameModules/Campus"+MovePower+"/ModuleForm.txt",
      JSON.stringify({Module:{value:{ModuleKey,Map:{MovePower}}}}));
    assert.equal(index.first("Module",ModuleKey).movePower,MovePower);
  }
});
test("area markers locate their owning map component, including under nested groups", () => {
  const room = JSON.parse(raw);
  const [marker] = roomStructure({room}, 0, []).mapNodes;
  assert.equal(marker.path.reduce((value, key) => value[key], room),
    room.Design.value.children[0].children[0].components[1]);
});
test("area receipt distinguishes a default preview from a legacy image", () => {
  const result = { path: "r.png", previewKind: "area-map", missing: [],
    mapPreview: { points:[{previewPosition:{leftPercent:50,topPercent:50}}] }, backgroundAlternatives:[{}] };
  assert.match(previewMessage(result), /Places: 1 at 1 positions.*\nDefault background only/);
  result.mapPreview.legacyBackground=true;
  result.backgroundAlternatives=[];
  assert.match(previewMessage(result), /Legacy MapBgRes shown for reference only/);
});

test("the material shelf follows the previewed background and replaces only that reference", () => {
  const scene = editor.open(raw).scene;
  const root = scene.Room.value.MapBgTrigger;
  root.TriggerDatas.push({RoomCoverRes:{ReferenceType:1020,Key:"night"},ConfigChecks:[{value:2}]});
  const picker = {setAttribute(){},replaceChildren(){},add(){}};
  const el = { querySelector:()=>({before(){}}) };
  const inspector = {querySelector:s=>s===".area-background"?{isConnected:true}:null,querySelectorAll:()=>[],usedAsset(){}};
  const source = readFileSync(new URL("../editors/shared/area-map.js", import.meta.url),"utf8");
  const controller = runInNewContext(source+"\nareaBackdrop", {
    model:{scene}, writable:true, showInvalidRow:()=>false, sync(){},
    document:{createElement:()=>picker}, Option:class {}, query:async()=>null, areaBackground,
  });
  let selected;
  const bg = controller(el,-1,()=>{},()=>{selected=inspector.useAsset?.label;});
  bg.refresh();
  bg.mount(inspector,()=>{});
  picker.value = "0";
  picker.onchange();
  assert.equal(selected,"条件背景 1");
  inspector.useAsset.replace("fog");
  assert.equal(root.DefaultMapBg.Key,"campus");
  assert.equal(root.TriggerDatas[0].RoomCoverRes.Key,"fog");
  assert.equal(root.TriggerDatas[0].ConfigChecks[0].value,2);
});
