
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { sceneObjects } from "../tools/scene-objects.mjs";
import { positionInRoot } from "../tools/room-layout.ts";
import { editorScene } from "../tools/editor-scene.ts";
import { gameTypeName } from "../.pi/lib/editor-types.ts";

const read = file => readFileSync(new URL("../editors/shared/" + file, import.meta.url), "utf8");
function controls() {
  return runInNewContext(["room-story.js", "event-model.js", "visual-room.js", "special-room.js"].map(read).join("\n") +
    "\n({roomStoryNodes,visualRoomButtons,visualRoomPreview,visualSceneDraft,specialRoomData})", {
    sceneObjects, positionInRoot, structuredClone, gameTypeName, eventCatalog: JSON.parse(read("event-catalog.json")),
    eventReferences: () => ({ Item: {} }),
  });
}
const transform = (x, y) => ({__type:"Transform", localPosition:{x,y,z:0},
  localScale:{x:1,y:1,z:1}, localRotation:{x:0,y:0,z:0,w:1}});
const trigger = (state, lines) => ({Type:3, ConfigChecks:[
  {__type:"RecordCheck,Assembly-CSharp",WorldKey:"装上电池",State:state,Type:1}],
  ConfigFuncs:[{__type:"GamePlayEvent.TextParserOption,Assembly-CSharp", OptLines:lines}]});
function makeRoom() {
  const button = {__type:"MOD_Data_Node,Assembly-CSharp", _ES3Ref:"9007199254740997",Key:"收音机",
    EventData:{Triggers:[{Type:13,ConfigFuncs:[]},
      trigger(1,[{__type:"GamePlayEvent.ShowNarratorOption,Assembly-CSharp",Localization_Des:{InputText:"需要电池。"}}]),
      trigger(0,[{__type:"GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp",
        NOptions:[{Localization_Description:{InputText:"调频"},ConfigFuncs:[]}],
        Options:[{Localization_Description:{InputText:"旧选项"}}]}])]}};
  const binding = {__type:"SceneObjectBindComponent,Assembly-CSharp",
    NodeList:[{_ES3Ref:"404"},{_ES3Ref:button._ES3Ref,Key:"旧名字"}],
    SceneList:[null,{_ES3Ref:"3"}]};
  return { Room:{value:{__type:"VisualRoomConfig,Assembly-CSharp",RoomKey:"展厅"}},
    Design:{value:{name:"DesignRoot",components:[transform(0,0),binding],children:[
      {name:"物品",components:[transform(1,2)],children:[{_ES3Ref:"3",name:"旋钮边框",active:false,
        components:[transform(2,-3),{__type:"UnityEngine.SpriteRenderer,UnityEngine.CoreModule",size:{x:2,y:1}}]}]},
      {name:"Node_机器",components:[transform(0,0),button]}
    ]}}};
}

test("Visual rooms can request a scene offline without activating saved objects",async()=>{
  const source=JSON.stringify(makeRoom());
  const scene=await editorScene({root:process.cwd(),file:process.cwd()+"/GameModules/Test/Room/Hall.txt",branch:0,source});
  assert.equal(scene?.offline,true);
  assert.ok(scene.layers.some(l=>l.trail==="Design/1"));
});
test("Visual buttons follow ES3 object references and parent transforms, even with a missing binding",()=>{
  const scene=makeRoom(), before=JSON.stringify(scene);
  const {roomStoryNodes,visualRoomButtons,visualRoomPreview}=controls();
  const nodes=roomStoryNodes(scene.Design.value), buttons=visualRoomButtons(scene,nodes);
  assert.equal(buttons.length,1);
  const b=buttons[0];
  assert.equal(b.c,scene.Design.value.children[1].components[1]);
  assert.equal(b.label,"收音机");
  assert.equal(b.binding,"旋钮边框");
  assert.equal(b.rowIndex,1);
  assert.deepEqual([b.box.x,b.box.y,b.box.width,b.box.height],[3,-1,2,1]);
  assert.equal(visualRoomPreview(b,1).line,"需要电池。");
  const preview=visualRoomPreview(b,2);
  assert.deepEqual(preview.choices.map(c=>c.label).join(","),"调频");
  assert.equal(preview.choices[0].raw,b.c.EventData.Triggers[2].ConfigFuncs[0].OptLines[0].NOptions[0]);
  assert.deepEqual(preview.variants.map(c=>c.i).join(","),"1,2");
  assert.equal(JSON.stringify(scene),before);
});

test("two hit areas keep one event editor and resolve the frame in Design only",()=>{
  const {roomStoryNodes,visualRoomButtons,specialRoomData}=controls();
  const scene=makeRoom(),root=scene.Design.value,binding=root.components[1];
  binding.NodeList[0]={_ES3Ref:binding.NodeList[1]._ES3Ref};
  binding.SceneList[0]={_ES3Ref:"3"};
  scene.Art={value:{_ES3Ref:"3",name:"另一个根的边框",components:[transform(0,0)]}};
  const nodes=roomStoryNodes(root), buttons=visualRoomButtons(scene,nodes);
  assert.equal(buttons.length,2);
  assert.equal(buttons[0].binding,"旋钮边框");
  const data=specialRoomData(scene,nodes,buttons);
  assert.equal(data.hot.length,1);
  assert.equal(data.hot[0].c,root.children[1].components[1]);
  assert.equal(data.events.length,0);
});

test("Only the preview activates the picture switched by a button",()=>{
  const {visualSceneDraft,visualRoomButtons,roomStoryNodes}=controls();
  const scene=makeRoom(),root=scene.Design.value;
  const button=root.children[1].components[1];
  button.Trans_Nodes=[{_ES3Ref:"6"},{_ES3Ref:"7"}];
  for(const id of ["6","7"])
    root.children.push({_ES3Ref:id,active:id==="6",components:[
      transform(0,0),{__type:"UnityEngine.SpriteRenderer,UnityEngine.CoreModule"}]});
  const before=JSON.stringify(scene);
  const {base,alt,source}=visualSceneDraft(scene,visualRoomButtons(scene,roomStoryNodes(root)));
  assert.equal(base,"Design/2");
  assert.equal(alt,"Design/3");
  assert.equal(JSON.parse(source).Design.value.children[3].active,true);
  assert.equal(JSON.stringify(scene),before);
});

test("Preview separates answers with matching labels and does not reveal outcomes before the player chooses",()=>{
  const {visualRoomPreview}=controls();
  const choice = id => ({__type:"GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp",
    NOptions:[{Localization_Description:{InputText:"继续"},ConfigFuncs:[
      {__type:"GamePlayEvent.ShowNarratorOption,Assembly-CSharp",Localization_Des:{InputText:id}}]}]});
  const c={EventData:{Triggers:[trigger(0,[{__type:"GamePlayEvent.Check.CheckOption,Assembly-CSharp",
    ConfigChecks:[],ConfigSuccessOpts:[choice("A")],ConfigFailOpts:[choice("B")]}])]}};
  const {line,choices}=visualRoomPreview({c,path:"node"},0);
  assert.equal(line,undefined);
  assert.equal(choices.length,2);
  assert.notEqual(choices[0].raw,choices[1].raw);
  assert.notEqual(choices[0].par.par.label,choices[1].par.par.label);
});


test("Scene pictures are read once per key from both Mod files and preview cache",async()=>{
  const keys=[],cache=new Map();
  const fetch=runInNewContext(read("scene.js")+"\nfetchScenePictures",{
    sheetPanel:{},
    query:async(action,files)=>{keys.push([action,...files]);return {"cached.png":"a"};},
    request:async(action,{path})=>{keys.push([action,path]);return {data:"b"};},
    Image:class{async decode(){}},
  });
  const layers=["cached.png","local/image.png","cached.png"].map(image=>({image}));
  await fetch(layers,cache,()=>true);
  await fetch(layers,cache,()=>true);
  assert.deepEqual(keys,[["scene_images","cached.png"],["readFile","local/image.png"]]);
  assert.equal(cache.size,2);
});
