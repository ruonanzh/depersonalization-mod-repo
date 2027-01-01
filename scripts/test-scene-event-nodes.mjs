import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { designBranches } from "../tools/room-layout.ts";
import { sceneObjects, sceneOverlays } from "../tools/scene-objects.mjs";
import { hiddenStoryFields } from "../.pi/lib/story-event-text.ts";

const ui = { sheetPanel: {}, designBranches, hiddenStoryFields };
runInNewContext(readFileSync("editors/shared/scene.js", "utf8"), ui);
const node = (name, components = [], children = []) => ({
  name, children,
  components: [{ __type: "Transform", _ES3Ref: name, localPosition: { x: 0, y: 0, z: 0 } }, ...components],
});
const event = Key => ({
  __type: "MOD_Data_Node, Assembly-CSharp", Key,
  EventData: { Tags: { Tags: [] }, Triggers: [] },
});

test("Inspect enables interaction and only live skill outcomes contribute object references", () => {
  const source = event("橱窗");
  const point = key => ({ __type: "GamePlayEvent.ActiveNodeOption,Assembly-CSharp", Target: { TargetNodeKey: key } });
  source.EventData.Tags.BaseContent = { ConfigOpts: point("海报") };
  source.EventData.RelationEvent = { SkillOverrideNodes: [{
    ConfigResultFuncs: { SuccessOpts: [point("当前目标")] }, ResultFuncs: { 2: [point("旧目标")] },
  }] };
  const owner = node("店门口", [source]);
  assert.equal(ui.sceneNodeType(owner, source, []), "互动");
  const refs = ui.sceneEventUses(owner);
  assert.equal(refs.get("海报")[0].path, "Design.value.components[1].EventData.Tags.BaseContent.ConfigOpts");
  assert.ok(refs.has("当前目标"));
  assert.equal(refs.has("旧目标"), false);
  source.EventData.Tags.BaseContent.ConfigOpts = null;
  assert.equal(ui.sceneNodeType(owner, source, []), "节点");
});

test("classify an actual movement destination by its use, even from another branch", () => {
  const dest = event("庭院"),
    other = event("庭院站位"),
    owner = event("书架");
  const move = { __type: "GamePlayEvent.NPC.RoleMoveRoleNearby, Assembly-CSharp",
    Target_SelfRole: { TargetNpcKey: "馆长" }, Target_TarRole: { TargetNodeKey: dest.Key } };
  owner.EventData.Tags.Tags.push({ Config: { Localization_ButtonName: { InputText: "检查" },
    Opts: [{ CheckOptions: [{ Options: [{ ConfigBaseOpts: [move] }] }] }] } });
  const root = node("root", [{ __type: "MapRoomDesignRoot", BranchDatas: [{ Index: 9, Node: { _ES3Ref: "later" } }] }], [
    node("common", [dest], [node("交互提示")]), node("later", [owner]),
  ]);
  const refs = ui.sceneEventUses(root);
  const [use] = refs.get(dest.Key);
  assert.equal(use.branch, 9);
  assert.equal(use.trail, "Design/1");
  assert.equal(use.actor, "馆长");
  assert.equal(use.path, "Design.value.children[1].components[1].EventData.Tags.Tags[0].Config.Opts[0].CheckOptions[0].Options[0].ConfigBaseOpts[0]");
  assert.equal(ui.sceneNodeType(root.children[0], dest, refs.get(dest.Key)), "定位点");
  assert.equal(ui.sceneNodeType(node("庭院站位"), other, []), "节点");
  move.Target_TarRole.IsUseTriggerElement = true;
  assert.equal(ui.sceneEventUses(root).size, 0);
});

test("linked groups without a sprite can be selected once from the tree without a canvas marker", () => {
  const ref = id => ({_ES3Ref:id});
  const owner = {...node("互动", [{...event("开灯"), Trans_Nodes:[ref("1"),ref("2"),ref("3"),ref("2"),null]}]), _ES3Ref:"1"};
  const group = {...node("灯组"), _ES3Ref:"2"};
  const icon = {...node("图片"), _ES3Ref:"3"};
  for (const child of [owner,group,icon]) Object.assign(child.components[0],{
    localRotation:{x:0,y:0,z:0,w:1},localScale:{x:1,y:1,z:1}
  });
  const objects = sceneObjects({Design:{value:node("root",[],[owner,group,icon])}},0);
  const layers = [{id:0, object:objects[3], group:"房间物件"}];
  ui.addLinkedGroups(objects,layers);
  assert.equal(layers.length,2);
  assert.equal(layers[1].object,objects[2]);
  assert.equal(layers[1].treeOnly,true);
  assert.equal(layers[1].name,"灯组");
});

test("only interactive nodes have player spots, leave events keep their own box", () => {
  const c = event("箱子");
  c.InteractivePosDatas = [{ Pos: { x: 1, y: 0, z: 0 } }];
  const obj = node("箱子", [c, { __type: "UnityEngine.BoxCollider", center: { x: 0, y: 0 }, size: { x: 1, y: 2 } }]);
  const layers = sceneOverlays(sceneObjects({ Design: { value: obj } }, 0));
  const visible = () => layers.filter(ui.sceneGuideUsed).filter(l => l.station || l.group === "互动范围");
  assert.equal(visible().length, 0);
  c.EventData.Tags.Tags.push({ Config: { IsCloseEnter: true } });
  assert.equal(ui.sceneNodeType(obj, c, []), "剧情");
  assert.equal(visible().length, 0);
  c.EventData.Triggers.push({ Type: 11 });
  assert.deepEqual(visible().map(l => l.group), ["互动范围"]);
  c.EventData.Triggers[0].Type = 8;
  assert.equal(visible().length, 0);
  c.EventData.Tags.Tags[0].Config.IsCloseEnter = false;
  assert.equal(ui.sceneNodeType(obj, c, []), "互动");
  assert.equal(visible().length, 2);
  assert.equal(c.InteractivePosDatas.length, 1);
});

test("child components distinguish lights and props from empty scene nodes", () => {
  const c = event("道具");
  const group = node("A", [c], [node("B", [{__type:"UnityEngine.Rendering.Universal.Light2D"}])]);
  assert.equal(ui.sceneNodeType(group, c, []), "灯组");
  group.children[0].components[1].__type = "UnityEngine.SpriteRenderer";
  assert.equal(ui.sceneNodeType(group, c, []), "物件");
  group.children.push(node("anything"));
  assert.equal(ui.sceneNodeType(group, c, []), "分组");
  c.IsBornNode = true;
  assert.equal(ui.sceneNodeType(group, c, []), "出生点");
});

test("collision-only tags use the blue box without creating a clickable option", () => {
  const c = event("进门触发");
  const tags = c.EventData.Tags.Tags;
  const nodeData = node("脚印", [c]);
  const owner = { parts: [c] };
  const box = { group: "互动范围", owner }, spot = { station: {}, owner };
  tags.push({ Config: { __type: "GamePlayTag.OnlyTriggerConfig,Assembly-CSharp", IsCloseEnter: false, Trigger_Opt: [] } });
  assert.equal(ui.sceneNodeType(nodeData, c, []), "事件");
  assert.equal(ui.sceneGuideUsed(box), true);
  assert.equal(ui.sceneGuideUsed(spot), false);
  tags.push({ Config: { __type: "GamePlayTag.MultipleAreaTagConfig,Assembly-CSharp", IsCloseEnter: false, Opts: [{}] } });
  assert.equal(ui.sceneNodeActions(c).options.length, 1);
  assert.equal(ui.sceneNodeType(nodeData, c, []), "互动");
  assert.equal(ui.sceneGuideUsed(spot), true);
  tags.length = 0;
  c.__type = "MOD_Data_MultipleAreaNode,Assembly-CSharp";
  c.Opts = [{}];
  assert.equal(ui.sceneNodeType(nodeData, c, []), "事件");
  assert.equal(ui.sceneGuideUsed(box), true);
  assert.equal(ui.sceneGuideUsed(spot), false);
});
