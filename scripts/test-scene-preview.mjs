import test from "node:test";
import { activeLights, litCount, sceneLightField } from "../tools/scene-lighting.mjs";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  roomLayers,
  positionInRoot,
  positionInParent,
} from "../tools/room-layout.ts";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";

const tr = (x = 0) => ({
  __type: "Transform",
  localPosition: { x, y: 0, z: 0 },
  localScale: { x: 1, y: 1, z: 1 },
  localRotation: { x: 0, y: 0, z: 0, w: 1 },
});
const picture = (name, x) => ({
  name,
  _ES3Ref: "42",
  components: [
    tr(x),
    {
      __type: "UnityEngine.SpriteRenderer",
      size: { x: 2, y: 1 },
      sprite: { _ES3Ref: "3" },
    },
  ],
});
const root = (...children) => ({
  value: { name: "root", components: [tr()], children },
});
const room = {
  Room: {
    value: {
      __type: "ExploreRoomConfig,Assembly-CSharp",
      RoomKey: "r",
      ArtBranchConfig: [
        { BranchId: 1, BranchSceneKey: "shop" },
        { BranchId: 2, BranchSceneKey: "" },
      ],
    },
  },
  Art: root(picture("old", 1)),
  Design: root(picture("desk", 3)),
};
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "dp-scene-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const templates = join(dir, "Game/SceneTemplate");
  mkdirSync(templates, { recursive: true });
  const file = join(dir, "r.txt"),
    sceneFile = join(templates, "shop.txt");
  writeFileSync(file, JSON.stringify(room));
  writeFileSync(
    sceneFile,
    JSON.stringify({
      Data: { value: { TemplateName: "shop" } },
      SceneTemplate: root(picture("wall", 4)),
    }),
  );
  return { file, root: dir, sceneFile, branch: 1 };
}
test("NPC default shadow and entrance shadow use the same mirrored parent", async t => {
  const { defaultShadow } = await import("../tools/room-npc-model.ts");
  const c = fixture(t);
  const shadow = picture("Sprite_Shadow", 1);
  const idle = tr(2);
  idle.localScale.x = 0.5;
  shadow.components[0][defaultShadow] = idle;
  const parent = tr(3);
  parent.localScale.x = -2;
  const record = { Design: root({ name: "npc", components: [parent], children: [shadow] }) };
  const { layers } = roomLayers(c.root, { ...c, sceneFile: undefined }, undefined, [], { record, refs: new Set() });
  assert.deepEqual(layers[0].matrix, [-2, 0, 0, 1, 1, 0]);
  assert.deepEqual(layers[0].defaultShadow, [-1, 0, 0, 1, -1, 0]);
});

test("extra animation layers follow the selected branch and keep linked templates separate", async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const c = fixture(t);
  const make = name => {
    const node = picture("Custom_FrameAnim", 2);
    node.components.push({
      __type: "RTECustomAnimConfig,Assembly-CSharp", ConfigName: name,
      UseSpriteSortConfig: true, PlayAnimName: "亮起",
    });
    return node;
  };
  const fire = make("Fire_09");
  delete fire.components[1].sprite;
  const lane = root(fire);
  lane.value.components[0]._ES3Ref = "30";
  lane.value.components[0].localPosition.x = 3;
  const inactive = make("灯");
  inactive.active = false;
  writeFileSync(c.sceneFile, JSON.stringify({
    Data: { value: { TemplateName: "shop" } }, SceneTemplate: root(lane.value, inactive),
  }));
  const source = JSON.stringify({ ...room, Design: root(make("闪光")), Art: root(make("旧布景")) });
  const view = await editorScene({...c, source});
  const own = view.layers.find(l => l.animation?.ConfigName === "闪光");
  assert.equal(own?.trail, "Design/0");
  assert.equal(own.animation.PlayAnimName, "亮起");
  assert.equal(view.layers.filter(l => l.trail === own.trail).length, 1, "do not render the old sprite twice");
  const linked = view.layers.find(l => l.animation?.ConfigName === "Fire_09");
  assert.equal(linked?.x, 5);
  assert.equal(linked.trail, undefined);
  assert.equal(linked.group, "场景模板");
  assert.equal(view.layers.find(l => l.animation?.ConfigName === "灯")?.inactive, true);
  assert.equal(view.layers.length, 3);
  const other = await editorScene({...c, source: JSON.stringify({
    ...JSON.parse(source), Room: { value: { ...room.Room.value, ArtBranchConfig: [] } },
  })});
  assert.deepEqual(other.layers.map(l => l.animation.ConfigName).sort(), ["旧布景", "闪光"]);
  const battle = await editorScene({...c, source: JSON.stringify({
    Room: { value: { __type: "BattleRoomConfig,Assembly-CSharp", RoomKey: "battle" } },
    Art: root(fire),
  })});
  assert.equal(battle.layers[0].animation.ConfigName, "Fire_09");
});
test("project scene previews only probe selected PNGs and leave resource search intact", async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const { renderProjectRoom } = await import("../tools/project-room-preview.ts");
  const { previewCatalog } = await import("../tools/asset-previews.ts");
  const { root: dir } = fixture(t);
  const config = join(dir, "Config"), assets = join(dir, "StreamingAssets");
  const textures = join(dir, "Texture/SceneTexture"), file = join(config, "r.txt");
  mkdirSync(config);
  mkdirSync(textures, { recursive: true });
  const desk = picture("desk", 0);
  desk.components.push({ Config: { SpriteTexture: { Key: "desk", ReferenceType: 1021 } } });
  writeFileSync(file, JSON.stringify({ Room: room.Room, Design: root(desk) }));
  const entries = ["unused", "desk"].map(key => ({ Key: key, Path: "Resources/Texture/SceneTexture/" + key, Ext: ".png" }));
  writeFileSync(join(config, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value: { SceneTextureDatas: entries } } }));
  writeFileSync(join(textures, "desk.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS14AAAAASUVORK5CYII=", "base64"));
  writeFileSync(join(textures, "shelf.txt.rtview"), "");
  const probes = [], resolved = [];
  const spies = ["readdirSync", "existsSync", "realpathSync"].map(method => {
    const read = fs[method];
    return t.mock.method(fs, method, function(path, ...args) {
      if (method === "realpathSync" && (path === dir || path === join(textures, "desk.png"))) resolved.push(path);
      if (path === textures || path === join(textures, "unused.png")) probes.push(path);
      return read(path, ...args);
    });
  });
  syncBuiltinESMExports();
  t.after(() => { for (const spy of spies) spy.mock.restore(); syncBuiltinESMExports(); });
  const view = await editorScene({ root: config, assets, file, branch: 2 });
  assert.equal(view.layers[0].textureKey, "desk");
  const once = resolved.splice(0);
  const repeated = await editorScene({ root: config, assets, file, branch: 2,
    source: JSON.stringify({ Room: room.Room, Design: root(desk, { ...desk, _ES3Ref: "43" }) }) });
  assert.deepEqual(repeated.layers.map(l => l.image), Array(2).fill("Project_Depersonal/Assets/Resources/Texture/SceneTexture/desk.png"));
  assert.deepEqual(resolved, once, "repeated placements should not resolve the same PNG and resource root again");
  const preview = await renderProjectRoom({ root: config, assets, file: "r.txt", branchId: 2 });
  assert.equal(preview.rendered, 1);
  assert.deepEqual(probes, []);
  const catalog = previewCatalog([assets, config], path => JSON.parse(readFileSync(path, "utf8")), [1021]);
  assert.deepEqual(catalog.resources.map(r => r.key), ["shelf", "desk"]);
});
test("branch switches reuse a resolved template, reread it and honor changes in higher-priority roots", async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const c = fixture(t);
  const assets = join(c.root, "StreamingAssets");
  const dlc = join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config");
  const put = (dir, name, key, label) => {
    const folder = join(dir,"Game/SceneTemplate");
    mkdirSync(folder,{recursive:true});
    const file = join(folder,name+".txt");
    writeFileSync(file,JSON.stringify({Data:{value:{TemplateName:key}},
      SceneTemplate:root(picture(label,1))}));
    return file;
  };
  fs.unlinkSync(c.sceneFile);
  const unrelated = put(assets,"another","another","base");
  const match = put(dlc,"transliterated","shop","first");
  const source = structuredClone(room);
  source.Room.value.ArtBranchConfig[1].BranchSceneKey = "shop";
  const input = {...c, assets, source:JSON.stringify(source)};
  let scanned = 0, matched = 0;
  const read = fs.readFileSync;
  const spy = t.mock.method(fs,"readFileSync",function(file,...args) {
    if (file === unrelated) scanned++;
    if (file === match) matched++;
    return read(file,...args);
  });
  syncBuiltinESMExports();
  t.after(()=>{spy.mock.restore();syncBuiltinESMExports()});
  const first = await editorScene(input);
  assert.equal(first.origin,"MDJX");
  assert.equal(matched,1,"locating and drawing the template should share one read");
  scanned = 0;
  const next = async () => editorScene({...input,branch:2,templateHint:first.templateHint});
  assert.equal((await next()).layers[0].name,"first");
  assert.equal(matched,2,"the next preview should read the current template once");
  assert.equal(scanned,0,"must not reparse unrelated game templates");
  put(dlc,"transliterated","shop","updated");
  assert.equal((await next()).layers[0].name,"updated");
  const override = put(c.root,"override","shop","local");
  assert.equal((await next()).origin,"当前 Mod");
  fs.unlinkSync(override);
  const game = put(assets,"priority","shop","preferred");
  assert.equal((await next()).origin,"游戏本体");
  fs.unlinkSync(game);
  put(assets,"another","shop","changed game override");
  assert.equal((await next()).origin,"游戏本体");
  put(assets,"another","another","base");
  fs.renameSync(match,join(dlc,"Game/SceneTemplate/moved.txt"));
  const moved = await next();
  assert.equal(moved.layers[0].name,"updated");
  put(dlc,"moved","renamed","other");
  assert.equal((await editorScene({...input,templateHint:moved.templateHint})).missingScene,true);
  assert.equal((await editorScene({...input,templateHint:first.templateHint,source:JSON.stringify({
    ...room,Room:{value:{...room.Room.value,ArtBranchConfig:[{BranchId:1,BranchSceneKey:"another"}]}}
  })})).origin,"游戏本体");
});
test("room preview uses the room and template documents already read for lookup", async t => {
  const { renderProjectRoom } = await import("../tools/project-room-preview.ts");
  const c = fixture(t);
  const read = fs.readFileSync, reads = [];
  const spy = t.mock.method(fs, "readFileSync", (file, ...args) => {
    if (file === c.file || file === c.sceneFile) reads.push(file);
    return read(file, ...args);
  });
  syncBuiltinESMExports();
  t.after(() => { spy.mock.restore(); syncBuiltinESMExports(); });
  const result = await renderProjectRoom({ root: c.root, file: "r.txt", branchId: 1 });
  assert.equal(result.roomKey, "r");
  assert.deepEqual(reads, [c.file, c.sceneFile]);
});
test("transparent pictures remain editable without changing normal room previews", async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const c = fixture(t);
  const hidden = picture("old desk", 1);
  hidden.components[1].color = {r:1,g:1,b:1,a:0};
  writeFileSync(c.sceneFile, JSON.stringify({SceneTemplate:root(hidden)}));
  assert.equal(roomLayers(c.root,c).layers.some(l=>l.alpha===0), false);
  const view = await editorScene({...c,file:c.sceneFile,branch:0});
  assert.equal(view.layers.find(l=>l.name==="old desk")?.alpha,0);
});
test("linked light groups retain hierarchy, inactive parents and post-process switching", async t => {
  const c = fixture(t);
  const light = { __type:"UnityEngine.Rendering.Universal.Light2D,Unity", m_LightType:3,
    m_PointLightOuterRadius:2, m_ApplyToSortingLayers:[0], m_Color:{r:1,g:0,b:0,a:.5} };
  const child = { name:"point",components:[tr(2),light] };
  const parent = {name:"group",_ES3Ref:"77",active:false,components:[tr(1)],children:[child]};
  const tree = root(parent,{...parent,_ES3Ref:"88",name:"disabled"});
  tree.value.active = false;
  tree.value.components.push({__type:"PostProcessAutoAdjust,Assembly-CSharp",Lists:[{_ES3Ref:"77"}]});
  writeFileSync(c.sceneFile,JSON.stringify({Data:{value:{TemplateName:"shop"}},SceneTemplate:tree}));
  const {editorScene} = await import("../tools/editor-scene.ts");
  const result = await editorScene(c);
  const [a,b] = result.layers.filter(l=>l.group==="灯光");
  assert.equal(a.light.x,3);
  assert.equal(a.light.alpha,.5);
  assert.deepEqual(a.light.ids,[0]);
  assert.equal(a.light.on,true);
  assert.equal(a.light.off,false);
  assert.equal(b.light.on,false);
  assert.equal(a.lineage.at(-2).name,"group");
  const active = activeLights;
  const trial = new Map([["SceneTemplate/1",true]]);
  assert.deepEqual(active([a.light,b.light],"on",trial),[a.light,b.light]);
  trial.set("SceneTemplate/1/0",false);
  trial.set("SceneTemplate/1",false);
  assert.deepEqual(active([a.light,b.light],"on",trial),[a.light]);
  trial.set("SceneTemplate/1",true);
  assert.deepEqual(active([a.light,b.light],"on",trial),[a.light]);
  assert.equal(b.light.on,false);
  assert.equal(a.trail,undefined);
  assert.deepEqual(a.component,{});
});

test("preview blends only active lights and selects the backup without changing ES3", () => {

  const base = {on:true,off:false,type:4,style:0,color:[.5,.5,.5],power:1};
  const spare = {...base,backup:true,off:true};
  const point = {...base,type:3,alpha:.5,order:1,x:0,y:0,r:2,inner:1,angle:360,fall:.5,basis:[1,0,0,1]};
  const lights = [base,spare,point], before=JSON.stringify(lights);
  assert.deepEqual(activeLights(lights,"off"),[spare]);
  assert.deepEqual(activeLights(lights,"on"),[base,point]);
  assert.deepEqual(activeLights([spare],"on"),[spare]);
  assert.equal(litCount(activeLights([base,spare,{...point,power:0}],"on")),1);
  const dark = {...base,power:0};
  assert.deepEqual(activeLights([dark,spare],"on"),[dark]);
  assert.equal(litCount([dark]),0);
  assert.equal(litCount(activeLights([dark,spare],"off")),1);
  const center = over => sceneLightField([base,{...point,over}],1,1,new Map(),{w:1,h:1,tx:.5,ty:.5,scale:1})[0];
  assert.equal(center(0),.75);
  assert.equal(center(1),.25);
  assert.equal(JSON.stringify(lights),before);
});

test("nested rotation and scale round trip without editing the object", () => {
  const p = tr(7);
  p.localScale.x = 2;
  p.localRotation.z = p.localRotation.w = Math.SQRT1_2;
  const world = positionInRoot({ x: 2, y: 1, z: 0 }, [tr(), p]);
  assert.ok(Math.abs(world.x - 6) < 1e-6 && Math.abs(world.y - 4) < 1e-6);
  assert.ok(Math.abs(positionInParent(world, [tr(), p]).x - 2) < 1e-6);
});
test("a loaded template replaces art but keeps local design with the same ref", (t) => {
  const c = fixture(t);
  assert.deepEqual(
    roomLayers(c.root, c)
      .layers.map((l) => l.node.split("/").at(-1))
      .sort(),
    ["desk", "wall"],
  );
});
test("a normal 1021 child can be stretched into a flat shadow without resizing its parent", async t => {
  const c=fixture(t), parent=picture("table",2), child=picture("shadow",0);
  child.components[0].localScale={x:2,y:0.25,z:1};
  parent.children=[child];
  writeFileSync(c.sceneFile,JSON.stringify({SceneTemplate:root(parent)}));
  const {localRoomSprite,placement}=await import("../tools/room-preview.ts");
  const sprite=localRoomSprite(1021,{image:"shadow.png",source:""},64,64);
  const layers=roomLayers(c.root,c).layers;
  const bounds=name=>placement(layers.find(l=>l.node.endsWith("/"+name)),sprite).corners;
  assert.deepEqual(bounds("shadow"),[[1,.125],[3,.125],[1,-.125],[3,-.125]]);
  assert.deepEqual(bounds("table")[0],[1.5,.5]);
});
test("scene depth uses layer, order and the game axis together",t=>{
  const c=fixture(t);
  const nodes=[["chair",0,0,0],["desk",1,-.1,0],["rug",-2,0,-1],["front",3,0,1]].map(([name,y,z,order])=>{
    const n=picture(name,0);
    Object.assign(n.components[0].localPosition,{y,z});
    Object.assign(n.components[1],{sortingLayerName:"Chara",sortingOrder:order});
    return n;
  });
  writeFileSync(c.sceneFile,JSON.stringify({SceneTemplate:root(...nodes)}));
  assert.deepEqual(roomLayers(c.root,c).layers.filter(l=>l.group==="Chara").map(l=>l.key),["rug","desk","chair","front"]);
});
test("exploration opens visually and round trips unchanged", () => {
  const s = JSON.stringify(room),
    m = projectDefinition("room").open(s);
  assert.equal(m.data.Data.value.RoomKey, "r");
  assert.equal(m.encode(), s);
});
test("offline preview uses first scene for an empty branch and keeps missing sprites", async (t) => {
  const c = fixture(t);
  const { editorScene } = await import("../tools/editor-scene.ts");
  const scene = await editorScene({ root: c.root, file: c.file, branch: 2 });
  assert.equal(scene.scene, "shop");
  assert.deepEqual(scene.layers.map((x) => x.name).sort(), ["desk", "wall"]);
  assert.equal(new Set(scene.layers.map((x) => x.id)).size, 2);
  assert.ok(scene.layers.every((x) => !x.image));
});
test("inspect disabled room roots without activating hidden children or writing back", async (t) => {
  const c = fixture(t),
    a = picture("first", 1),
    b = picture("second", 2);
  a.components[0]._ES3Ref = "201";
  b.components[0]._ES3Ref = "202";
  const design = root(a, b, { ...picture("off", 3), active: false });
  design.value.active = false;
  design.value.components.push({
    __type: "MapRoomDesignRoot,Assembly-CSharp",
    Branchs: [{ _ES3Ref: "201" }, { _ES3Ref: "202" }],
  });
  const source = JSON.stringify({
    Room: { value: { __type: room.Room.value.__type } },
    Design: design,
  });
  writeFileSync(c.file, source);
  const { editorScene } = await import("../tools/editor-scene.ts");
  const preview = await editorScene({ root: c.root, file: c.file, branch: 1 });
  assert.deepEqual(
    preview.layers.map((l) => l.name),
    ["second"],
  );
  assert.ok(preview.disabledRoots);
  assert.deepEqual(preview.branches, [0, 1]);
  assert.equal(readFileSync(c.file, "utf8"), source);
});
test("church doors with a RectTransform keep their event and position in the editor", async t => {
  const c = fixture(t);
  const door = {
    name: "去往准备室",
    components: [
      { ...tr(2.517), __type: "UnityEngine.RectTransform,UnityEngine.CoreModule" },
      { __type: "MOD_Data_Door,Assembly-CSharp", EventData: {
        Tags: { BaseContent: { ConfigOpts: { __type: "GamePlayEvent.Check.CheckOption" } } },
      } },
    ],
  };
  const record = { Room: { value: { __type: room.Room.value.__type } }, Design: root(door) };
  writeFileSync(c.file, JSON.stringify(record));
  const { editorScene } = await import("../tools/editor-scene.ts");
  const { sceneObjects } = await import("../tools/scene-objects.mjs");
  const { layers } = await editorScene({ root: c.root, file: c.file, branch: 0 });
  const layer = layers.find(l => l.group === "交互点");
  assert.equal(layer?.x, 2.517);
  const object = sceneObjects(record, 0).find(o => o.trail === layer.trail);
  assert.equal(object.position.x, layer.x);
  assert.equal(object.transform, door.components[0]);
});
test("inactive events stay in the current branch tree even without a node key", async t => {
  const c = fixture(t);
  const branch = id => ({
    name: id, components: [{ ...tr(), _ES3Ref: id }],
    children: ["Node", "Npc"].map(type => ({
      name: type + id, active: false,
      components: [tr(), { __type: "MOD_Data_" + type, EventData: {
        Tags: { BaseContent: { ConfigOpts: [{ __type: "ListOption" }] } },
      } }],
    })),
  });
  const design = root(branch("201"), branch("202"));
  design.value.components.push({
    __type: "MapRoomDesignRoot,Assembly-CSharp",
    Branchs: [{ _ES3Ref: "201" }, { _ES3Ref: "202" }],
  });
  const source = JSON.stringify({ Room: { value: { __type: room.Room.value.__type } }, Design: design });
  writeFileSync(c.file, source);
  const { editorScene } = await import("../tools/editor-scene.ts");
  const { layers } = await editorScene({ root: c.root, file: c.file, branch: 1 });
  assert.deepEqual(layers.map(l => l.name).sort(), ["Node202", "Npc202"]);
  assert.ok(layers.every(l => l.inactive && !l.image));
  assert.equal(readFileSync(c.file, "utf8"), source);
});
test("image placement preserves pivot and flips while keeping the original transform", async () => {
  const { placement } = await import("../tools/room-preview.ts");
  const s = {
    preview: { image: "wall" },
    geometry: {
      rectWidth: 100,
      rectHeight: 40,
      width: 100,
      height: 40,
      offsetX: 0,
      offsetY: 0,
      ppu: 10,
    },
  };
  const layer = {
    pivot: { x: 0.25, y: 0.5 },
    flipX: true,
    matrix: [1, 0, 0, 1, 10, 4],
  };
  assert.deepEqual(placement(layer, s).center, [7.5, 4]);
  assert.deepEqual(layer.matrix, [1, 0, 0, 1, 10, 4]);
});
test("a built-in sprite with null renderer reference retains its saved resource path", (t) => {
  const c = fixture(t);
  const art = picture("renamed", 2);
  art.components[1].sprite = null;
  art.components.push({
    __type: "EasySave_Sprite,Assembly-CSharp",
    ResPath: "GameModule/Common/Texture/Awake/yogEye_sea_bg",
  });
  writeFileSync(c.file, JSON.stringify({ Art: root(art) }));
  const layer = roomLayers(c.root, { ...c, sceneFile: undefined }).layers[0];
  assert.equal(
    layer?.sceneSprite.resourcePath,
    "GameModule/Common/Texture/Awake/yogEye_sea_bg",
  );
});

test("tailor template projects read-only walking boundaries alongside named room events", async () => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const { resolve } = await import("node:path");
  const dir = resolve(
    "reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config",
  );
  const result = await editorScene({
    root: dir,
    file: join(dir, "GameModules/OldTailorShop/Room/TailorShop.txt"),
    branch: 0,
  });
  assert.equal(result.walkMask, 64);
  assert.equal(result.walkSource, "场景模板");
  assert.equal(result.walkGrids[0].width, 4.375);
  assert.equal(result.walkGrids[0].mask, 64);
  assert.ok(result.walkGrids[0].step > 0);
  assert.ok(result.templateFile.endsWith("TailorWorkroom.txt"));
  const portrait = result.layers.find(l => l.name === "Sprite_Render");
  assert.equal(portrait.basis?.length, 6, "keep the NPC transform even when the initial sprite is offline");
  assert.ok(
    result.layers.some((l) => l.name === "翻找针线篮" && l.group === "交互点"),
  );
  assert.ok(
    result.layers.some(
      (l) => l.group === "禁行区域" && l.points.length === 4 && !l.trail,
    ),
  );
  assert.ok(!result.layers.some((l) => l.group === "辅助框"));
});

test("only a unique active static scene texture offers replacement by component ID", async () => {
  const { scenePictureTarget } = await import("../tools/scene-objects.mjs");
  const texture = { ReferenceType: 1021, Key: "desk" },
    component = {
      __type: "CustomSpriteRenderEditor,Assembly-CSharp",
      _ES3Ref: "9007199254740997",
      Config: { SpriteTexture: texture },
    };
  const o = { parts: [...picture("desk", 0).components, component] };
  const target = (layer = {}, objects = [o]) =>
    scenePictureTarget(o, { textureKey: "desk", ...layer }, objects);
  assert.equal(target(), component);
  assert.equal(target({ textureKey: "override" }), undefined);
  assert.equal(
    target({}, [o, { parts: [structuredClone(component)] }]),
    undefined,
  );
  component.Config.EffectSetConfig = true;
  assert.equal(target(), undefined);
  component.Config.EffectSetConfig = false;
  texture.ReferenceType = 1023;
  assert.equal(target(), undefined);
});
test("replacing a game path or sprite changes only the selected static picture, including on reopen", async () => {
  const { sceneObjects, scenePictureTarget, replaceScenePicture } = await import("../tools/scene-objects.mjs");
  for (const path of ["UI/Textures/Icon/MapBg/mapPanel_map_4", null]) {
    const node = picture("wall", 2);
    const renderer = node.components[1];
    Object.assign(renderer, { _ES3Ref: "17", goID: "42", sortingOrder: -2, sortingLayerName: "BG",
      color: {r:0.7,g:1,b:1,a:0.5}, flipX: true, maskInteraction: 1 });
    if (path) node.components.push({__type:"EasySave_Sprite,Project.Scripts.Runtime", _ES3Ref:"18", goID:"42", ResPath:path});
    const src = JSON.stringify({SceneTemplate:root(node), Data:{value:{TemplateName:"wall"}}});
    const model = projectDefinition("room").open(src);
    const objects = sceneObjects(model.scene, 0), o = objects.at(-1);
    const layer = { textureKey: path || "wall", textureType: path ? 1020 : 1021, anchor:{x:0.3,y:0.2,width:200,height:100} };
    const target = scenePictureTarget(o,layer,objects);
    assert.ok(target);
    assert.equal(model.encode(),src);
    replaceScenePicture(o,target,layer,"new");
    const saved = projectDefinition("room").open(model.encode()).scene.SceneTemplate.value.children[0];
    assert.deepEqual(saved.components[0],node.components[0]);
    assert.deepEqual(saved.components[1],{...renderer,sprite:null});
    assert.equal(saved.components.length,3);
    const c = saved.components[2];
    assert.match(c.__type,/^CustomSpriteRenderEditor,/);
    assert.notEqual(c._ES3Ref,"18");
    assert.equal(c.goID,"42");
    assert.deepEqual(c.Config.SpriteTexture,{ReferenceType:layer.textureType,Key:"new"});
    assert.deepEqual(c.Config.SpritePivot,{x:0.3,y:0.2});
    assert.equal(c.Config.SortOrder,-2);
    assert.equal(c.Config.SpriteMaskMode,1);
    assert.equal(c.Config.FlipX,true);
    assert.deepEqual(c.Config.SpriteColor,renderer.color);
  }
});
test("a shared source Sprite stays on the other object and animated layers are left alone", async () => {
  const {sceneObjects, scenePictureTarget, replaceScenePicture} = await import("../tools/scene-objects.mjs");
  const a = picture("chair", 0), b = picture("chair", 2);
  b._ES3Ref = "43";
  const src = JSON.stringify({SceneTemplate:root(a,b), Data:{value:{TemplateName:"hall"}}});
  const model = projectDefinition("room").open(src);
  const objects = sceneObjects(model.scene, 0), chair = objects[1];
  const layer = {textureKey:"chair",textureType:1021};
  for (const flag of ["maskSource", "npc"])
    assert.equal(scenePictureTarget(chair, {...layer,[flag]:true}, objects),undefined);
  assert.equal(scenePictureTarget({...chair,animation:{}},layer,objects),undefined);
  const target = scenePictureTarget(chair,layer,objects);
  replaceScenePicture(chair,target,layer,"new");
  const result = projectDefinition("room").open(model.encode()).scene.SceneTemplate.value;
  assert.deepEqual(result.children[1],b);
  assert.equal(result.children[0].components.at(-1).Config.SpriteTexture.Key,"new");
});
test("transfer maps use their own art for empty and unlisted template branches", async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const { ModIndex, configRoot } = await import("../.pi/lib/mod-index.ts");
  const c = fixture(t), data = structuredClone(room);
  data.Room.value.__type = "TransferMapConfig,Project.Scripts.Runtime";
  data.Art.value.active = false;
  data.Art.value.children.push({ ...picture("disabled", 2), active: false });
  data.Design.value.components.push({
    __type: "MapRoomDesignRoot,Project.Scripts.Runtime",
    BranchDatas: [1, 2, 3].map(Index => ({ Index, Node: { _ES3Ref: String(Index) } })),
  });
  const source = JSON.stringify(data);
  const linked = await editorScene({ ...c, source });
  assert.deepEqual(linked.branches, [1, 2, 3]);
  assert.ok(linked.templateFile.endsWith("shop.txt"));
  assert.deepEqual(linked.layers.map(l => l.name).sort(), ["desk", "wall"]);
  for (const branch of [2, 3]) {
    const actual = await editorScene({ ...c, source, branch, templateHint: linked.templateHint });
    assert.equal(actual.templateFile, undefined);
    assert.deepEqual(actual.layers.map(l => l.name).sort(), ["desk", "old"]);
    assert.equal((await editorScene({ ...c, branch })).scene, "shop");
  }
  const index = new ModIndex();
  index.ingest(configRoot + "GameModules/M/Room/R.txt", source);
  assert.deepEqual(index.first("Room", "r").scenes, [{ branch: 1, key: "shop" }]);
});
test("transfer map reads a local map background at 100 pixels per unit", async t => {
  const {editorScene} = await import("../tools/editor-scene.ts");
  const {sceneObjects,scenePictureTarget,replaceScenePicture} = await import("../tools/scene-objects.mjs");
  const c=fixture(t), node=picture("map",1);
  node.components[1].sprite=null;
  node.components.push({__type:"CustomSpriteRenderEditor,Assembly-CSharp",_ES3Ref:"74",
    Config:{SpriteTexture:{ReferenceType:1020,Key:"map"},StartSpriteSize:{x:15,y:8.44}}});
  const data={Room:{value:{__type:"TransferMapConfig,Assembly-CSharp",RoomKey:"London"}},Art:root(node)};
  const event = {name:"entry",components:[tr(),{__type:"MOD_Data_Node,Assembly-CSharp",Key:"start"}]};
  data.Design=root(event);
  const result=await editorScene({...c,source:JSON.stringify(data),drafts:[{key:"map",width:1208,height:768}]});
  assert.equal(result.layers.length,1); // The existing form owns locations and events.
  const layer=result?.layers[0];
  assert.equal(layer?.image,"map");
  assert.equal(layer.matrix[0],0.01);
  assert.equal(layer.textureType,1020);
  const objects=sceneObjects(data,0),o=objects.at(-1),target=scenePictureTarget(o,layer,objects);
  assert.ok(target);
  replaceScenePicture(o,target,layer,"London2");
  assert.equal(o.parts.length,3);
  assert.deepEqual(o.parts[2].Config.SpriteTexture,{ReferenceType:1020,Key:"London2"});
});
test("battle art uses mask images only for clipping and resolves a draft light texture", async t => {
  const {editorScene} = await import("../tools/editor-scene.ts");
  const c = fixture(t), sprite = picture("painting", 2), mask = picture("mask", 2);
  sprite.components[1].maskInteraction = 1;
  mask.components[1].__type = "UnityEngine.SpriteMask,Unity";
  const ref = Key => ({ReferenceType:1021, Key});
  sprite.components.push({Config:{SpriteTexture:ref("painting")}});
  mask.components.push({Config:{MaskSprite:ref("clip")}});
  const lamp = {name:"light",components:[tr(),{
    __type:"CustomLight2D,Assembly-CSharp",Config:{LightType:2,LightSprite:ref("cookie")}
  }]};
  const source = JSON.stringify({Room:{value:{__type:"BattleRoomConfig,Assembly-CSharp"}},
    Art:root(sprite,mask),BattleLight:root(lamp)});
  const result = await editorScene({...c,source,
    drafts:["painting","clip","cookie"].map(key=>({key,width:64,height:32}))});
  assert.deepEqual(result.lightImages,[{key:"cookie",image:"cookie"}]);
  assert.deepEqual(result.masks.map(m=>m.image),["clip"]);
  assert.deepEqual(result.layers.map(l=>[l.image,l.clip]),[["painting",true]]);
});
test("scene PNG draft uses game 64 pixels per unit and respects custom pivot", async (t) => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const c = fixture(t),
    source = structuredClone(room),
    desk = source.Design.value.children[0];
  const key = "PNG_0123456789abcdef";
  desk.components.push({
    __type: "CustomSpriteRenderEditor,Assembly-CSharp",
    _ES3Ref: "123",
    Config: {
      SpriteTexture: { ReferenceType: 1021, Key: key },
      IsCustomPivot: true,
      SpritePivot: { x: 0, y: 0 },
      StartSpriteSize: { x: 20, y: 20 },
    },
  });
  const result = await editorScene({
    ...c,
    source: JSON.stringify(source),
    drafts: [{ key, width: 64, height: 32 }],
  });
  const l = result.layers.find((l) => l.name === "desk");
  assert.equal(l.textureKey, key);
  assert.deepEqual(l.corners, [
    [3, 0.5],
    [4, 0.5],
    [3, 0],
    [4, 0],
  ]);
});
