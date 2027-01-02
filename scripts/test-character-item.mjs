import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { openUnityArchive, unity } from "../tools/unity-archive.ts";
import { fillGamePreviews } from "../tools/game-sprites.ts";
import { findCharacterItem } from "../tools/find-character-item.ts";
import { searchRooms, resolveIndexedRoom } from "../tools/room-search-index.ts";
import { findRoomContent } from "../tools/find-room-content.ts";
import { renderProjectRoom } from "../tools/project-room-preview.ts";
import { templateSpriteNames } from "../tools/scene-sprite-references.ts";
import { roomStructure } from "../tools/room-structure.ts";
import { roomIdentity, roomLayers } from "../tools/room-layout.ts";
import { quoteEs3String } from "../.pi/lib/es3.ts";
import { officialFile } from "../.pi/lib/game-config-files.ts";
import { npcModelResolver } from "../tools/room-npc-model.ts";
import { encodePng } from "../.pi/vendor/unity-preview/dist/reader.cjs";
import { Resvg } from "../.pi/vendor/resvg-wasm/index.ts";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-content-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  function write(file, value) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value));
  }
  const assets = join(cwd, "StreamingAssets");
  mkdirSync(join(assets, "GameModules"), { recursive: true });
  const project = join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources");
  mkdirSync(join(project, "Config"), { recursive: true });
  const run = (kind, ...terms) => findCharacterItem(assets, kind, terms);
  return { assets, project, run, write };
}

test("TailorShop preview stays within the asset worker budget with or without its template", {
  skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
}, async t => {
  const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
  const cwd = mkdtempSync(join(tmpdir(), "dp-tailor-preview-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, "Config");
  const original = new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/", import.meta.url);
  cpSync(fileURLToPath(original), cwd, { recursive: true });
  const workerFile = new URL("../tools/find-game-asset-worker.ts", import.meta.url);
  async function render() {
    const worker = new Worker(workerFile, {
      resourceLimits: { maxOldGenerationSizeMb: 384 },
      workerData: { kind: "project-room", assets, root, moduleKey: "OldTailorShop", roomKey: "TailorShop", branchId: 0 },
    });
    try {
      return await new Promise((resolve, reject) => {
        worker.once("error", reject);
        worker.once("exit", code => reject(new Error("Preview worker exited with code " + code)));
        worker.once("message", resolve);
      });
    } finally {
      await worker.terminate();
    }
  }
  const complete = await render();
  assert.equal(complete.previewKind, "exploration-panorama");
  assert.deepEqual(complete.missing, []);
  assert.equal(complete.rendered, 9);
  const image = readFileSync(complete.image);
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 860]);

  unlinkSync(join(root, "Game/SceneTemplate/TailorWorkroom.txt"));
  const partial = await render();
  assert.deepEqual(partial.missing, ["TailorWorkroom"]);
  assert(partial.image);
  assert(partial.rendered > 0 && partial.rendered < complete.rendered);
});

test("room ranking returns up to twenty stable branch IDs and matching objects without pagination", async t => {
  const { assets, write } = fixture(t);
  for (let i = 0; i < 11; i++) {
    write(join(assets, "GameModules/M/Room/R" + i + ".txt"), {
      Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "R" + i,
        Localization_RoomName: { InputText: i === 10 ? "医院" : i === 9 ? "大厅" : "医院" + i } } },
      Design: { value: { name: i === 9 ? "医院" : "门" } },
    });
  }
  const first = await searchRooms(assets, ["医院"]);
  assert.deepEqual([first.total, first.shown, first.filteredCount], [11, 11, 0]);
  assert.ok(!("page" in first) && !("hasMore" in first));
  assert.equal(first.rooms[0].score, 100);
  assert.equal(first.rooms[0].name, "医院");
  assert.equal(new Set(first.rooms.map(r => r.roomId)).size,11);
  const object = first.rooms.at(-1);
  assert.equal(object.score,80);
  assert.deepEqual(object.matchedFields,["object"]);
  assert.deepEqual(object.matchedObjects,["医院"]);
  assert.equal((await resolveIndexedRoom(assets,object.roomId)).choice.name,"大厅");
  assert.equal((await searchRooms(assets, ["医生"])).total,0);
  for (let i = 11; i < 25; i++) {
    write(join(assets, "GameModules/M/Room/R" + i + ".txt"), {
      Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "医院" + i } },
    });
  }
  const capped = await searchRooms(assets, ["医院","医院"]);
  assert.deepEqual([capped.total, capped.shown, capped.filteredCount], [25, 20, 0]);
  assert.equal(capped.rooms.length, 20);
  assert.equal(capped.rooms[0].roomId, first.rooms[0].roomId);
  assert.ok(!capped.rooms.some(r => r.roomId === object.roomId));
});

test("item and character searches cap definitions and resources independently at twenty", async t => {
  const { assets, project, write } = fixture(t);
  for (let i = 1; i <= 23; i++) {
    write(join(assets, "Game/Charator/" + i + ".txt"), { Data: { value: {
      CharacterId: i, CharacterName: { InputText: i === 23 ? "医生" : "医生" + i },
    } } });
    write(join(project, "Texture/Item/医生" + i + ".txt.rtview"), Buffer.from("no preview"));
  }
  write(join(assets, "Game/Item/1.txt"), { Data: { value: { ItemId: 1, ItemName: { InputText: "医生" } } } });
  for (const kind of ["item", "character"]) {
    const result = await findCharacterItem(assets, kind, ["医生"]);
    assert.deepEqual([result.shown, result.resourceShown], kind === "item" ? [1,20] : [20,0]);
    assert.equal(result.definitionMatches, kind === "item" ? 1 : 23);
    assert.equal(result.resourceMatches, kind === "item" ? 23 : 0);
    assert.equal(result.filteredCount + result.resourceFilteredCount, 0);
    assert.equal(new Set(kind === "item"
      ? result.assetMatches.map(a => a.key) : result.candidates.map(c => c.id)).size, 20);
    if (kind === "character") assert.equal(result.candidates[0].id, 23);
    assert.ok(!("page" in result) && !("hasMore" in result));
  }
});

test("Han keywords match pinyin on room objects, character names and item resources", async t => {
  const { assets, project, write } = fixture(t);
  const table = new Map([["医","YI"],["生","SHENG"]]);
  write(join(assets, "GameModules/M/Room/R.txt"), {
    Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "R" } },
    Design: { value: { name: "Model_YiSheng_01" } },
  });
  write(join(assets, "Game/Charator/1.txt"), { Data: { value: {
    CharacterId: 1, CharacterName: { InputText: "YISHENG" },
  } } });
  write(join(project, "Texture/Item/YISHENG.txt.rtview"), Buffer.from("no preview"));
  const room = await searchRooms(assets, ["医生"], table);
  assert.deepEqual(room.rooms[0]?.matchedObjects, ["Model_YiSheng_01"]);
  const npc = await findCharacterItem(assets, "character", ["医生"], table);
  const item = await findCharacterItem(assets, "item", ["医生"], table);
  for (const match of [room.rooms[0], npc.candidates[0], item.assetMatches[0]]) {
    assert.equal(match.matchType, "pinyin");
    assert.equal(match.matchedPinyin, "yisheng");
  }
});

test("dynamic filtering keeps eleven strong items but only fills ten resource slots", async t => {
  const { assets, project, write } = fixture(t);
  const table = new Map([["刀", "DAO"]]);
  for (let id = 1; id <= 15; id++) {
    write(join(assets, "Game/Item/" + id + ".txt"), { Data: { value: {
      ItemId: id, ItemName: { InputText: id <= 11 ? "短刀" + id : "daolu" + id },
    } } });
    const key = (id <= 3 ? "knife_dao_" : "daolu") + id;
    write(join(project, "Texture/Item/" + key + ".txt.rtview"), Buffer.from("no preview"));
  }
  const first = await findCharacterItem(assets, "item", ["刀"], table);
  assert.equal(first.definitionMatches, 11);
  assert.deepEqual([first.total, first.filteredCount, first.shown], [11, 4, 11]);
  assert.deepEqual([first.resourceMatches, first.resourceFilteredCount, first.resourceShown], [10, 5, 10]);
  assert.deepEqual(first.assetMatches.map(r => r.score), [65, 65, 65, 40, 40, 40, 40, 40, 40, 40]);
  assert.equal(first.candidates.at(-1).id, 11);
});

test("dynamic filtering drops weak room objects once ten strong rooms exist", async t => {
  const { assets, write } = fixture(t);
  const table = new Map([["刀", "DAO"]]);
  for (let id = 1; id <= 14; id++) {
    write(join(assets, "GameModules/M/Room/R" + id + ".txt"), {
      Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "R" + id } },
      Design: { value: { name: id <= 4 ? "daolu" : "短刀" } },
    });
  }
  const first = await searchRooms(assets, ["刀"], table);
  assert.equal(first.total, 10);
  assert.deepEqual([first.filteredCount, first.shown], [4, 10]);
  assert.ok(!("page" in first) && !("hasMore" in first));
  assert.ok(first.rooms.every(r => r.score === 76));
});

test("item rank weights description and keeps numeric IDs exact", async t => {
  const { assets, run, write } = fixture(t);
  for (const [id, name] of [[1002,"刀"],[1003,"小刀"],[10020,"物品"]]) {
    write(join(assets, "Game/Item/" + id + ".txt"), { Data: { value: { ItemId:id,
      ItemName:{ InputText:name }, ItemDes:{ InputText:"刀" } } } });
  }
  assert.deepEqual((await run("item","１００２")).candidates.map(c=>c.id), [1002]);
  const hits = (await run("item","刀")).candidates;
  assert.deepEqual(hits.map(c=>c.score),[100,95,40]);
  assert.deepEqual(hits[2].matchedFields,["description"]);
});

test("NPC search joins a room alias to its scoped definition and separates model from portrait", async t => {
  const { assets, project, run, write } = fixture(t);
  for (const [dir, name] of [[assets, "Builtin"], [join(project, "Config"), "Bundled"]]) {
    write(join(dir, "Game/Charator/5.txt"), { Data: { value: { CharacterId: 5, CharacterName: { InputText: name },
      RoleModeName: "Named", ModelPathReference: { Key: "Default" }, CharacterIconReference: { Key: "Unused", ReferenceType: 1001 } } } });
  }
  write(join(project, "Config/GameModules/M/Room/Office.txt"), { Room: { value: { RoomKey: "Office" } },
    Design: { value: { name: "Curator", components: [{ __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 5,
      RoleKey: "Keeper", ModelRes: { Key: "RoomModel" }, OverrideModelName: "Custom" }] } } });
  write(join(project, "Config/Game/RoleModel/record.txt"), { Data: { value: { ModelName: "Named",
    HeadIcons: [{ Type: 0, IconResference: { ReferenceType: 1001, Key: "Head" } }] } } });
  write(join(project, "Config/Game/RoleModel/CUSTOM.txt"), { Data: { value: { ModelName: "Custom",
    AnimationList: [{ Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "Idle1" } }] }] } } });
  const [result] = (await run("character", "curator")).candidates;
  assert.equal(result.score, 100);
  assert.deepEqual(result.matchedFields, ["object"]);
  assert.deepEqual(result.matchedKeywords, ["curator"]);
  assert.equal(result.name, "Bundled");
  assert.equal(result.model.key, "Named");
  assert.equal(result.portraitKey, "Head");
  assert.equal(result.places[0].modelKey, "RoomModel");
  assert.equal(result.places[0].model.key, "Custom");
  assert.equal(result.places[0].model.idleFrame, "Idle1");
  assert.ok(!("preview" in result.places[0].model));
  const frame = join(project, "Texture/Charator/Test/first-frame.png");
  write(frame, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64"));
  write(join(project, "Config/InternalConfigure.txt"), { ResourceReferenceConfigure: { value: {
    RoleModelAnimDatas: [{ Key: "Idle1", Path: "Resources/Texture/Charator/Test/first-frame", Ext: ".png" }],
  } } });
  const found = await run("character", "curator");
  assert.equal(found.candidates[0].places[0].model.idleFrame, "Idle1");
  assert.doesNotMatch(JSON.stringify(found), /"(preview|image|previews|portraitPreview)":/);
});

test("item search returns icon references without images, reports typed usage and excludes player directories", async t => {
  const { assets, project, run, write } = fixture(t);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64");
  const entry = { Data: { value: { ItemId: 9, ItemName: { InputText: "Fitting" },
    ItemDes: { InputText: "A small glass part" }, IconPathReference: { ReferenceType: 1004, Key: "part" } } } };
  write(join(assets, "Game/Item/9.txt"), entry);
  for (const folder of ["player", "3098816861", "3149119351"])
    write(join(assets, "ExtraUGCProject", folder, "Project_Depersonal/Assets/Resources/Config/Game/Item/9.txt"), entry);
  write(join(project, "Texture/Item/part.txt.rtview"), Buffer.concat([Buffer.from([2, 3]), png, Buffer.from([7])]));
  write(join(assets, "GameModules/RoomTest/Room/Workshop.txt"), { Design: { value: { name: "Bench", components: [
    { __type: "GamePlayEvent.Drop.AddItemOption", Id: 9, Target_Role: { IsHero: true } },
    { NeedItems: { Ids: [9] } }, { __type: "GamePlayEvent.Drop.DeleteItemOption", IdList: [9] }, { RandomNumber: 9 }] } } });
  const output = await run("item", "glass");
  const resource = (await run("item", "ＰＡＲＴ")).assetMatches[0];
  assert.equal(resource.score, 100);
  assert.deepEqual(resource.matchedFields, ["key"]);
  assert.equal(output.definitionMatches, 1);
  assert.equal(output.candidates[0].icon.Key, "part");
  assert.ok(resource.source.endsWith("part.txt.rtview"));
  assert.doesNotMatch(JSON.stringify([output, resource]), /"(preview|image|previews)":/);
  assert.deepEqual(output.candidates[0].places.map(p => p.via).sort(), ["deleteItem", "grant", "required"]);
  const none = await run("item", "absent");
  assert.deepEqual(none.candidates, []);
  assert.equal(none.image, undefined);
});

test("template lookup preserves conflicting sprite names and excludes project data", t => {
  const { assets, project, write } = fixture(t);
  const sprite = (name, id) => ({ name, components: [
    { __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule", sprite: { _ES3Ref: id } },
  ] });
  const save = (dir, name) => write(join(dir, "Game/SceneTemplate/Hall.txt"), {
    SceneTemplate: { value: { children: [sprite(name, "23"), sprite("B", "23"), sprite("Other", "24")] } },
  });
  save(assets, "A");
  save(join(project, "Config"), "Mod");
  const names = templateSpriteNames(assets, new Set(["23"]));
  assert.deepEqual(names, new Map([["23", new Set(["A", "B"])]]));
  // A second render of the same scene can reuse the first lookup.
  unlinkSync(join(assets, "Game/SceneTemplate/Hall.txt"));
  assert.deepEqual(templateSpriteNames(assets, new Set(["23"]), names).get("23"), new Set(["A", "B"]));
});

test("installed scene sprites use the original atlas path and sub-sprite name", {
  skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
}, async () => {
  const jobs = ["fire_pixel_1", "fire_pixel_3", "books_9", "missing"].map((name,i) => ({
    key:"renamed", target:{preview:null},
    scene:{resourcePath:"GameModule/Common/Texture/" + (i < 2 ? "Fire/fire_pixel:" : "Library/books:") + name},
  }));
  for (const resourcePath of ["Resources/unity_builtin_extra:Background",
    "GameModule/Common/Config/RoomSprites:Glow_001", "Atlas/ui_Map:block",
    "Packages/com.unity.2d.sprite/Editor/ObjectMenuCreation/DefaultAssets/Textures/v2/Square"])
    jobs.push({key:"renamed", target:{preview:null}, scene:{resourcePath}});
  await fillGamePreviews(process.env.DEPERSONALIZATION_STREAMING_ASSETS, jobs, [], true);
  assert.deepEqual(jobs.map(j => j.target.preview?.sprite),
    ["fire_pixel_1", "fire_pixel_3", "books_9", undefined, "Background", "Glow_001", "block", "Square"]);
});

test("loading activates only the template root for rendering and prop selection", t => {
  const { assets, write } = fixture(t);
  const file = join(assets, "Scene.txt");
  const sprite = (name, active, ref) => ({ name, active, _ES3Ref: ref, components: [
    { __type: "Transform", localPosition: {x:0,y:0,z:0}, localScale: {x:1,y:1,z:1}, localRotation: {x:0,y:0,z:0,w:1} },
    { __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule", sprite: { _ES3Ref: ref } },
  ] });
  const root = { name: "Hall", active: false, children: [sprite("Visible", true, "11"), sprite("Hidden", false, "12")] };
  for (const key of ["SceneTemplate", "Art"]) {
    const record = { [key]: { value: root } };
    write(file, record);
    const { layers } = roomLayers(assets, { file, root: assets, branch: 0, template: key === "SceneTemplate" });
    const { props } = roomStructure({ Scene: record }, 0, [], true);
    const expected = key === "SceneTemplate" ? ["11"] : [];
    assert.deepEqual(layers.map(layer => layer.ref), expected);
    assert.deepEqual(props.map(prop => prop.ref), expected);
    assert.equal(root.active, false);
  }
});

test("preview lists NPCs disabled directly or by a parent within the selected branch", t => {
  const { assets, write } = fixture(t);
  const file = join(assets, "Room.txt");
  const actor = (name, active) => ({ name, active, components: [{ __type: "MOD_Data_Npc,Assembly-CSharp", RoleKey: name }] });
  const branch = (id, name) => ({
    name, active: false, components: [{ __type: "Transform", _ES3Ref: id }],
    children: [actor("Visible", true), actor("Hidden", false), { name: "Group", active: false, children: [actor("Child", true)] }],
  });
  write(file, { Design: { value: { name: "Root", active: false, components: [{ __type: "MapRoomDesignRoot,Assembly-CSharp",
    Branchs: [{ _ES3Ref: "11" }, { _ES3Ref: "12" }] }], children: [branch("11", "Day"), branch("12", "Night")] } } });
  for (const [index, name] of ["Day", "Night"].entries()) {
    const rows = [], base = "Design/Root/" + name;
    roomLayers(assets, { file, root: assets, branch: index }, undefined, rows);
    assert.deepEqual(rows, [
      { roleKey: "Hidden", node: base + "/Hidden", inactiveNode: base + "/Hidden" },
      { roleKey: "Child", node: base + "/Group/Child", inactiveNode: base + "/Group" },
    ]);
  }
});

test("room previews keep distinct layouts and map a detail marker to the selected branch", async (t) => {
  const { assets, project, write } = fixture(t);
  const config = join(project, "Config");
  const transform = (id, x = 0) => ({
    __type: "Transform",
    _ES3Ref: id,
    localPosition: { x, y: 0, z: 0 },
    localRotation: { x: 0, y: 0, z: 0, w: 1 },
    localScale: { x: 1, y: 1, z: 1 },
  });
  const png = Buffer.from(encodePng({ width: 1, height: 1, data: Uint8Array.of(239, 43, 31, 255) }));
  write(join(project, "Texture/SceneTexture/case.png"), png);
  write(join(config, "InternalConfigure.txt"), {
    ResourceReferenceConfigure: {
      value: {
        SceneTextureDatas: [{ Key: "case", Path: "Resources/Texture/SceneTexture/case", Ext: ".png" }],
      },
    },
  });
  const node = (i, x) => ({
    name: "Case " + i,
    active: false,
    _ES3Ref: "node" + i,
    components: [
      transform("t" + i, x),
      { __type: "UnityEngine.SpriteRenderer", enabled: true, size: { x: 1, y: 1 } },
      { Config: { SpriteTexture: { Key: "case", ReferenceType: 1021 } } },
    ],
  });
  const branches = [0, 1, 2, 3, 4];
  write(join(config, "GameModules/M/Room/Museum.txt"), {
    Room: {
      value: {
        __type: "ExploreRoomConfig,Assembly-CSharp",
        RoomKey: "Museum",
        ArtBranchConfig: branches.map((BranchId) => ({ BranchId })),
      },
    },
    Design: {
      value: {
        name: "DesignRoot",
        components: [
          transform("root"),
          {
            __type: "MapRoomDesignRoot,Assembly-CSharp",
            BranchDatas: branches.map((i) => ({ Index: i, Node: { _ES3Ref: "t" + i } })),
          },
        ],
        children: branches.map((i) => node(i, Math.max(0, i - 1))),
      },
    },
  });
  const result = await findRoomContent(assets, ["museum"]);
  assert.deepEqual(
    result.rooms.map((r) => r.branch),
    [0, 2, 3],
  ); // 0 and 1 have identical art and transforms.
  const choice = result.rooms[1];
  assert.equal(result.roomStructure, undefined);
  assert.equal(result.roomRecords, undefined);
  const detail = await findRoomContent(assets, [], choice.roomId);
  const [obj] = detail.rooms[0].objects;
  const { art } = detail.roomStructure;
  assert.equal(art.length, branches.length);
  const selected = art.filter(row => row.inPreviewBranch);
  assert.deepEqual(selected.map(row => [row.branchId, row.number, row.ref, row.active]), [[2, 1, obj.ref, true]]);
  assert.equal(selected[0].path.reduce((value, key) => value[key], detail.roomRecords[obj.source]).enabled, true);
  assert.deepEqual(
    [detail.rooms[0].objects.length, obj.number, obj.ref, obj.x, obj.key],
    [1, 1, "node2", 1, "case"],
  );
  assert.deepEqual(detail.missing, []);
  for (const output of [result, detail]) {
    const bytes = readFileSync(output.image);
    const engine = new Resvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="200"><image width="300" height="200" xlink:href="data:image/png;base64,' +
        bytes.toString("base64") +
        '"/></svg>',
    );
    const raster = engine.render();
    try {
      const { pixels } = raster;
      assert.ok(
        pixels.some((v, i) => i % 4 === 0 && v === 239 && pixels[i + 1] === 43 && pixels[i + 2] === 31),
      );
    } finally {
      raster.free();
      engine.free();
    }
  }
  await assert.rejects(findRoomContent(assets, [], "f".repeat(24)), /INVALID_ROOM_ID/);
  assert.deepEqual((await findRoomContent(assets, ["absent"])).rooms, []);
});

test("room details resolve a linked template and expose ES3 records even without a preview", async t => {
  const { assets, write } = fixture(t);
  const file = join(assets, "GameModules/M/Room/Shop.txt");
  const title = 'Check “ledger”';
  const node = { __type: "MOD_Data_Node,Assembly-CSharp", EventData: { Tags: { Tags: [{ TipTitle: title }] } } };
  write(file, Buffer.from(JSON.stringify({
    Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "Shop",
      ArtBranchConfig: [{ BranchId: 2, BranchSceneKey: "Interior" }] } },
    Design: { value: { name: "Counter", _ES3Ref: "BIGREF", components: [node,
      { __type: "MOD_Data_Npc,Assembly-CSharp", RoleKey: "Clerk" }] } },
  }).replace('"BIGREF"', '9223372036854775806').replace(JSON.stringify(title), quoteEs3String(title))));
  write(join(assets, "Game/SceneTemplate/Interior.txt"), {
    Data: { value: { TemplateName: "Interior" } },
    SceneTemplate: { value: { name: "Scene", children: [
      { name: "Shelf", components: [{ __type: "UnityEngine.SpriteRenderer", enabled: false }] },
      { name: "PathFindRoot", children: [{ name: "Wall", components: [{ __type: "UnityEngine.BoxCollider2D", size: { x: 2, y: 3 } }] }] },
    ] } }, PathFindScript: { value: "encoded-graph" },
  });
  const detail = await findRoomContent(assets, [], roomIdentity(assets, file, 2));
  const { art, interactions, npcs, pathfinding } = detail.roomStructure;
  const original = row => row.path.reduce((value, key) => value[key], detail.roomRecords[row.source]);
  assert.equal(Object.keys(detail.roomRecords).length, 2);
  assert.equal(original(art[0]).enabled, false);
  assert.equal(original(npcs[0]).RoleKey, "Clerk");
  assert.equal(interactions[0].ref, "9223372036854775806");
  assert.equal(original(interactions[0]).EventData.Tags.Tags[0].TipTitle, title);
  assert.deepEqual(interactions[0].titles, [title]);
  assert.equal(original(pathfinding.roots[0]).name, "PathFindRoot");
  assert.deepEqual(original(pathfinding.colliders[0]).size, { x: 2, y: 3 });
  assert.equal(original(pathfinding.scripts[0]), "encoded-graph");
});

test("project panorama follows editor light switches, sorting layers and texture lights", async t => {
  const { assets, write } = fixture(t);
  const resources = join(dirname(assets),"your_mods/shop/Project_Depersonal/Assets/Resources");
  const root = join(resources,"Config"), module = join(root,"GameModules/M");
  const template = join(root,"Game/SceneTemplate/T.txt");
  write(join(module,"ModuleForm.txt"),{Module:{value:{ModuleKey:"M"}}});
  write(join(module,"Room/R.txt"),{Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"R",
    ArtBranchConfig:[{BranchId:0,BranchSceneKey:"shop"}]}}});
  const ref = Key => ({ReferenceType:1021,Key});
  const names = ["floor","cookie"];
  write(join(root,"InternalConfigure.txt"),{ResourceReferenceConfigure:{value:{
    SceneTextureDatas:names.map(Key=>({Key,Path:"Resources/Texture/"+Key,Ext:".png"}))}}});
  for(const key of names) write(join(resources,"Texture",key+".png"),
    Buffer.from(encodePng({width:64,height:64,data:Uint8Array.from({length:64*64*4},(_,j)=>j%4===3?255:key==="floor"?100:204)})));
  const tr = {__type:"Transform",localPosition:{x:0,y:0,z:0},localRotation:{x:0,y:0,z:0,w:1},localScale:{x:1,y:1,z:1}};
  const lamp = (m_LightType,r,g,b) => ({__type:"UnityEngine.Rendering.Universal.Light2D,Unity",
    m_LightType,m_Color:{r,g,b,a:1},m_Intensity:1,m_ApplyToSortingLayers:[0]});
  const local=lamp(3,.5,0,0), global=lamp(4,.5,.5,.5);
  const toggle={__type:"PostProcessAutoAdjust,Assembly-CSharp",Lists:[{_ES3Ref:"72"}]};
  const group={name:"Direct Light",active:false,_ES3Ref:"72",components:[tr],children:[
    {name:"lamp",components:[tr,local,{__type:"CustomLight2D,Assembly-CSharp",Config:{LightType:2,LightSprite:ref("cookie")}}]}]};
  const tree={name:"shop",components:[tr,toggle],children:[
    {name:"floor",components:[tr,{__type:"UnityEngine.SpriteRenderer"},{Config:{SpriteTexture:ref("floor")}}]},
    {name:"LightRoot",components:[tr],children:[{name:"Global",components:[tr,global]},group]}]};
  async function center(expectedLocal = 1) {
    write(template,{Data:{value:{TemplateName:"shop"}},SceneTemplate:{value:tree}});
    const original=readFileSync(template);
    const result=await renderProjectRoom({root,assets,moduleKey:"M",roomKey:"R",branchId:0});
    assert.deepEqual(result.lightCounts, {room:{global:0,local:0},sceneTemplate:{global:1,local:expectedLocal}});
    assert.deepEqual(readFileSync(template),original);
    assert.deepEqual(result.missing,[]);
    const {readRgbaPng}=await import("../.pi/lib/mod-asset-image.ts");
    const {rgba,width,height}=readRgbaPng(readFileSync(result.image));
    const i=(height/2*width+width/2)*4;
    return Array.from(rgba.subarray(i,i+3));
  }
  assert.deepEqual(await center(),[100,50,50]);
  toggle.Lists=[];
  assert.deepEqual(await center(0),[50,50,50]);
  group.active=true;
  local.m_ApplyToSortingLayers=[1679819639];
  assert.deepEqual(await center(),[50,50,50]);
  local.m_ApplyToSortingLayers=[0];
  local.m_LightType=2;
  assert.deepEqual(await center(),[90,50,50]);
  local.m_Intensity=0;
  assert.deepEqual(await center(0),[50,50,50]);
});

test("a finished room renders its own registered sprite and refreshes the panorama after an edit", async t => {
  const { assets, write } = fixture(t);
  const resources = join(dirname(assets), "your_mods", "museum", "Project_Depersonal/Assets/Resources");
  const root = join(resources, "Config"), module = join(root, "GameModules/M");
  write(join(module, "ModuleForm.txt"), { Module: { value: { ModuleKey: "展览" } } });
  write(join(module, "Room/R.txt"), { Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "展厅",
    ArtBranchConfig: [{ BranchId: 2, BranchSceneKey: "Gallery" }] } } });
  write(join(root, "Game/SceneTemplate/T.txt"), {
    Data: { value: { TemplateName: "Gallery" } },
    SceneTemplate: { value: { name: "Display case", components: [
      { __type: "Transform", localPosition: { x: 0, y: 0, z: 0 } },
      { __type: "UnityEngine.SpriteRenderer", size: { x: 1, y: 1 } },
      { Config: { SpriteTexture: { Key: "case", ReferenceType: 1021 } } },
    ] } },
  });
  write(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: {
    SceneTextureDatas: [{ Key: "case", Path: "Resources/Texture/SceneTexture/case", Ext: ".png" }],
  } } });
  const params = { root, assets, moduleKey: "展览", roomKey: "展厅", branchId: 2 };
  const sprite = join(resources, "Texture/SceneTexture/case.png");
  function encodePixel(red) {
    return Buffer.from(encodePng({ width: 1, height: 1, data: Uint8Array.of(red, 35, 89, 255) }));
  }
  async function repaint(red) {
    write(sprite, encodePixel(red));
    const r = await renderProjectRoom(params);
    assert.deepEqual(r.missing, []);
    assert.ok(r.rendered > 0);
    assert.deepEqual(r.lightCounts, {room:{global:0,local:0},sceneTemplate:{global:0,local:0}});
    const png = readFileSync(r.image);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 860]);
    return png;
  }
  const original = await repaint(50);
  assert.notDeepEqual(await repaint(200), original);
  assert.deepEqual(await repaint(50), original);
  const dlc = join(assets, "DLCUGCProject", "Another", "Project_Depersonal/Assets/Resources");
  const registry = join(root, "InternalConfigure.txt");
  const dlcSprite = join(dlc, "Texture/SceneTexture/case.png");
  write(dlcSprite, encodePixel(17));
  write(join(dlc, "Config/InternalConfigure.txt"), readFileSync(registry));
  assert.deepEqual(readFileSync((await renderProjectRoom(params)).image), original);
  rmSync(sprite);
  const broken = await renderProjectRoom(params);
  assert.equal(broken.rendered, 0);
  assert.ok(broken.missing.some(s => s.includes("case")));
  rmSync(registry);
  const fromDlc = readFileSync((await renderProjectRoom(params)).image);
  assert.notDeepEqual(fromDlc, original);
  write(dlcSprite, encodePixel(50));
  assert.deepEqual(readFileSync((await renderProjectRoom(params)).image), original);
  assert.equal((await renderProjectRoom({ ...params, branchId: 0 })).image, undefined);
});

test("edit frames use each object's sprite bounds before and after the batch", async t => {
  const {assets,project,write} = fixture(t);
  const root = join(project,"Config"), module = join(root,"GameModules/M"), roomFile = join(module,"Room/R.txt");
  write(join(module,"ModuleForm.txt"),{Module:{value:{ModuleKey:"M"}}});
  write(join(root,"InternalConfigure.txt"),{ResourceReferenceConfigure:{value:{SceneTextureDatas:[
    {Key:"box",Path:"Resources/Texture/box",Ext:".png"},
  ]}}});
  write(join(project,"Texture/box.png"),Buffer.from(encodePng({width:1,height:1,data:Uint8Array.of(60,90,210,255)})));
  const transform = x => ({__type:"Transform",localPosition:{x,y:0,z:0},
    localRotation:{x:0,y:0,z:0,w:1},localScale:{x:1,y:1,z:1}});
  const art = {name:"Sprite",components:[transform(0),{__type:"UnityEngine.SpriteRenderer",size:{x:1,y:1}},
    {Config:{SpriteTexture:{Key:"box",ReferenceType:1021}}}]};
  const actor = x => ({name:"Box",_ES3Ref:"90",components:[transform(x)],children:[art]});
  const record = children => ({Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"R"}},Design:{value:{name:"Root",components:[transform(0)],children}}});
  const original = JSON.stringify(record([actor(-4)]));
  const params = {root,assets,moduleKey:"M",roomKey:"R",branchId:0};
  const object = {ref:"90",name:"Box",before:true,after:true};
  const invisible = {ref:"91",name:"Trigger",before:false,after:true};
  write(roomFile,record([actor(4),{name:"Trigger",_ES3Ref:"91",components:[transform(0)]}]));
  const moved = await renderProjectRoom({...params,edits:{original,objects:[object,invisible]}});
  assert.equal(moved.image,(await renderProjectRoom(params)).image);
  assert.deepEqual(moved.unseen,[invisible]);
  function colors(file) {
    const data = readFileSync(file).toString("base64");
    const svg = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="860"><image width="1200" height="860" xlink:href="data:image/png;base64,${data}"/></svg>`);
    const bitmap = svg.render();
    try {
      const pixels = bitmap.pixels, ranges = [[],[]];
      for (let i=0;i<pixels.length;i+=4) {
        const [r,g,b] = [pixels[i],pixels[i+1],pixels[i+2]];
        if (r===255 && g===86 && b===86) ranges[0].push(i/4%1200);
        if (r===72 && g===232 && b===121) ranges[1].push(i/4%1200);
      }
      return ranges;
    } finally { bitmap.free(); svg.free(); }
  }
  const [red,green] = colors(moved.editImage);
  assert.ok(red.length && Math.max(...red)<200);
  assert.ok(green.length && Math.min(...green)>1000);
  assert.deepEqual(colors(moved.image),[[],[]]);
  write(roomFile,record([]));
  const removed = await renderProjectRoom({...params,edits:{original,objects:[{...object,after:false}]}});
  assert.equal(removed.rendered,0);
  const [lastRed,lastGreen] = colors(removed.editImage);
  assert.ok(lastRed.length); assert.equal(lastGreen.length,0);
  write(roomFile,JSON.parse(original));
  const unchanged = await renderProjectRoom({...params,edits:{original,objects:[object]}});
  assert.equal(unchanged.editImage,undefined);
  assert.deepEqual(unchanged.unseen,[]);
});

test("the school gate linked from the area map renders without enabling its saved roots", {
  skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
}, async t => {
  const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
  const {project,write} = fixture(t);
  const file = "GameModules/MOWUGUIYIZHE/Room/XUEJIAODAMEN.txt", root = join(project,"Config");
  const original = readFileSync(officialFile(join(assets,file)));
  write(join(root,file),original);
  const result = await renderProjectRoom({assets,root,file,branchId:0});
  assert.ok(result.rendered > 0 && result.image);
  assert.deepEqual(result.missing,[]);
  assert.deepEqual(readFileSync(join(root,file)),original);
});

test("text-room preview uses its configured background even when scenery can render", async t => {
  const {assets, project, write} = fixture(t);
  const root = join(project, "Config"), module = join(root, "GameModules/M"), file = join(module, "Room/R.txt");
  const pixel = Buffer.from(encodePng({ width: 1, height: 1, data: Uint8Array.of(177, 90, 31, 255) }));
  write(join(module, "ModuleForm.txt"), { Module: { value: { ModuleKey: "M" } } });
  write(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: { ResourceMap: {
    1013: [{ Key: "shore", Path: "Resources/Texture/shore", Ext: ".png" }],
    1021: [{ Key: "prop", Path: "Resources/Texture/prop", Ext: ".png" }],
  } } } });
  write(join(project, "Texture/shore.png"), pixel);
  write(join(project, "Texture/prop.png"), pixel);
  const room = { Room: { value: { __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "R",
    ResTrigger: { DefaultRoomCover: { Key: "shore", ReferenceType: 1013 } } } },
    Art: { value: { name: "Prop", components: [
      { __type: "Transform", localPosition: { x: 0, y: 0, z: 0 } },
      { __type: "UnityEngine.SpriteRenderer", size: { x: 1, y: 1 } },
      { Config: { SpriteTexture: { Key: "prop", ReferenceType: 1021 } } },
    ] } },
  };
  write(file, room);
  const args = { assets, root, moduleKey: "M", roomKey: "R", branchId: 0 };
  const result = await renderProjectRoom(args);
  assert.equal(result.previewKind, "text-background");
  assert.deepEqual(result.previewSource, { type: 1013, key: "shore", source: "project" });
  assert.deepEqual(readFileSync(result.image), pixel);
  assert.equal(result.editImage, undefined);
  write(file, { ...room, Room: { value: { ...room.Room.value,
    ResTrigger: { DefaultRoomCover: { Key: "missing", ReferenceType: 1013 } } } } });
  const unavailable = await renderProjectRoom(args);
  assert.equal(unavailable.previewKind, "text-background");
  assert.equal(unavailable.image, undefined);
  assert.deepEqual(unavailable.missing, ["1013:missing"]);
});

test("area-map preview draws a fixed canvas and preserves the original background and offscreen coordinates", async t => {
  const {assets, project, write} = fixture(t);
  const root = join(project, "Config"), module = join(root, "GameModules/M");
  const pixel = Buffer.from(encodePng({ width: 1, height: 1, data: Uint8Array.of(19, 233, 51, 255) }));
  write(join(module, "ModuleForm.txt"), { Module: { value: { ModuleKey: "M" } } });
  write(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: { ResourceMap: {
    1020: [{ Key: "map", Path: "Resources/Texture/map", Ext: ".png" }],
  } } } });
  write(join(project, "Texture/map.png"), pixel);
  const point = (key, x, y) => ({ __type: "MOD_Data_MapNode,Assembly-CSharp", Key: key, NodeName: { InputText: key },
    TarUIPos: { x, y }, UseCustomPoint: true });
  write(join(module, "Room/R.txt"), {
    Room: { value: { __type: "MapRoomConfig,Assembly-CSharp", RoomKey: "R", MapBgTrigger: { DefaultMapBg: { Key: "map", ReferenceType: 1020 } } } },
    Design: { value: { name: "Map", children: [
      { name: "North", components: [point("north", 0, 62)] }, { name:"South", components:[point("south",-101,-55)] },
      { name: "Center", components: [point("center", 0, 0)] }, { name: "Outside", components: [point("outside", 640, 180)] },
      { name: "Stacked", components: [point("also at center",0,0)] },
    ] } },
  });
  const result = await renderProjectRoom({ assets, root, moduleKey: "M", roomKey: "R", branchId: 0 });
  assert.equal(result.previewKind, "area-map");
  assert.deepEqual(result.previewSource, { type: 1020, key: "map", source: "project" });
  assert.deepEqual(readFileSync(join(project, "Texture/map.png")), pixel);
  const png = readFileSync(result.image);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [640,360]);
  const { rasterPixels } = await import("../tools/preview-raster.ts");
  const data = await rasterPixels(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="640" height="360"><image width="640" height="360" xlink:href="data:image/png;base64,${png.toString("base64")}"/></svg>`);
  const sample = (x,y) => Array.from(data.slice(4*(y*640+x),4*(y*640+x+1)));
  assert.deepEqual(sample(10,10), [19,233,51,255]);
  assert.notDeepEqual(sample(320,180), sample(10,10));
  // The legacy test room has two pins 62px apart. Both labels must fit.
  assert.notDeepEqual(sample(320,85), sample(10,10));
  assert.deepEqual(result.mapPreview.canvas, { width: 640, height: 360 });
  assert.deepEqual(result.mapPreview.points.map(point => [point.key, point.previewPosition]), [
    ["north", { leftPercent: 50, topPercent: 118/3.6, inside: true }],
    ["south", { leftPercent: 219/6.4, topPercent: 235/3.6, inside: true }],
    ["center", { leftPercent: 50, topPercent: 50, inside: true }],
    ["outside", { leftPercent: 150, topPercent: 0, inside: false }],
    ["also at center", { leftPercent: 50, topPercent: 50, inside: true }],
  ]);
});

test("area maps use common and selected branches, preserving automatic, manual and overlapping places", async t => {
  const { assets, project, write } = fixture(t);
  const root = join(project, "Config"), file = "GameModules/Port/Room/Map.txt";
  const transform = (id, x = 0, y = 0) => ({ __type: "Transform", _ES3Ref: id, localPosition: {x,y,z:0},
    localRotation: {x:0,y:0,z:0,w:1}, localScale: {x:1,y:1,z:1} });
  const place = (id, Key, custom = false) => ({ name:Key, components:[transform(id,.25,-.5), {
    __type:"MOD_Data_MapNode,Project.Scripts.Runtime", Key, NodeName:{InputText:Key}, DisplayChecks:[{}],
    TarUIPos:{x:125,y:-50}, UseCustomPoint:custom,
  }] });
  const background = { ReferenceType:1020, Key:"map" }, alternate = { ReferenceType:1020, Key:"night" };
  const room = { __type:"MapRoomConfig,Assembly-CSharp", RoomKey:"Map", MapBgRes:background };
  const record = {Room:{value:room}, Design:{value:{name:"Root", active:false, components:[transform("0"),
    {__type:"MapRoomDesignRoot,Assembly-CSharp", Branchs:[{_ES3Ref:"1"},{_ES3Ref:"2"}], BranchDatas:[{Index:7,Node:{_ES3Ref:"3"}}]}],
    children:[
      {name:"Common",components:[transform("4",1)],children:[place("5","Market"),{...place("6","Off"),active:false}]},
      {name:"Day",components:[transform("1")],children:[place("7","School")]},
      {name:"Night",active:false,components:[transform("2")],children:[place("8","Pier",true)]},
      {name:"Empty",components:[transform("3")]},
    ]}}};
  const { sceneObjects } = await import("../tools/scene-objects.mjs");
  const { transferBranches, transferNodes, transferStacks, areaPoint, areaBackground } = await import("../tools/transfer-map-layout.mjs");
  assert.deepEqual(transferBranches(record).map(b => b.BranchId), [0,1,7]);
  const { places,events } = transferNodes(sceneObjects(record,1), undefined, true);
  assert.equal(events.length, 0);
  assert.deepEqual(places.map(p => p.c.Key), ["Market","Off","Pier"]);
  assert.deepEqual(transferStacks(places,true).map(group => group.length), [3]);
  assert.deepEqual(areaPoint(places[2].object,places[2].c), {x:1.25,y:-.5});
  assert.equal(places[2].object.position.x, .25);
  write(join(root,"InternalConfigure.txt"), {ResourceReferenceConfigure:{value:{ResourceMap:{
    1020:[{Key:"map",Path:"Resources/Texture/map", Ext:".png"}],
  }}}});
  write(join(project,"Texture/map.png"), Buffer.from(encodePng({width:1,height:1,data:Uint8Array.of(20,30,40,255)})));
  write(join(root,file),record);
  const run = branchId => renderProjectRoom({assets,root,file,branchId});
  const night = await run(1);
  assert.equal(night.mapPreview.legacyBackground, true);
  assert.ok(night.image);
  assert.deepEqual(night.mapPreview.points.map(p => [p.key,p.coordinates]), [
    ["Market",{x:125,y:-50}],["Pier",{x:125,y:-50}],
  ]);
  assert.deepEqual((await run(0)).mapPreview.points.map(p => [p.key,p.coordinates]), [
    ["Market",{x:125,y:-50}],["School",{x:25,y:-50}],
  ]);
  assert.deepEqual((await run(7)).mapPreview.points.map(p => p.key), ["Market"]);
  assert.deepEqual((await run(6)).missing, ["Map#6"]);
  assert.deepEqual(JSON.parse(readFileSync(join(root,file))),record);
  room.MapBgTrigger = { DefaultMapBg:background, TriggerDatas:[{RoomCoverRes:alternate}] };
  assert.equal(areaBackground(room), background);
  assert.equal(areaBackground(room,0), alternate);
  write(join(root,file),record);
  const current = await run(1);
  assert.equal(current.mapPreview.legacyBackground, undefined);
  assert.deepEqual(current.backgroundAlternatives,[{index:0,reference:{type:1020,key:"night"}}]);
});

test("transfer previews draw active layers and branch places on one canvas, including empty and stacked branches", async t => {
  const { assets, project, write } = fixture(t);
  const root = join(project, "Config"), file = "GameModules/Port/Room/Map.txt";
  const transform = (id, x = 0, y = 0) => ({ __type: "Transform", _ES3Ref: id, localPosition: {x,y,z:0},
    localRotation: {x:0,y:0,z:0,w:1}, localScale: {x:1,y:1,z:1} });
  const texture = (key, width, height, color) => {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) data.set(color, i);
    write(join(project, "Texture/" + key + ".png"), Buffer.from(encodePng({width, height, data})));
    return {Key: key, Path: "Resources/Texture/" + key, Ext: ".png"};
  };
  const paper = [23,82,99,255], pin = [243,80,18,255];
  write(join(root, "InternalConfigure.txt"), {ResourceReferenceConfigure: {value: {ResourceMap: {
    1020: [texture("chart", 800,400,paper)], 1012: [texture("dock",49,40,pin)],
  }}}});
  const layer = { name:"Map", components: [transform("11"), {__type:"UnityEngine.SpriteRenderer"},
    {Config:{SpriteTexture:{ReferenceType:1020,Key:"chart"}}}] };
  const place = (id, key, icon = "") => ({name:key, components:[transform(id, 1, 1), {
    __type:"MOD_Data_TransferMapNode,Assembly-CSharp", Key:key, NodeName:{InputText:key},
    DisplayChecks:[{}], NodeReference:{ReferenceType:icon ? 1012 : 0, Key:icon},
  }]});
  const record = {
    Room:{value:{__type:"TransferMapConfig,Assembly-CSharp", ModuleKey:"Port", RoomKey:"Map"}},
    Art:{value:{name:"ArtRoot", active:false, components:[transform("10")], children:[layer]}},
    Design:{value:{name:"DesignRoot", active:false, components:[transform("1"),
      {__type:"MapRoomDesignRoot,Assembly-CSharp", BranchDatas:[{Index:2,Node:{_ES3Ref:"2"}},{Index:7,Node:{_ES3Ref:"7"}}]}],
      children:[{name:"Empty",components:[transform("2")]},
        {name:"Harbor",components:[transform("7",1)], children:[place("8","Pier","dock"),place("9","Pier2")]}]}},
  };
  const run = branchId => renderProjectRoom({assets, root, file, branchId});
  write(join(root,file), record);
  const result = await run(7);
  assert.equal(result.previewKind, "transfer-map");
  assert.deepEqual(result.missing, []);
  assert.equal(result.rendered, 1);
  assert.equal(result.lightCounts, undefined);
  const {canvas, points} = result.mapPreview;
  assert.deepEqual(points.map(p=>p.key), ["Pier","Pier2"]);
  assert.deepEqual(points[0].coordinates, {x:2,y:1});
  assert.deepEqual(points[0].previewPosition, points[1].previewPosition);
  const {leftPercent,topPercent} = points[0].previewPosition;
  assert.ok(leftPercent > 50 && topPercent < 50);
  const { rasterPixels } = await import("../tools/preview-raster.ts");
  const data = readFileSync(result.image).toString("base64");
  const {width,height} = canvas;
  const pixels = await rasterPixels(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><image width="${width}" height="${height}" xlink:href="data:image/png;base64,${data}"/></svg>`);
  const pixel = (x,y) => Array.from(pixels.slice(4*(Math.round(y)*width+Math.round(x)),4*(Math.round(y)*width+Math.round(x)+1)));
  assert.deepEqual(pixel(width/2,height/2), paper);
  assert.deepEqual(pixel(width*leftPercent/100,height*topPercent/100), pin);
  const empty = await run(2);
  assert.ok(empty.image && empty.image !== result.image);
  assert.deepEqual(empty.mapPreview.points, []);
  assert.deepEqual((await run(8)).missing, ["Map#8"]);
  assert.deepEqual(JSON.parse(readFileSync(join(root,file))),record);

  record.Room.value.ArtBranchConfig = [{BranchId:7,BranchSceneKey:"Ocean"}];
  write(join(root,"Game/SceneTemplate/Ocean.txt"),{Data:{value:{TemplateName:"Ocean"}},
    SceneTemplate:{value:{name:"Ocean",components:[transform("15")],children:[layer]}}});
  record.Art.value.children = [];
  write(join(root,file), record);
  assert.equal((await run(7)).image, result.image);
  record.Design.value.children[1].children[0].components[1].NodeReference.Key = "lost";
  write(join(root,file), record);
  const missing = await run(7);
  assert.ok(missing.image && missing.image !== result.image);
  assert.match(missing.missing.join(" "), /lost/);
});

test("registered room PNGs use the game's pivot unless the renderer sets a custom pivot", async t => {
  const { assets, project, write } = fixture(t);
  const root = join(project, "Config"), module = join(root, "GameModules/M");
  write(join(module, "ModuleForm.txt"), { Module: { value: { ModuleKey: "M" } } });
  const entry = { Key: "pixel", Path: "Resources/Texture/SceneTexture/pixel", Ext: ".png" };
  write(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: {
    ResourceMap: { 1018: [entry], 1021: [entry], 1004: [entry] },
  } } });
  write(join(project, "Texture/SceneTexture/pixel.png"), Buffer.from(encodePng({
    // A 64 px scene texture is one world unit, matching the other fixture sprites.
    width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(255),
  })));
  function sprite(x, type, pivotY) {
    return { name: String(x), components: [
      { __type: "Transform", localPosition: { x, y: 0, z: 0 },
        localRotation: { x: 0, y: 0, z: 0, w: 1 }, localScale: { x: 1, y: 1, z: 1 } },
      { __type: "UnityEngine.SpriteRenderer", size: { x: 1, y: 1 } },
      { Config: { SpriteTexture: { Key: "pixel", ReferenceType: type },
        IsCustomPivot: pivotY !== undefined, SpritePivot: { x: 0.5, y: pivotY ?? 0 } } },
    ] };
  }
  async function render(type, pivotY) {
    write(join(module, "Room/R.txt"), { Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "R" } },
      Art: { value: { name: "Room", children: [sprite(-1, 1021, 0.5), sprite(1, type, pivotY)] } } });
    const result = await renderProjectRoom({ assets, root, moduleKey: "M", roomKey: "R", branchId: 0 });
    assert.equal(result.rendered, 2);
    assert.deepEqual(result.missing, []);
    return result.image;
  }
  const center = await render(1021, 0.5), bottom = await render(1021, 0);
  assert.notEqual(center, bottom);
  assert.equal(await render(1021), center);
  assert.equal(await render(1018), bottom);
  assert.equal(await render(1004), center);
  assert.equal(await render(1018, 0.5), center);
});

test("room NPCs use the selected prefab or configured idle, preserve its shadow and respect visibility", {
  skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
}, async t => {
  const { assets: scratch, write } = fixture(t);
  const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
  const models = npcModelResolver(assets, [assets], new Map());
  t.after(() => models.close());
  const file = join(scratch, "Room.txt");
  const choice = { file, root: scratch, branch: 0, template: false };
  function layout(fields) {
    write(file, { Design: { value: { name: "Actor", components: [
      { __type: "Transform" }, { __type: "MOD_Data_Npc,Assembly-CSharp", OriginDir: 1, ...fields },
    ] } } });
    return roomLayers(scratch, choice, models);
  }
  const model = { ModelRes: { Key: "Model_NPC_121" } };
  for (const fields of [model, { ...model, OverrideModelName: "Model_NPC_129" }]) {
    const { layers, missing } = layout(fields);
    assert.deepEqual(missing, []);
    assert.equal(layers.length, 2);
    const jobs = layers.map(layer => ({ key: layer.key, scene: layer.sceneSprite, target: { preview: null } }));
    await fillGamePreviews(assets, jobs, missing, true);
    assert.deepEqual(missing, []);
    assert.deepEqual(jobs.map(j => j.target.preview?.sprite), ["text_player_shadow",
      fields.OverrideModelName ? "Shangbannv_Idle_1_300" : "Wensente_Idle_1_300"]);
  }
  assert.deepEqual(layout({ ...model, IsHideCreate: true }), { layers: [], missing: [] });
  const unknown = layout({ ModelRes: { Key: "__missing_role_model__" } });
  assert.equal(unknown.layers.length, 0);
  assert.ok(unknown.missing.some(s => s.includes("__missing_role_model__")));
});

test("installed sprite pixels include cropped and compressed art and skip ambiguous names", {
  skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
}, async () => {
  // PNG hashes from Steam build 21475384. The two idle frames and the non-zero
  // atlas rectangle were compared with the original rendered pixels independently.
  const wanted = new Map([
    ["Youqianlaotai_Idle_1_300", "63075d27138ec9690f6674efbcce698f5fb1d9eb16e0ea1871af572fd05e6fc5"],
    ["Hongshifuren_Idle_1_300", "94d3529744286c7783283c2d0b4e00ff770c87f60f95d544945aa7080b0e0e93"],
    ["Flash_08_color2 12", "6ed600b88f9901f3cc380fb5daa480bda6f06c8c33076ff5f9fa3d2e6b039373"],
    ["01 10", null], ["__missing_sprite__", null],
  ]);
  const jobs = Array.from(wanted.keys(), key => ({ key, target: { preview: null } }));
  const unreadable = [];
  await fillGamePreviews(process.env.DEPERSONALIZATION_STREAMING_ASSETS, jobs, unreadable);
  assert.deepEqual(unreadable, []);
  for (const {key, target} of jobs) {
    const hash = target.preview && createHash("sha256").update(readFileSync(target.preview.image)).digest("hex");
    assert.equal(hash, wanted.get(key), key);
  }
});

test(
  "scene sprites use registered paths, serialized ES3 IDs, then unique names",
  {
    skip: !process.env.DEPERSONALIZATION_STREAMING_ASSETS,
  },
  async () => {
    const requests = [
      { key: "chandelier_1", scene: { resourceKey: "chandelier_1" }, expected: "chandelier_1" },
      {
        key: "luxury_table_5",
        scene: { resourceKey: "luxury_table_5" },
        expected: "luxury_table_5",
      },
      {
        key: "bookshelf_1",
        scene: { resourceKey: "bookshelf_1", spriteRef: "3793045889970964279" },
        expected: "bookshelf_1",
      },
      { key: "same node name", scene: { spriteRef: "3793045889970964279" }, expected: "tape_1" },
      { key: "same node name", scene: { spriteRef: "6333402199046670309" }, expected: "tape_2" },
      {
        key: "chandelier_1",
        scene: { resourceType: 1004, resourceKey: "chandelier_1", spriteRef: "6333402199046670309" },
        expected: "tape_2",
      },
      {
        key: "unused alias",
        scene: { resourceKey: "unused alias", spriteRef: "6333402199046670309" },
        expected: "tape_2",
      },
      { key: "tape_1", scene: {}, expected: "tape_1" },
      { key: "bookshelf_1", scene: {}, expected: null },
      { key: "no such object", scene: { spriteRef: "-1" }, expected: null },
    ];
    const jobs = requests.map((request) => ({ ...request, target: { preview: null } }));
    const errors = [];
    await fillGamePreviews(process.env.DEPERSONALIZATION_STREAMING_ASSETS, jobs, errors, true);
    assert.deepEqual(errors, []);
    // Unity file-local IDs change across builds. Resolve each ID in this installation.
    const archive = openUnityArchive(dirname(process.env.DEPERSONALIZATION_STREAMING_ASSETS));
    const identities = new Map();
    try {
      for (const { target, expected } of jobs) {
        const preview = target.preview;
        if (!expected) {
          assert.equal(preview, null);
          continue;
        }
        assert.equal(preview?.sprite, expected);
        assert.match(preview.pathId, /^-?[1-9]\d*$/);
        const file = basename(preview.source);
        const info = archive.index(file).byId.get(BigInt(preview.pathId));
        assert.equal(info?.classId, unity.ClassID.Sprite);
        const sprite = archive.object(file, info);
        assert.equal(sprite.readAlignedString(), expected);
        const identity = [file, preview.pathId, preview.image];
        if (identities.has(expected)) assert.deepEqual(identity, identities.get(expected));
        identities.set(expected, identity);
        const png = readFileSync(preview.image);
        assert.equal(png.toString("ascii", 1, 4), "PNG");
        assert.ok(target.geometry.width > 0 && target.geometry.height > 0);
        assert.equal(png.readUInt32BE(16), target.geometry.width);
        assert.equal(png.readUInt32BE(20), target.geometry.height);
      }
      assert.equal(identities.size, 5);
    } finally {
      archive.close();
    }
  },
);
