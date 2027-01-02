import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { hotfixFixture } from "../../scripts/hotfix-fixture.mjs";

const root = resolve(import.meta.dirname, "../..");
const repoConfig = JSON.parse(readFileSync(join(root, "mod-repo.json"), "utf8"));
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, {
  moduleCache: false,
  fsCache: false,
  alias: { typebox: require.resolve("typebox") },
});

const files = [
  "try-set-game-dir", "set-game-dir", "check-game-paths", "runtime-check",
  "runtime-install", "inspect-game-data", "inspect-game-api", "inspect-game-code", "find-game-asset", "preview-mod-room", "copy-room-to-mod", "edit-mod-room",
];

async function loadTool(file) {
  let tool;
  const module = await jiti.import(join(root, ".pi", "extensions", file + ".ts"));
  module.default({ registerTool: (definition) => { tool = definition; } });
  return tool;
}

function fixture(t, install = true, platform = process.platform === "darwin" ? "mac" : "windows") {
  const cwd = mkdtempSync(join(tmpdir(), "depersonal-native-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const steamapps = join(cwd, "steamapps");
  const gameDir = join(steamapps, "common", "Depersonalization");
  const dataDir = platform === "mac"
    ? join(gameDir, "Depersonalization.app", "Contents", "Resources", "Data")
    : join(gameDir, "Depersonalization-Release_Data");
  const assets = join(dataDir, "StreamingAssets");
  const modInstallDir = join(assets, "ExtraUGCProject");
  const marker = join(dataDir, "Managed", "Assembly-CSharp.dll");
  const workshopDir = join(steamapps, "workshop", "content", "1477070");
  const workshopManifest = join(steamapps, "workshop", "appworkshop_1477070.acf");
  const stateFile = join(cwd, ".gamer-agent.local.json");
  const put = (file, value = "") => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value);
  };
  const config = {
    ...repoConfig,
    game: { ...repoConfig.game, installDirHint: { windows: gameDir, mac: gameDir } },
  };
  put(join(cwd, "mod-repo.json"), JSON.stringify(config));
  if (install) {
    put(marker);
    put(join(gameDir, platform === "mac" ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"));
    put(join(assets, "Game", "Charator", "1.txt"), '{"Data":{"value":{"CharacterId":1,"Name":"原版角色","HeadIconReferenece":{"Key":"sample_head"}}}}');
    put(join(assets, "Game", "Charator", "2.txt"), '{"Data":{"value":{"CharacterId":2,"Name":"无效转义\\“对白"}}}');
    put(join(assets, "InternalConfigure.txt"), '{"ResourceReferenceConfigure":{"value":{"HeadIconResUnitDatas":[{"Key":"sample_head"}]}}}');
    put(join(assets, "GameModules", "SAMPLE", "ModuleForm.txt"), '{"ModuleRecord":{}}');
    put(join(modInstallDir, "200", "Project_Depersonal", "Assets", "Resources", "Config", "GameModules", "SAMPLE", "ModuleForm.txt"), '{"ModuleRecord":{}}');
    put(join(steamapps, "appmanifest_1477070.acf"), '"AppState" { "appid" "1477070" "installdir" "Depersonalization" "buildid" "21475384" }');
  }
  return { cwd, gameDir, assets, marker, put, config, stateFile, modInstallDir, workshopDir, workshopManifest };
}

async function call(file, f, args = {}) {
  const tool = await loadTool(file);
  return tool.execute("test", args, undefined, undefined, { cwd: f.cwd });
}

test("installed config hotfix merges records, modules and searches without changing the installation", async t => {
  const f = fixture(t);
  f.put(f.stateFile, JSON.stringify({ gameDir: f.gameDir }));
  const { root, statePath, configRoot } = hotfixFixture(t, f.assets);
  const state = { launcherContract: 2, platform: "pc", appVersion: "4.0.2", branch: "release", buildId: 611, codeAssetBuildId: 0 };
  const write = changes => f.put(statePath, JSON.stringify({ ...state, ...changes }));
  f.put(join(configRoot, "Game/Charator/1.txt"), '{"Data":{"Key":"updated_head"}}');
  f.put(join(configRoot, "Game/Charator/3.txt"), '{"Data":{"Key":"new_head"}}');
  f.put(join(configRoot, "Game/New.txt"), '{"Data":{"Key":"standalone"}}');
  f.put(join(configRoot, "GameModules/SAMPLE/ModuleForm.txt"), "{}");
  f.put(join(configRoot, "GameModules/NEW/ModuleForm.txt"), "{}");
  f.put(join(configRoot, "ExtraUGCProject/not-official/Project_Depersonal/Assets/Resources/Config/GameModules/LIE/ModuleForm.txt"), "{}");
  const tool = await loadTool("inspect-game-data");
  const read = (action, args = {}) => tool.execute("test", { action, ...args }, undefined, undefined, { cwd: f.cwd });
  const key = { table: "Charator", id: "1" };
  const record = async () => (await read("record", key)).content[0].text;
  assert.match(await record(), /sample_head/);
  write({});
  assert.match(await record(), /updated_head/);
  assert.match((await call("check-game-paths", f)).content[0].text, /config #611/);
  assert.deepEqual((await read("ids", { table: key.table })).details.entries, ["1.txt", "2.txt", "3.txt"]);
  assert.deepEqual((await read("resources", key)).details.entries, ["updated_head"]);
  assert.match((await read("record", { table: "New.txt" })).content[0].text, /standalone/);
  assert.match((await read("search", { query: "new_head" })).content[0].text, /Config: #611/);
  assert.equal((await read("search", { query: "sample_head" })).details.shown, 0);
  const samples = (await read("samples")).details.entries;
  assert.equal(samples.length, 3);
  assert.ok(samples.includes("GameModules/NEW/ModuleForm.txt"));
  assert.ok(samples.some(path => path.startsWith("ExtraUGCProject/200/")));
  for (const stale of [{ appVersion: "4.0.1" }, { platform: "ios" }, { buildId: 0 }, { launcherContract: 99 }]) {
    write(stale);
    assert.match(await record(), /sample_head/);
  }
  write({});
  f.put(join(root, "ConfigUpdate/config_state.json"), JSON.stringify({ ...state, buildId: 600 }));
  assert.match(await record(), /updated_head/);
  assert.match(await record(), /Config: #600/);
  assert.match((await call("check-game-paths", f)).content[0].text, /WARN: Could not verify/);
  f.put(join(root, "ConfigUpdate/config_state.json"), JSON.stringify({ ...state, buildId: 0 }));
  assert.match(await record(), /sample_head/);
  f.put(join(root, "ConfigUpdate/config_state.json"), "{");
  assert.match(await record(), /Config: #611/);
  f.put(join(root, "ConfigUpdate/config_state.json"), JSON.stringify(state));
  assert.match(await record(), /updated_head/);
  write({ appVersion: "4.0.1" });
  assert.match(await record(), /Config: #611/);
  assert.match((await call("check-game-paths", f)).content[0].text, /WARN: Could not verify/);
  rmSync(statePath);
  assert.match(await record(), /Config: #611/);
  f.put(join(root, "ConfigUpdate/config_state.json"), JSON.stringify({ ...state, appVersion: "4.0.1" }));
  assert.match(await record(), /sample_head/);
  f.put(statePath, "{");
  assert.match(await record(), /sample_head/);
  assert.deepEqual(JSON.parse(readFileSync(f.stateFile, "utf8")), { gameDir: f.gameDir });
});

test("registers every A1 tool and keeps the base path parameter names", async () => {
  const tools = await Promise.all(files.map(loadTool));
  assert.deepEqual(tools.map(({ name }) => name), [
    "try_set_game_dir", "set_game_dir", "check_game_paths", "check_runtime",
    "install_runtime", "inspect_game_data", "inspect_game_api", "inspect_game_code", "find_game_asset", "preview_mod_room", "copy_room_to_mod", "edit_mod_room",
  ]);
  assert.deepEqual(Object.keys(tools[0].parameters.properties), []);
  assert.deepEqual(Object.keys(tools[1].parameters.properties), ["path"]);
});

test("list bound rooms without the game, including duplicate keys and more than 20 records", async t => {
  const f = fixture(t, false);
  const parent = join(f.cwd, "your_mods", "Trip");
  const root = "Project_Depersonal/Assets/Resources/Config/GameModules/";
  const put = (file, data) => f.put(join(parent, root + file), JSON.stringify(data));
  const tool = await loadTool("find-game-asset");
  const args = {kind:"room", source:"mod"};
  const entries = [{type:"custom", customType:"mod", data:{modPath:parent}}];
  const run = (params = args, bound = entries) => tool.execute("list", params, undefined, undefined,
    {cwd:f.cwd, sessionManager:{getEntries:()=>bound}});
  await assert.rejects(run(args, []), /MOD_DIRECTORY_REQUIRED/);
  for (const invalid of [{kind:"item"}, {keywords:["大厅"]}, {roomId:"a".repeat(24)}, {installed:true}])
    await assert.rejects(run({...args,...invalid}), /INVALID_ROOM_LIST/);
  await assert.rejects(run({kind:"room"}), /INVALID_KEYWORDS/);
  put("A/ModuleForm.txt", {Module:{value:{ModuleKey:"甲"}}});
  put("A/Room/.txt", {Room:{value:{RoomKey:null}}});
  put("../Game/SceneTemplate/T.txt", {Data:{value:{TemplateName:"T"}}});
  f.put(join(parent, root+"../Game/Item/broken.txt"), "{");
  assert.deepEqual((await run()).structuredContent.rooms, []);
  const hall = {RoomKey:"大厅", Localization_RoomName:{InputText:"展厅"}};
  put("A/Room/DATING.txt", {Room:{value:hall}});
  const one = await run();
  assert.equal(one.structuredContent.rooms.length, 1);
  assert.deepEqual(one.structuredContent.rooms[0], {table:"Room",key:"大厅",name:"展厅",module:"甲",file:root+"A/Room/DATING.txt"});
  put("B/Room/DATING_txt", {Room:{value:{...hall,ModuleKey:"乙",__type:"TransferMapConfig,Project.Scripts.Runtime"}}});
  for (let n=0;n<23;n++) put("A/Room/R"+n+".txt", {Room:{value:{RoomKey:"R"+n,ModuleKey:"甲"}}});
  const all = await run();
  assert.equal(all.structuredContent.shown, 25);
  assert.equal(all.structuredContent.rooms.length, 25);
  assert.deepEqual(all.structuredContent.rooms.filter(r=>r.key==="大厅").map(r=>r.module), ["甲","乙"]);
  await t.test("only transfer maps carry the same marker as keyword results", () => {
    assert.deepEqual(all.structuredContent.rooms.filter(r=>r.transferMap).map(r=>r.file), [root+"B/Room/DATING_txt"]);
    assert.match(all.content[0].text, /"transferMap":true/);
  });
  await t.test("installed false also lists the bound project without a game", async () => {
    assert.deepEqual((await run({...args, installed:false})).structuredContent, all.structuredContent);
  });
  assert.match(all.content[0].text,/^PASS: Returned 25 rooms in the bound mod\./);
  assert.doesNotMatch(all.content[0].text,/roomId|snapshot|Narrow the keywords/i);
  f.put(join(parent, root+"B/Room/broken.txt"), "{");
  const partial = await run();
  assert.match(partial.content[0].text,/^PARTIAL:.*broken\.txt/s);
  assert.equal(partial.structuredContent.rooms.length,25);
});

test("room preview requires the bound project and returns no image link for a missing room", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const modDir = "your_mods/museum", parent = join(f.cwd, modDir);
  f.put(join(parent, "Project_Depersonal/Assets/Resources/Config/GameModules/M/ModuleForm.txt"),
    JSON.stringify({ Module: { value: { ModuleKey: "M" } } }));
  const tool = await loadTool("preview-mod-room");
  const run = entries => tool.execute("preview", { modDir, moduleKey: "M", roomKey: "Hall", branchId: 0 },
    undefined, undefined, { cwd: f.cwd, sessionManager: { getEntries: () => entries } });
  await assert.rejects(run([]), /MOD_DIRECTORY_REQUIRED/);
  const result = await run([{ type: "custom", customType: "mod", data: { modPath: parent } }]);
  assert.match(result.content[0].text, /^FAIL: No room preview was generated\./);
  assert.doesNotMatch(result.content[0].text, /!\[/);
  assert.equal(existsSync(join(parent, ".preview")), false);
});

test("room preview reports active lights per source and distinguishes a missing template", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const modDir = "your_mods/museum", parent = join(f.cwd, modDir);
  const resources = join(parent, "Project_Depersonal/Assets/Resources");
  const put = (file, data) => f.put(join(resources,"Config",file), JSON.stringify(data));
  const file = "GameModules/M/Room/R.txt";
  put("GameModules/M/ModuleForm.txt", {Module:{value:{ModuleKey:"M"}}});
  put("InternalConfigure.txt", {ResourceReferenceConfigure:{value:{SceneTextureDatas:[
    {Key:"floor",Path:"Resources/Texture/floor",Ext:".png"},
  ]}}});
  f.put(join(resources,"Texture/floor.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS14AAAAASUVORK5CYII=", "base64"));
  const tr = {__type:"Transform",localPosition:{x:0,y:0,z:0}};
  const lamp = type => ({__type:"UnityEngine.Rendering.Universal.Light2D,Unity",m_LightType:type,m_Intensity:1});
  put(file,{Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"R",
    ArtBranchConfig:[{BranchId:0,BranchSceneKey:"Gallery"}]}},
    Design:{value:{name:"floor",components:[tr,{__type:"UnityEngine.SpriteRenderer",size:{x:1,y:1}},
      {Config:{SpriteTexture:{Key:"floor",ReferenceType:1021}}},lamp(3)]}}});
  const preview = await loadTool("preview-mod-room");
  const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:parent}}]}};
  const run = () => preview.execute("preview",{modDir,file,branchId:0},undefined,undefined,ctx);
  const missing = await run();
  assert.match(missing.content[0].text,/Active lights: room 0 global, 1 local\. Scene template unavailable\./);
  assert.deepEqual(missing.structuredContent.lightCounts,{room:{global:0,local:1}});
  put("Game/SceneTemplate/T.txt",{Data:{value:{TemplateName:"Gallery"}},
    SceneTemplate:{value:{name:"Gallery",components:[tr,lamp(4)]}}});
  const result = await run();
  assert.match(result.content[0].text,/Active lights: room 0 global, 1 local\. Scene template 1 global, 0 local\./);
  assert.deepEqual(result.structuredContent.lightCounts,{room:{global:0,local:1},sceneTemplate:{global:1,local:0}});
  const textures = join(resources, "Texture"), outside = join(f.cwd, "outside");
  renameSync(textures, outside);
  symlinkSync(outside, textures, process.platform === "win32" ? "junction" : "dir");
  assert.equal((await run()).structuredContent.path, undefined);
});

test("preview and edit return text-room background bytes with the matching source", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const modDir = "your_mods/museum", parent = join(f.cwd, modDir);
  const resources = join(parent, "Project_Depersonal/Assets/Resources");
  const config = join(resources, "Config"), module = join(config, "GameModules/M");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS14AAAAASUVORK5CYII=", "base64");
  f.put(join(resources, "Texture/Shore.png"), png);
  f.put(join(config, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value: {
    ResourceMap: { 1013: [{ Key: "Shore", Path: "Resources/Texture/Shore", Ext: ".png" }] },
  } } }));
  f.put(join(module, "ModuleForm.txt"), JSON.stringify({ Module: { value: { ModuleKey: "M" } } }));
  f.put(join(module, "Room/Hall.txt"), JSON.stringify({ Room: { value: {
    __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "Hall", ModuleKey: "M",
    ResTrigger: { DefaultRoomCover: { ReferenceType: 1013, Key: "Shore" }, TriggerDatas: [] },
    Localization_RoomName: { InputText: "Hall" },
  } }, Design: { value: { name: "Root" } } }));
  const entries = [{ type: "custom", customType: "mod", data: { modPath: parent } }];
  const ctx = { cwd: f.cwd, sessionManager: { getEntries: () => entries } };
  const params = { modDir, moduleKey: "M", roomKey: "Hall", branchId: 0 };
  const preview = await loadTool("preview-mod-room");
  const edit = await loadTool("edit-mod-room");
  const file = "GameModules/YIYUAN/Room/ZOULANG.txt";
  const hall = JSON.parse(readFileSync(join(module, "Room/Hall.txt"), "utf8"));
  hall.Room.value.ModuleKey = "医院";
  hall.Room.value.RoomKey = "走廊";
  f.put(join(config, "GameModules/YIYUAN/ModuleForm.txt"), JSON.stringify({ Module: { value: { ModuleKey: "医院" } } }));
  f.put(join(config, file), JSON.stringify(hall));
  const byFile = input => preview.execute("preview", { modDir, branchId: 0, ...input }, undefined, undefined, ctx);
  for (const input of [{ file }, { ...params, file: "Project_Depersonal/Assets/Resources/Config/" + file }]) {
    const { structuredContent: result } = await byFile(input);
    assert.equal(result.lightCounts, undefined);
    assert.equal(result.moduleKey, "医院");
    assert.equal(result.roomKey, "走廊");
    assert.equal(result.path, modDir + "/.preview/rooms/医院/走廊-0.png");
    assert.deepEqual(Buffer.from(result.preview.data, "base64"), png);
  }
  for (const invalid of ["../" + file, "GameModules/M/Room/missing.txt", ""]) {
    await assert.rejects(byFile({ ...params, file: invalid }), /INVALID_ROOM_FILE/);
  }
  await assert.rejects(byFile({ moduleKey: "M" }), /INVALID_ROOM/);
  assert.deepEqual(preview.parameters.required, ["modDir", "branchId"]);
  const editByFile = input => edit.execute("edit", { modDir, ...input }, undefined, undefined, ctx);
  const title = ["Room", "value", "Localization_RoomName", "InputText"];
  const operations = [{ op: "set", path: title, value: "医院走廊" }];
  const untouched = readFileSync(join(module, "Room/Hall.txt"));
  const indexed = "Project_Depersonal/Assets/Resources/Config/" + file;
  // An unrelated audio directory must not be visited for a room read, save or its preview.
  const linkType = process.platform === "win32" ? "junction" : "dir";
  const voice = join(resources, "Voice");
  mkdirSync(voice);
  symlinkSync(module, join(voice, "unrelated"), linkType);
  const read = await editByFile({ file, path: title });
  assert.equal(read.structuredContent.value, "Hall");
  for (const invalid of ["../" + file, file.replace("ZOULANG", "zoulang"), "GameModules/M/Room/missing.txt", "", "GameModules/M/ModuleForm.txt"]) {
    await assert.rejects(editByFile({ ...params, file: invalid, operations }), /INVALID_ROOM_FILE/);
  }
  await assert.rejects(editByFile({ roomKey: "Hall" }), /INVALID_ROOM/);
  const saved = await editByFile({ ...params, file: indexed, operations });
  assert.deepEqual(saved.structuredContent.errors, []);
  assert.equal(saved.structuredContent.file, modDir + "/" + indexed);
  assert.equal(saved.structuredContent.path, modDir + "/.preview/rooms/医院/走廊-0.png");
  assert.equal((await editByFile({ file, path: title })).structuredContent.value, "医院走廊");
  const alias = join(config, "GameModules/Alias");
  symlinkSync(module, alias, linkType);
  await assert.rejects(editByFile({ file: "GameModules/Alias/Room/Hall.txt", operations }), /Link or special file/);
  assert.deepEqual(readFileSync(join(module, "Room/Hall.txt")), untouched);
  rmSync(alias);
  rmSync(join(voice, "unrelated"));
  assert.deepEqual(edit.parameters.required, ["modDir"]);
  for (const field of ["file", "moduleKey", "roomKey"]) {
    assert.deepEqual(edit.parameters.properties[field], preview.parameters.properties[field]);
  }
  const edited = await edit.execute("edit", { ...params, operations: [
    { op: "set", path: ["Room", "value", "Localization_RoomName", "InputText"], value: "Updated Hall" },
  ] }, undefined, undefined, ctx);
  assert.deepEqual(edited.structuredContent.errors, []);
  for (const result of [await preview.execute("preview", params, undefined, undefined, ctx), edited]) {
    assert.equal(result.structuredContent.previewKind, "text-background");
    assert.deepEqual(result.structuredContent.previewSource, { key: "Shore", type: 1013, source: "project" });
    assert.deepEqual(Buffer.from(result.structuredContent.preview.data, "base64"), png);
    assert.deepEqual(readFileSync(join(f.cwd, result.structuredContent.path)), png);
    assert.doesNotMatch(result.structuredContent.text, /panorama/i);
  }
});

test("check_es3_file reads one bound configuration or candidate and rejects paths outside it", async t => {
  const f = fixture(t, false);
  const modDir = "your_mods/night_garden", parent = join(f.cwd, modDir);
  const file = "GameModules/NightGarden/Room/Garden.txt";
  const installed = join(parent, "Project_Depersonal/Assets/Resources/Config", file);
  const candidate = ".preview/candidate.txt";
  const clean = '{"Room":{"value":{"RoomKey":"Garden"}},"Design":{"value":{"name":"Root"}}}';
  const broken = clean.replace('"name":"Root"', '"name":"Root","children":[{"components":[{"parent":{"_ES3Ref":"PA_PARENT"}}]}]');
  f.put(installed, clean);
  f.put(join(parent, candidate), broken);
  const other = join(parent, "Project_Depersonal/Assets/Resources/Config/GameModules/NightGarden/Room/Other.txt");
  f.put(other, '{"Design":');
  const entries = [{ type: "custom", customType: "mod", data: { modPath: parent } }];
  const tool = await loadTool("check-es3-file");
  assert.equal(tool.name, "check_es3_file");
  const run = (args = {}, binding = entries) => tool.execute("check", { modDir, file, ...args }, undefined, undefined,
    { cwd: f.cwd, sessionManager: { getEntries: () => binding } });

  const registry = join(parent, "Project_Depersonal/Assets/Resources/Config/InternalConfigure.txt");
  f.put(registry, '{"ResourceReferenceConfigure":{"value":{"ResourceMap":{"1013":[],1020:[]}}}}');
  const rejectedKey = await run({file: "InternalConfigure.txt"});
  assert.match(rejectedKey.content[0].text, /^FAIL:[\s\S]*ResourceMap\[1013\].*FormatException/);
  f.put(registry, '{"ResourceReferenceConfigure":{"value":{"ResourceMap":{1013:[],1020:[]}}}}');
  assert.equal((await run({file: "InternalConfigure.txt"})).details.ok, true);
  const saved = await run();
  assert.equal(saved.details.ok, true);
  const target = "Project_Depersonal/Assets/Resources/Config/" + file;
  assert.match(saved.content[0].text, /^PASS: Single-file ES3 checks passed\.\n/);
  assert.ok(saved.content[0].text.includes('<a href="../' + target + '">Garden.txt</a>'));
  assert.match(saved.content[0].text, /final chat reply.*Chinese display name.*Keep the link unchanged/);
  assert.ok(saved.content[0].text.endsWith("[中文名称](<" + modDir + "/" + target + ">)"));
  assert.doesNotMatch(rejectedKey.content[0].text, /Mod Page HTML|final chat reply/);
  f.put(join(parent, ".preview/valid.txt"), clean);
  assert.equal((await run({ candidate: ".preview/valid.txt" })).content[0].text, "PASS: Single-file ES3 checks passed.");
  const special = file.replace("NightGarden", "雨夜 & 100%");
  f.put(join(parent, "Project_Depersonal/Assets/Resources/Config", special), clean);
  const links = (await run({ file: special })).content[0].text;
  assert.ok(links.includes(encodeURIComponent("雨夜 & 100%") + "/Room/Garden.txt"));
  const rejected = await run({ candidate, file: file.replace("Garden.txt", "NewRoom.txt") });
  assert.equal(rejected.details.ok, false);
  assert.match(rejected.content[0].text, /NewRoom\.txt: Design\.value\.children\[0\]\.components\[0\]\.parent\._ES3Ref = "PA_PARENT"/);
  assert.equal(readFileSync(installed, "utf8"), clean);
  assert.equal(readFileSync(join(parent, candidate), "utf8"), broken);
  const partial = await run({ file: file.replace("Garden.txt", "Other.txt") });
  assert.equal(partial.details.partial, true);
  assert.doesNotMatch(partial.content[0].text, /Mod Page HTML|final chat reply/);
  assert.match(partial.content[0].text, /^PARTIAL: Some single-file ES3 checks could not run\./m);
  await assert.rejects(run({}, []), /MOD_DIRECTORY_REQUIRED/);
  await assert.rejects(run({ file: "../candidate.txt" }), /INVALID_ES3_PATH/);
  await assert.rejects(run({ candidate: "../outside.txt" }), /INVALID_ES3_PATH/);
  await assert.rejects(run({ candidate: installed }), /INVALID_ES3_PATH/);
  await assert.rejects(run({ candidate: ".preview/missing.txt" }), /ES3_FILE_READ_FAILED/);
  const outside = join(f.cwd, "outside");
  f.put(join(outside, "candidate.txt"), clean);
  symlinkSync(outside, join(parent, "external"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(run({ candidate: "external/candidate.txt" }), /INVALID_ES3_PATH/);
});

test("path checks are read-only and data stays available without code", async (t) => {
  const f = fixture(t);
  f.put(f.stateFile, JSON.stringify({ gameDir: f.gameDir, modInstallDir: f.workshopDir, runtime: { saved: true } }));
  const setup = await call("try-set-game-dir", f);
  assert.match(setup.content[0].text, /^PASS:.*discovered and recorded/);
  assert.ok(setup.content[0].text.includes("modInstallDir: " + f.modInstallDir));
  assert.equal(setup.details.modInstallDir, f.modInstallDir);
  const before = readFileSync(f.stateFile);
  const state = JSON.parse(before);
  assert.equal(state.modInstallDir, f.modInstallDir);
  assert.deepEqual(state.runtime, { saved: true });
  assert.equal(state.workshopDir, undefined);
  assert.equal((await call("try-set-game-dir", f)).details.wroteState, false);
  const check = () => call("check-game-paths", f);
  const checked = await check();
  assert.equal(checked.details.ok, true);
  assert.equal(checked.details.modInstallDir, f.modInstallDir);
  assert.ok(checked.content[0].text.includes("modInstallDir: " + f.modInstallDir));
  renameSync(f.marker, f.marker + ".bak");
  assert.equal((await check()).details.ok, true);
  assert.match((await call("inspect-game-data", f, { action: "tables" })).content[0].text, /^PASS:/);
  assert.match((await call("inspect-game-api", f, { action: "search" })).content[0].text, /^FAIL:.*\nNEXT:/);
  renameSync(join(f.assets, "Game"), join(f.assets, "Game.bak"));
  const missing = await check();
  assert.match(missing.content[0].text, /FAIL:.*StreamingAssets.*Game/s);
  renameSync(join(f.assets, "Game.bak"), join(f.assets, "Game"));
  assert.match(missing.content[0].text, /NEXT:.*try_set_game_dir/s);
  renameSync(f.marker + ".bak", f.marker);
  assert.equal((await check()).details.ok, true);
  assert.deepEqual(readFileSync(f.stateFile), before);
  const fallback = await call("set-game-dir", f, { path: "./incorrect" });
  assert.match(fallback.content[0].text, /^WARN:/);
  assert.equal(fallback.details.gameDir, state.gameDir);
  assert.equal(fallback.details.modInstallDir, f.modInstallDir);
  assert.ok(fallback.content[0].text.includes("modInstallDir: " + f.modInstallDir));
});

test("invalid modInstall is reported before game and Workshop path checks", async (t) => {
  const f = fixture(t, false);
  mkdirSync(f.workshopDir, { recursive: true });
  const configFile = join(f.cwd, "mod-repo.json");
  const check = await loadTool("check-game-paths");
  const ctx = { cwd: f.cwd };
  for (const modInstall of [
    undefined, null, {}, { path: "mods" },
    { relativeTo: "gameDir", path: "" }, { relativeTo: "gameDir", path: [] },
    { relativeTo: "gameDir", path: {} }, { relativeTo: "gameDir", path: { windows: 1, mac: " " } },
  ]) {
    f.put(configFile, JSON.stringify({ ...f.config, modInstall }));
    await assert.rejects(check.execute("test", { workshopDir: f.workshopDir }, undefined, undefined, ctx), /INVALID_WORKSPACE_CONFIG:.*modInstall/);
  }
  assert.equal(existsSync(f.stateFile), false);
});

test("a well-formed install path is checked against the actual game directory", async (t) => {
  const f = fixture(t);
  const configFile = join(f.cwd, "mod-repo.json");
  const setPath = (path) => f.put(configFile, JSON.stringify({ ...f.config, modInstall: { relativeTo: "gameDir", path } }));
  setPath("WrongDirectory");
  await assert.rejects(call("set-game-dir", f, { path: f.gameDir }), /INVALID_WORKSPACE_CONFIG:.*ExtraUGCProject/);
  assert.equal(existsSync(f.stateFile), false);
  const platform = process.platform === "darwin" ? "mac" : "windows";
  setPath(f.config.modInstall.path[platform]);
  assert.equal((await call("set-game-dir", f, { path: f.gameDir })).details.modInstallDir, f.modInstallDir);
});

test("snapshot search uses bundled readings even with a stale local table", async t => {
  const f = fixture(t,false);
  const old = process.env.DEPERSONAL_PINYIN_TABLE;
  t.after(() => {
    if (old === undefined) delete process.env.DEPERSONAL_PINYIN_TABLE;
    else process.env.DEPERSONAL_PINYIN_TABLE = old;
  });
  const table = join(f.cwd,"table.txt");
  process.env.DEPERSONAL_PINYIN_TABLE = table;
  f.put(table,"sha256=fixture\nbytes=1\ncharacters=2\nDONG:洞\nXI:悉\n");
  rmSync(join(f.cwd,"mod-repo.json"));
  const search = () => call("find-game-asset", f, {kind:"skill",keywords:["dongxi"]});
  const result = await search();
  assert.ok(result.structuredContent.candidates.some(hit=>hit.id===458488900 && hit.matchType==="pinyin"));
  f.put(table,"truncated");
  assert.ok((await search()).structuredContent.candidates.some(hit=>hit.id===458488900 && hit.matchType==="pinyin"));
});

test("snapshot default isolates installed records, including on misses and repeated switches", async t => {
  const f = fixture(t);
  const search = (keyword, installed) => call("find-game-asset", f, {
    kind:"skill", keywords:[keyword], ...(installed === undefined ? {} : {installed})
  });
  assert.equal((await search("458488900",true)).details.reason,"GAME_DIRECTORY_NOT_FOUND");
  await call("set-game-dir", f, {path:f.gameDir});
  f.put(join(f.assets,"Game/MonsterBattleSkill/458488900.txt"),JSON.stringify({
    Data:{value:{Id:458488900,Name:{InputText:"InstalledOnlySkill"}}}
  }));
  for (const installed of [undefined,true,false,true,undefined]) {
    const result = await search("458488900",installed);
    assert.equal(result.structuredContent.candidates[0].name,installed ? "InstalledOnlySkill" : "洞悉");
    assert.equal(result.content[0].text.includes("NOTE: Snapshot"),!!installed === false);
  }
  f.put(join(f.assets,"Game/MonsterBattleSkill/987654321.txt"),JSON.stringify({
    Data:{value:{Id:987654321,Name:{InputText:"AnotherInstalledSkill"}}}
  }));
  assert.equal((await search("987654321")).structuredContent.shown,0);
  assert.equal((await search("987654321",true)).structuredContent.shown,1);
});

test("asset worker uses versioned candidates without an installation and keeps previews live-only", async t => {
  const f = fixture(t);
  const search = params => call("find-game-asset", f, params);
  const result = await search({kind:"skill",keywords:["458488900"]});
  assert.equal(result.details.ok, true);
  assert.match(result.content[0].text, /NOTE: Snapshot 27670744-cfg611-code621 only\. Installed files and DLC availability are unverified\./);
  const hit = result.structuredContent.candidates[0];
  assert.equal(hit.name,"洞悉");
  assert.equal(hit.table,"MonsterBattleSkill");
  assert.match(hit.source,/^DLCUGCProject\/MDJX\//);
  const room = await search({kind:"room",keywords:["HYYQZ_01"]});
  assert.doesNotMatch(room.content[0].text, /Inspect a candidate with its roomId/);
  const preview = await search({kind:"room",roomId:room.structuredContent.rooms[0].roomId});
  assert.equal(preview.details.reason,"GAME_DIRECTORY_NOT_FOUND");
  assert.equal(existsSync(f.stateFile), false);
});

test("inspection requires a recorded game directory", async (t) => {
  const f = fixture(t);
  for (const name of ["inspect-game-data", "inspect-game-api"]) {
    const result = await call(name, f, { action: name === "inspect-game-api" ? "search" : "tables" });
    assert.match(result.content[0].text, /^FAIL:.*\nNEXT:.*try_set_game_dir/);
    assert.equal(result.details.ok, false);
  }
  assert.equal(existsSync(f.stateFile), false);
});

test("runtime tools prefer the bundled runtime and never build or change state", async t => {
  const f = fixture(t, false);
  const saved = process.env.PI_DESKTOP_DOTNET;
  t.after(() => { if (saved === undefined) delete process.env.PI_DESKTOP_DOTNET; else process.env.PI_DESKTOP_DOTNET = saved; });
  const exe = join(f.cwd, "bundled", process.platform === "win32" ? "dotnet.exe" : "dotnet");
  f.put(exe, "");
  process.env.PI_DESKTOP_DOTNET = exe;
  f.put(f.stateFile, JSON.stringify({ runtime: { dotnet: join(f.cwd, "untrusted") } }));
  const before = readFileSync(f.stateFile);
  const cp = require("node:child_process");
  const { syncBuiltinESMExports } = require("node:module");
  t.mock.method(cp, "execFileSync", (file, args) => {
    assert.deepEqual(args, ["--list-runtimes"]);
    return file === exe ? "Microsoft.NETCore.App 10.0.16 [bundled]" : "";
  });
  let broken = false;
  t.mock.method(cp, "execFile", (file, args, options, done) => {
    assert.equal(file, exe);
    assert.equal(args[0], join(root, "tools/api-probe/api-probe.dll"));
    done(null, broken ? "" : "TYPE  ApiProbe", "");
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  for (const name of ["runtime-check", "runtime-install"]) {
    const tool = await loadTool(name);
    const run = async cwd => (await tool.execute("test", {}, undefined, undefined, { cwd })).content[0].text;
    broken = false;
    assert.match(await run(root), /^PASS: .NET runtime 10\.0\.16/);
    assert.match(await run(f.cwd), /probe is missing or invalid/);
    broken = true;
    assert.match(await run(root), /probe could not start/);
  }
  const { resolveDotnet } = await import("./dotnet.ts");
  assert.equal(resolveDotnet(f.cwd), exe);
  rmSync(exe);
  assert.throws(() => resolveDotnet(f.cwd), /No compatible/);
  assert.deepEqual(readFileSync(f.stateFile), before);
});

test("Workshop tracks subscription and confirmed install independently", async (t) => {
  const f = fixture(t);
  const check = (itemId) => call("check-game-paths", f, { gameDir: f.gameDir, workshopItemId: itemId });
  let result = await check("100");
  assert.deepEqual([result.details.workshop.subscription, result.details.workshop.installation], ["unknown", "unknown"]);
  f.put(f.workshopManifest, '"AppWorkshop" { "appid" "1477070" "WorkshopItemsInstalled" { } "WorkshopItemDetails" { "100" { "subscribedby" "7" } } }');
  f.put(join(dirname(dirname(f.workshopDir)), "downloads", "1477070", "100", "asset"));
  result = await check("100");
  assert.deepEqual([result.details.workshop.subscription, result.details.workshop.installation], ["subscribed", "not-installed"]);
  f.put(f.workshopManifest, '"AppWorkshop" { "appid" "1477070" "WorkshopItemsInstalled" { "100" { "manifest" "18446744073709551615" } } "WorkshopItemDetails" { "100" { "subscribedby" "7" } } }');
  result = await check("100");
  assert.equal(result.details.workshop.installation, "unknown");
  f.put(join(f.workshopDir, "100", "asset"));
  result = await check("100");
  assert.deepEqual([result.details.workshop.subscription, result.details.workshop.installation], ["subscribed", "installed"]);
  assert.equal(result.details.workshop.manifest, "18446744073709551615");
  assert.equal(existsSync(f.stateFile), false);
  await assert.rejects(check("../100"), /INVALID_WORKSHOP_ITEM_ID:/);
});

test("a saved room in the bound mod is searchable past the read limit without a game", async t => {
  const f = fixture(t, false);
  const tool = await loadTool("inspect-game-data");
  const modPath = "your_mods/Port", file = "GameModules/Port/Room/Dock.txt";
  const name = "Project_Depersonal/Assets/Resources/Config/" + file;
  const ctx = { cwd: f.cwd, sessionManager: { getEntries: () => [{ type: "custom", customType: "mod", data: { modPath } }] } };
  const save = id => f.put(join(f.cwd, modPath, name), JSON.stringify({ Design: { value: {
    padding: "x".repeat(60_000), link: { _ES3Ref: id }, components: [{ _ES3Ref: id, localScale: { x: 1 } }],
  } } }, null, 2));
  const value = "7052420821697660083";
  save(value);
  const args = { action: "search", source: "mod", file: name, field: "_ES3Ref", value, context: 0 };
  const run = options => tool.execute("test", { ...args, ...options }, undefined, undefined, ctx);
  const result = await run({});
  assert.equal(result.details.shown, 2);
  const out = result.content[0].text;
  assert.ok(out.includes("File: " + file));
  assert.match(out, /Path: \$\.Design\.value\.link\._ES3Ref/);
  assert.deepEqual(JSON.parse(out.match(/Owner path: (.*)/)[1]), ["Design","value","components",0]);
  assert.equal(out.match(/Owner path:/g).length, 1);
  assert.ok(out.length < 1000);
  save("2");
  assert.match((await run({ file })).content[0].text, /^PASS: No matches/);
  await assert.rejects(tool.execute("test", args, undefined, undefined, { cwd: f.cwd }), /MOD_DIRECTORY_REQUIRED/);
  await assert.rejects(run({ file: "../outside.txt" }), /INVALID_ES3_PATH/);
  assert.match((await run({ file: "Game/Item/missing.txt" })).content[0].text, /^FAIL:[\s\S]*NEXT:/);
});

test("source searches keep patches, originals and MDJX separate and resume across files", async t => {
  const f = fixture(t);
  f.put(f.stateFile, JSON.stringify({ gameDir: f.gameDir }));
  const { statePath, configRoot } = hotfixFixture(t, f.assets);
  f.put(statePath, JSON.stringify({ launcherContract: 2, platform: "pc", appVersion: "4.0.2", branch: "release", buildId: 611, codeAssetBuildId: 0 }));
  const directory = "GameModules/Port/Room", file = directory + "/A.txt";
  const dlc = "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config/";
  f.put(join(f.assets, file), '{"Key":"original"}');
  f.put(join(configRoot, file), '{"Key":"patched"}');
  f.put(join(configRoot, directory, "B.txt"), '{"Key":"new"}');
  f.put(join(f.assets, dlc, file), '{"Key":"DLC"}');
  const tool = await loadTool("inspect-game-data");
  const run = (source, params) => tool.execute("test", { action: "search", source, field: "Key", ...params },
    undefined, undefined, { cwd: f.cwd });
  const page = await run("game", { directory, limit: 1 });
  assert.match(page.content[0].text, /Source: hotfix[\s\S]*patched/);
  assert.match(page.content[0].text, /next_offset: 1/);
  const next = await run("game", { directory, limit: 1, offset: page.details.next_offset });
  assert.match(next.content[0].text, /B\.txt[\s\S]*new/);
  assert.doesNotMatch(next.content[0].text, /next_offset|original|patched/);
  for (const [source, expected] of [["base","original"], ["hotfix","patched"], ["game","patched"], ["mdjx","DLC"]]) {
    const result = await run(source, { file });
    assert.equal(result.details.shown, 1);
    assert.ok(result.content[0].text.includes(expected));
  }
  assert.match((await run("mdjx", { file: dlc + file })).content[0].text, /DLC/);
  f.put(join(configRoot, directory, "bad.txt"), '{"Key":');
  assert.match((await run("game", { directory })).content[0].text, /^PARTIAL:[\s\S]*bad.txt[\s\S]*NEXT:/);
  for (const [source, scope] of [[undefined,{file}],["game",{file,directory}],["game",{table:"Item"}]]) {
    await assert.rejects(run(source, scope), /INVALID_SEARCH_SCOPE/);
  }
  await assert.rejects(run("game", { file, offset: -1 }), /INVALID_DATA_PARAMETER: offset/);
});

test("data search describes table scope and nested field paths", async () => {
  const tool = await loadTool("inspect-game-data");
  const { table, id, limit, value } = tool.parameters.properties;
  assert.match(tool.description, /ES3 files.*bound mod.*MDJX.*source and file/);
  assert.ok(tool.promptGuidelines.includes("Use inspect_game_data action=samples to locate module and room examples. Its query filters ModuleForm.txt paths. Check each path to identify its source. Files under ExtraUGCProject can belong to local mods."));
  assert.match(table.description, /Required for ids, record and any id/);
  assert.match(id.description, /Requires table/);
  assert.match(id.description, /Restricts search to one record/);
  assert.match(limit.description, /Unavailable for record/);
  assert.match(value.description, /Requires field/);
  assert.doesNotMatch(JSON.stringify([tool.parameters, tool.promptGuidelines]), /\bomit\w*\b/i);
  const creator = readFileSync(join(root, ".pi/skills/mod-creator/SKILL.md"), "utf8");
  assert.match(creator, /单条记录.*table.*id.*整张表.*全部原版表.*Path.*native-projects.md/);
  assert.match(readFileSync(join(root, "docs/native-projects.md"), "utf8"), /Path.*\$.*数组下标从 0 开始/);
});

test("skill examples search one record or the full requested table", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const tool = await loadTool("inspect-game-data");
  const run = async args => (await tool.execute("test", args, undefined, undefined, { cwd: f.cwd })).content[0].text;
  const example = text => {
    const match = text.match(/\{\s*"action"\s*:\s*"search"[^}]*\}/);
    assert.ok(match, "missing search example");
    return JSON.parse(match[0]);
  };
  const skill = name => example(readFileSync(join(root, ".pi/skills", name + "-design/SKILL.md"), "utf8"));
  assert.doesNotMatch(tool.promptGuidelines.join("\n"), /"action"\s*:/);
  for (const [name, table] of [["trait", "Buff"], ["magic", "Magic"]]) {
    const args = skill(name);
    assert.deepEqual(args, { action: "search", table, id: "1", field: "Duration" });
    f.put(join(f.assets, "Game", table, "1.txt"), '{\n"Duration":0,\n"FieldName":"Duration"\n}');
    f.put(join(f.assets, "Game", table, "2.txt"), '{"Duration":99}');
    const { field, ...scope } = args;
    const exact = await run(args);
    const text = await run({ ...scope, query: field });
    assert.match(exact, /^PASS: Showing 1 matching line in 1 file/);
    assert.match(text, /^PASS: Showing 2 matching lines in 1 file/);
    for (const result of [exact, text]) {
      assert.ok(result.includes("Scope: table=" + table + ", id=1"));
      assert.doesNotMatch(result, /ID: 2/);
    }
  }
  for (const id of [1, 2]) f.put(join(f.assets, "Game", "Item", id + ".txt"), '{"MythicalId":1}');
  f.put(join(f.assets, "Game", "Item", "3.txt"), '{"MythicalId":"1"}');
  f.put(join(f.assets, "Game", "Buff", "3.txt"), '{"MythicalId":1}');
  const items = await run(skill("item"));
  assert.match(items, /^PASS: Showing 2 matching lines in 2 files\.\nScope: table=Item\nField: MythicalId\nValue: 1\n/);
  assert.doesNotMatch(items, /ID: 3/);
});

test("data record rejects limit with a correction and accepts the corrected request", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const tool = await loadTool("inspect-game-data");
  const run = params => tool.execute("test", { action: "record", table: "Item", id: "20", ...params },
    undefined, undefined, { cwd: f.cwd });
  f.put(join(f.assets, "Game", "Item", "20.txt"), '{"Id":20}');
  await assert.rejects(run({ limit: 200 }), {
    message: "INVALID_DATA_PARAMETER: record does not accept limit. Remove limit to read the complete record, or use search to inspect matching lines.",
  });
  assert.match((await run({})).content[0].text, /"Id":20/);
  await assert.rejects(run({ action: "ids", id: undefined, limit: 0 }), { message: "INVALID_DATA_PARAMETER: limit" });
});

test("data search registers typed filters and rejects invalid combinations before reading files", async t => {
  const tool = await loadTool("inspect-game-data");
  const p = tool.parameters.properties;
  assert.ok(p.action.anyOf.some(item => item.const === "search"));
  assert.equal(p.field.type, "string");
  assert.deepEqual(p.value.anyOf.map(item => item.type).sort(), ["boolean", "null", "number", "string"]);
  assert.deepEqual([p.context.minimum, p.context.maximum, p.context.multipleOf], [0, 80, 1]);
  assert.deepEqual(p.source.anyOf.map(item => item.const).sort(), ["base", "game", "hotfix", "mdjx", "mod"]);
  assert.ok(tool.promptGuidelines.some(s => /action=search.*source=mod.*file.*table and id/.test(s)));
  const { cwd } = fixture(t, false);
  const run = args => tool.execute("test", { action: "search", ...args }, undefined, undefined, { cwd });
  for (const [args, error] of [
    [{}, /MISSING_SEARCH_TERM:/],
    [{ query: "x", field: "Id" }, /INVALID_SEARCH_TERM:/],
    [{ query: " " }, /INVALID_SEARCH_QUERY:/],
    [{ field: "\t" }, /INVALID_SEARCH_FIELD:/],
    [{ query: "x", value: null }, /MISSING_SEARCH_FIELD:/],
    [{ value: false }, /MISSING_SEARCH_FIELD:/],
    [{ query: "x", id: "1" }, /MISSING_TABLE:/],
    [{ query: "x", table: ".." }, /INVALID_DATA_KEY:/],
    [{ query: "x", table: "Item", id: "../1" }, /INVALID_DATA_KEY:/],
    [{ action: "tables", field: "Key" }, /INVALID_DATA_PARAMETER: field/],
    [{ action: "resources", value: null }, /INVALID_DATA_PARAMETER: value/],
    [{ action: "record", context: 0 }, /INVALID_DATA_PARAMETER: context/],
  ]) await assert.rejects(run(args), error);
  for (const value of [{}, [], Infinity, NaN]) await assert.rejects(run({ field: "Id", value }), /INVALID_SEARCH_VALUE:/);
  for (const context of [-1, 1.2, 81, null]) await assert.rejects(run({ query: "x", context }), /INVALID_DATA_PARAMETER: context/);
  for (const limit of [0, 1.2, 201]) await assert.rejects(run({ query: "x", limit }), /INVALID_DATA_PARAMETER: limit/);
  assert.equal((await run({ query: "x" })).details.reason, "GAME_DIRECTORY_NOT_FOUND");
});

test("data search passes exact scalar types, scope and context through the registered tool", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const tool = await loadTool("inspect-game-data");
  const file = join(f.assets, "Game", "Item", "20.txt");
  const values = [false, 0, "0", null, "", "UI/Item"];
  f.put(file, JSON.stringify({ Data: values.map(Key => ({ Key })) }, null, 2).replace("UI/Item", "UI\\/Item"));
  const search = async args => (await tool.execute("test", { action: "search", table: "Item", id: "20", ...args },
    undefined, undefined, { cwd: f.cwd })).content[0].text;
  for (const [i, value] of values.entries()) {
    const text = await search({ field: "Key", value, context: 0 });
    assert.ok(text.includes("Path: $.Data[" + i + "].Key"));
    assert.match(text, /^PASS: Showing 1 matching line in 1 file\./);
    assert.ok(text.includes("Source: " + file));
    assert.match(text, new RegExp("^>\\s*" + (4 + i * 3) + "\\s*\\|", "m"));
    assert.equal(text.match(/^\s*>?\s*\d+\s*\|/gm).length, 1);
  }
  assert.match(await search({ query: "ui/item", context: 5 }), /UI\\\/Item/);
  assert.match(await search({ field: "key" }), /^PASS: No matches/);
  assert.match(await search({ field: "Key", limit: 1 }), /next_offset: /);
  assert.match(await search({ query: "x", id: "21" }), /^WARN:.*21/);
  f.put(file, JSON.stringify({ Data: Array.from({ length: 21 }, (_, Id) => ({ Id })) }, null, 2));
  assert.match(await search({ field: "Id" }), /^PASS: Showing 20 matching lines in 1 file\.[\s\S]*next_offset: /);
  const last = await search({ field: "Id", value: 20 });
  assert.deepEqual([...last.matchAll(/^[> ]\s*(\d+) \|/gm)].map(m => Number(m[1])), [62, 63, 64, 65, 66]);
  for (const [context, count] of [[30, 61], [80, 67]]) {
    const result = await search({ field: "Id", value: 10, context });
    assert.equal(result.match(/^[> ]\s*\d+ \|/gm).length, count);
  }
});

test("read-only data index finds tables, raw records, resource keys, and sample paths", async (t) => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const get = (action, args) => call("inspect-game-data", f, { action, ...args });
  const singleton = "MOD_GlobalData.txt";
  f.put(join(f.assets, "Game", singleton), '{"value": "fixture"}');
  const listed = await get("ids", { table: singleton });
  assert.deepEqual([...listed.details.entries], [singleton]);
  for (const id of [undefined, listed.details.entries[0], "MOD_GlobalData"]) {
    assert.equal((await get("record", { table: singleton, id })).details.ok, true);
  }
  assert.equal((await get("record", { table: singleton, id: "other" })).details.ok, false);
  assert.match((await get("tables")).content[0].text, /Charator/);
  assert.match((await get("ids", { table: "Charator" })).content[0].text, /1\.txt/);
  assert.match((await get("record", { table: "Charator", id: "1" })).content[0].text, /原版角色/);
  assert.match((await get("record", { table: "Charator", id: "2" })).content[0].text, /无效转义/);
  assert.match((await get("resources", { table: "Charator", id: "1" })).content[0].text, /sample_head/);
  assert.match((await get("resources", { query: "sample_head" })).content[0].text, /sample_head/);
  assert.match((await get("samples")).content[0].text, /ExtraUGCProject.*200.*ModuleForm\.txt/);
  await assert.rejects(get("record", { table: "..", id: "1" }), /INVALID_DATA_KEY:/);
  assert.match((await get("record", { table: "Charator", id: "99" })).content[0].text, /^WARN:.*Charator.*99$/);
  assert.match((await get("tables", { query: "absent" })).content[0].text, /^PASS: 0 of 0/);
  assert.match((await get("ids", { table: "Charator", limit: 1 })).content[0].text, /^PASS: 1 of 2/);
  assert.match((await get("ids", { table: "Missing" })).content[0].text, /^WARN:.*Missing$/);
  assert.match((await get("resources", { table: "Charator", id: "99" })).content[0].text, /^WARN:.*99$/);
  const config = join(f.assets, "InternalConfigure.txt");
  f.put(config, '{"Key":"kept","Key":"unfinished');
  assert.match((await get("resources")).content[0].text, /^PARTIAL:[\s\S]*kept\nNEXT:/);
  rmSync(config);
  assert.match((await get("resources")).content[0].text, /^FAIL:.*InternalConfigure.*\nNEXT:/);
});

test("inspect API distinguishes misses, partial coverage, unavailable DLLs and probe errors", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, { path: f.gameDir });
  const dir = join(f.cwd, "tools", "api-probe");
  cpSync(join(root, "tools", "api-probe"), dir, { recursive: true, filter: path => !/[\\/](?:bin|obj)$/.test(path) });
  const revision = "vendor/csharp-game-inspector/revision.json";
  cpSync(join(root, revision), join(f.cwd, revision));
  const checked = await call("runtime-check", f, {});
  assert.match(checked.content[0].text, /^PASS: .*ran the bundled inspection probe/);
  assert.equal((await call("runtime-install", f, {})).details.ok, true);
  const inspect = async args => (await call("inspect-game-api", f, { action: "search", target: "ApiProbe", ...args })).content[0].text;
  await assert.rejects(inspect({ action: "members", target: "" }), /MISSING_API_TARGET/);
  assert.match(await inspect({ dll: "Missing" }), /^FAIL:[\s\S]*Missing[\s\S]*NEXT:/);
  cpSync(join(dir, "api-probe.dll"), f.marker);
  const refs = options => inspect({action:"references",member:"Main",...options});
  assert.match(await refs({}), /^PASS:[\s\S]*"sites_returned":0/);
  assert.match(await refs({member:"Search",access:"call",targetDll:"Assembly-CSharp"}), /CALL .*RunOne/);
  assert.match(await refs({member:"MissingMethod"}), /^WARN:.*MissingMethod.*not found/);
  await assert.rejects(refs({access:"write"}), /INVALID_ARGS: access/);
  assert.match(await inspect({ target: "MissingType" }), /^PASS:[\s\S]*0 match/);
  assert.match(await inspect({ offset: 9999 }), /^PASS:[\s\S]*# Page: .*"returned":0.*"offset":9999.*"next_offset":null.*"total":[1-9]/);
  assert.match(await inspect({ action: "members", target: "MissingType" }), /^WARN:[\s\S]*MissingType/);
  assert.match(await inspect({ action: "il", member: "MissingMethod" }), /^WARN:[\s\S]*MissingMethod/);
  f.put(join(dirname(f.marker), "Broken.dll"), "invalid");
  assert.match(await refs({member:"Search",dll:"Assembly-CSharp,Broken",targetDll:"Assembly-CSharp"}), /^PARTIAL:[\s\S]*CALL [\s\S]*NEXT:/);
  for (const name of ["Missing", "Broken", "Absent*"]) {
    assert.match(await inspect({ dll: "Assembly-CSharp," + name }), /^PARTIAL:[\s\S]*ApiProbe[\s\S]*\nNEXT:/);
  }
  await assert.rejects(inspect({ dll: "Broken" }), /PROBE_FAILED/);
  assert.match(await inspect({ action: "members" }), /^PASS:[\s\S]*ApiProbe/);
  const pc = join(f.assets, "HotfixBaseline", "pc");
  mkdirSync(pc, { recursive: true });
  const baseline = join(pc, "Project.Scripts.Runtime.dll.bytes");
  renameSync(f.marker, baseline);
  for (const dll of [undefined, "Project.Scripts.Runtime", "Project.Scripts.Runtime.dll", "Project.*", baseline]) {
    assert.match(await inspect({ dll }), /^PASS:[\s\S]*Project\.Scripts\.Runtime[\s\S]*ApiProbe[\s\S]*Source: .*HotfixBaseline/);
  }
  assert.match(await inspect({ dll: "Project.Scripts.Runtime,Missing" }), /^PARTIAL:[\s\S]*ApiProbe[\s\S]*NEXT:/);
  renameSync(baseline, f.marker);
  assert.match(await inspect({}), /^PASS:[\s\S]*Assembly-CSharp/);
});

test("macOS bundle layout and Steam manifest discovery use local evidence", async (t) => {
  const f = fixture(t, true, "mac");
  const paths = await jiti.import(join(root, ".pi/lib/game-paths.ts"));
  const bundle = join(f.gameDir, "Fixture Build.app");
  renameSync(join(f.gameDir, "Depersonalization.app"), bundle);
  f.put(join(f.gameDir, "Decoy.app", "Contents", "Info.plist"));
  const modInstallDir = join(bundle, "Contents", "Resources", "Data", "StreamingAssets", "ExtraUGCProject");
  const game = paths.checkGameDir(f.gameDir, f.config, "mac");
  assert.equal(game.ok, true);
  assert.equal(game.gameDir, bundle);
  assert.equal(game.modInstallDir, modInstallDir);
  assert.deepEqual(paths.checkGameDir(bundle, f.config, "mac"), game);
  assert.equal(paths.checkGameDir(f.gameDir, f.config, "windows").ok, false);
  const steamapps = dirname(dirname(f.gameDir));
  assert.equal(paths.steamManifest(steamapps, "1477070").buildId, "21475384");
  assert.equal(paths.manifestForGame(bundle, "1477070").buildId, "21475384");
  assert.equal(paths.steamManifest(steamapps, "100"), null);
  f.put(join(f.workshopDir, "100", "asset"));
  f.put(f.stateFile, JSON.stringify({ gameDir: f.gameDir, workshopDir: f.workshopDir }));
  const migrated = paths.ensureGameDir(f.cwd, f.config, undefined, "mac");
  assert.equal(migrated.wroteState, true);
  assert.equal(migrated.workshopDir, f.workshopDir);
  assert.equal(JSON.parse(readFileSync(f.stateFile)).gameDir, bundle);
  assert.equal(JSON.parse(readFileSync(f.stateFile)).modInstallDir, modInstallDir);
  assert.equal(paths.ensureGameDir(f.cwd, f.config, undefined, "mac").wroteState, false);
  renameSync(join(steamapps, "appmanifest_1477070.acf"), join(steamapps, "appmanifest_1477070.acf.bak"));
  assert.equal(paths.checkGameDir(f.gameDir, f.config, "mac").ok, false);
});

test("optional live Steam and managed API verification", { skip: process.env.DEPERSONAL_LIVE !== "1" }, async (t) => {
  const f = fixture(t, false);
  f.put(join(f.cwd, "mod-repo.json"), readFileSync(join(root, "mod-repo.json")));
  const found = await call("try-set-game-dir", f);
  assert.equal(found.details.ok, true, found.content[0].text);
  assert.equal(existsSync(found.details.modInstallDir), true);
  const paths = await call("check-game-paths", f, { workshopItemId: "3098816861" });
  assert.match(paths.content[0].text, /Steam build \d+/);
  assert.equal(paths.details.workshop.id, "3098816861");
  for (const line of paths.content[0].text.split("\n")) t.diagnostic(line);
  const data = await call("inspect-game-data", f, { action: "record", table: "CharacterCreation", id: "1" });
  assert.match(data.content[0].text, /Model_Custom_000/);
  t.diagnostic("Verified Model_Custom_000 in " + data.details.file);
  cpSync(join(root, "tools", "api-probe"), join(f.cwd, "tools", "api-probe"), { recursive: true, filter: (path) => !/[\\/](?:bin|obj)$/.test(path) });
  const revision = "vendor/csharp-game-inspector/revision.json";
  cpSync(join(root, revision), join(f.cwd, revision));
  const tool = await loadTool("inspect-game-api");
  const probe = await tool.execute("test", { action: "members", target: "CreatorProjectManager", limit: 30 }, undefined, undefined, { cwd: f.cwd });
  assert.equal(probe.structuredContent.status, "PASS", probe.content[0].text);
  assert.match(probe.content[0].text, /CreatorProjectManager/);
  const method = await tool.execute("test", { action: "decompile", target: "CreatorProjectManager", member: "OpenProject", limit: 50 }, undefined, undefined, { cwd: f.cwd });
  assert.equal(method.structuredContent.status, "PASS", method.content[0].text);
  assert.match(method.content[0].text, /OpenProject/);
  t.diagnostic("Verified members of CreatorProjectManager and decompiled OpenProject.");
  const api = async args => (await tool.execute("test", args, undefined, undefined, { cwd: f.cwd })).content[0].text;
  for (const action of ["search", "strings", "il"]) {
    const text = await api({ action, target: "CreatorProjectManager", member: action === "il" ? "OpenProject" : undefined });
    assert.match(text, /^PASS:[\s\S]*CreatorProjectManager/);
    if (action === "il") assert.match(text, /IL_0000/);
    t.diagnostic(action + " " + text.split("\n").slice(0, 4).join(" "));
  }
  assert.match(await api({ action: "members", target: "AbsentFixtureType12345" }), /^WARN:/);
  const inspectData = async args => (await call("inspect-game-data", f, args)).content[0].text;
  for (const action of ["tables", "ids", "resources", "samples"]) {
    const text = await inspectData({ action, table: action === "ids" ? "CharacterCreation" : undefined, limit: 3 });
    t.diagnostic(action + " " + text.split("\n")[0]);
    assert.match(text, /^PASS: [1-9]/);
  }
  assert.match(await inspectData({ action: "record", table: "CharacterCreation", id: "AbsentFixtureId" }), /^WARN:/);
});

test("references validates member, access, target DLL and scope before inspecting the game", async t => {
  const f = fixture(t);
  const query = args => call("inspect-game-api",f,{action:"references",target:"ApiProbe",member:"Main",...args});
  await assert.rejects(query({member:undefined}),/MISSING_API_MEMBER/);
  await assert.rejects(query({target:undefined}),/MISSING_API_TARGET/);
  await assert.rejects(query({access:"invalid"}),/INVALID_API_ACCESS/);
  for (const targetDll of ["", "X,Y", "X*", "../X", "X?", "A\\B", "--action"])
    await assert.rejects(query({targetDll}),/INVALID_TARGET_DLL/);
  for (const key of ["access","targetDll"])
    await assert.rejects(query({action:"members",member:undefined,[key]:"X"}),new RegExp("INVALID_API_PARAMETER: "+key));
});

test("combat kinds route through the worker with typed references and conditional guidance", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path:f.gameDir});
  const tool = await loadTool("find-game-asset");
  const icon = (ReferenceType) => ({ReferenceType, Key:"linked"});
  const cases = [
    ["skill","BattleSkill",{Id:10,Name:{InputText:"sunset"},BattleSkillIconReference:icon(1006),UseCustomIcon:true},1006,"Match the skill table"],
    ["buff","Buff",{Id:627,Name:{InputText:"sunset"},IconPathReference:icon(1007)},1007,"Use the Buff ID"],
    ["mythicalItem","MythicalItem",{Index:10,ItemId:0,Localization_Name:{InputText:"sunset"},IconReference:icon(1005)},1005,"Use Index"],
    ["effect","CommonBattleEffectShow",{Id:9,Key:"sunset",EffectShow:{EffectShows:[{FxPath:"Effect/linked"}]}},10001,"Match the target field"],
  ];
  f.put(join(f.assets,"InternalConfigure.txt"),JSON.stringify({ResourceReferenceConfigure:{value:{
    ResourceMap:Object.fromEntries(cases.map(([, , ,type])=>[type,[{Key:"linked",Path:"Effect/linked"},{Key:"sunset",Path:"UI/direct"}]]))
  }}}));
  for (const [kind,table,value,type,next] of cases) {
    assert.ok(tool.parameters.properties.kind.anyOf.some(x => x.const === kind),kind);
    f.put(join(f.assets,"Game",table,"1.txt"),JSON.stringify({Data:{value}}));
    const query = word => call("find-game-asset", f, {installed:true, kind, keywords:[word]});
    const result = await query("sunset");
    checkReturnedCounts(result,"1 records and 2 resources");
    const {text,candidates,assetMatches} = result.structuredContent;
    assert.equal(candidates[0].table,table);
    assert.ok(text.includes(next) && text.includes("original registered resource"));
    assert.deepEqual(assetMatches.map(x => x.key),["sunset","linked"]);
    assert.equal(assetMatches[1].reference.ReferenceType,type);
    assert.ok(assetMatches[1].score < assetMatches[0].score);
    assert.match((await query("zzzzzzz")).structuredContent.text, /NEXT: Try another name or resource key/);
  }
});

function checkReturnedCounts(result, summary) {
  const text = result.content[0].text;
  assert.equal(text.split("\n")[0], "PASS: Returned " + summary + ".");
  assert.equal(result.structuredContent.text, text);
  for (const data of [result.structuredContent, JSON.parse(text.split("\n").find(line => line.startsWith("{")))]) {
    for (const key of ["total", "definitionMatches", "resourceMatches", "filteredCount", "resourceFilteredCount"])
      assert.ok(!(key in data), key);
    assert.equal(data.shown, (data.rooms ?? data.candidates).length);
    if (!data.rooms) assert.equal(data.resourceShown, data.assetMatches.length);
  }
}

test("asset filter exposes only returned counts to both text and structured callers", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path: f.gameDir});
  for (let id = 1; id <= 13; id++) {
    f.put(join(f.assets, "Game/Item", id + ".txt"), JSON.stringify({ Data: { value: {
      ItemId: id, ItemName: { InputText: id <= 11 ? "小刀" : "纸" }, ItemDes: { InputText: "刀" },
    } } }));
  }
  const result = await call("find-game-asset", f, {installed:true, kind:"item", keywords:["刀"]});
  for (const data of [result.structuredContent, JSON.parse(result.content[0].text.split("\n")[1])]) {
    assert.deepEqual([data.shown, data.candidates.length], [11,11]);
    for (const field of ["page","hasMore","previews","preview"]) assert.ok(!(field in data));
  }
  checkReturnedCounts(result, "11 records and 0 resources");
  assert.doesNotMatch(result.content[0].text, /Narrow the keywords|next page/);
});

test("asset worker caps pinyin hits at 20 independently of installed DLLs", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path: f.gameDir});
  const dll = join(dirname(f.marker), "PinYinConverterCore.dll");
  for (let id=1; id<=21; id++) f.put(join(f.assets,"Game/Item",id+".txt"),
    JSON.stringify({Data:{value:{ItemId:id,ItemName:{InputText:"Model_YiSheng_"+id}}}}));
  const lookup = word => call("find-game-asset",f,{installed:true, kind:"item",keywords:[word]});
  const result = await lookup("医生");
  checkReturnedCounts(result, "20 records and 0 resources");
  const first = result.structuredContent;
  assert.match(first.text, /\nNOTE: More matches exist\. Narrow the keywords for more specific results\.\n/);
  assert.equal(first.candidates[19].matchedPinyin,"yisheng");
  assert.equal(first.candidates[19].matchType,"pinyin");
  const tool = await loadTool("find-game-asset");
  assert.ok(!("page" in tool.parameters.properties));
  for (const kind of ["room","character","item"]) {
    await assert.rejects(call("find-game-asset",f,{kind,keywords:["医生"],page:1}),/INVALID_PAGE/);
  }
  f.put(dll,"changed");
  checkReturnedCounts(await lookup("医生"), "20 records and 0 resources");
  assert.equal((await lookup("Model_YiSheng_1")).structuredContent.candidates[0].score,100);
});

test("asset worker suggests narrower terms only when the resource limit hides a match", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path:f.gameDir});
  for (const length of [20, 21]) {
    const icons = Array.from({length}, (_, i) => ({Key:"sample"+i, Path:"UI/sample"+i}));
    f.put(join(f.assets,"InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure:{
      value:{ResourceMap:{1008:icons}}
    }}));
    const result = await call("find-game-asset", f, {installed:true, kind:"image",keywords:["sample"]});
    checkReturnedCounts(result, "0 records and 20 resources");
    assert.equal(result.structuredContent.text.includes("NOTE: More matches exist. Narrow the keywords for more specific results."), length > 20);
  }
});

test("image and magic NEXT instructions follow returned registrations, including mixed sources", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path:f.gameDir});
  assert.ok((await loadTool("find-game-asset")).description.includes("Search game and DLC assets. Default keyword searches also include matching records in the bound mod. Use kind mod to search only that mod. Room previews require the game. Search for images, music, sound effects, animations and game records. Keyword searches return ranked text matches. Room details can include a preview."));
  const bundled = join(f.assets, "DLCUGCProject/Glacier/Project_Depersonal/Assets/Resources/Config");
  const register = (root, Key) => f.put(join(root, "InternalConfigure.txt"), JSON.stringify({
    ResourceReferenceConfigure: {value: {ResourceMap: {1008: [{Key, Path:"Resources/Card/" + Key}]}}}
  }));
  register(f.assets, "sunset");
  register(bundled, "moonlight");
  for (const id of ["3098816861", "3149119351"])
    register(join(f.assets, "ExtraUGCProject", id, "Project_Depersonal/Assets/Resources/Config"), "workshopOnly");
  for (const [kind,keywords,base,dlc] of [
    ["image",["sunset"],true,false], ["magic",["moonlight"],false,true],
    ["magic",["sunset","moonlight"],true,true], ["image",["zzzzzz"],false,false],
    ["image",["workshopOnly"],false,false],
  ]) {
    const result = await call("find-game-asset", f, {installed:true, kind,keywords});
    const text = result.content[0].text;
    assert.equal(text.includes("To reuse an original registered resource, use its reference in a compatible ES3 field. Match ReferenceType and Key. Extraction and registration are unnecessary for direct references. Check for conflicting project registrations."), base);
    assert.equal(text.includes("Check the source path. Before referencing this resource, verify that the target mod can resolve it and that players have the required DLC."), dlc);
    assert.equal(text.includes("NEXT: Try another name or resource key"), !base && !dlc);
    for (const row of result.structuredContent.assetMatches)
      assert.deepEqual(row.reference, {ReferenceType:1008, Key:row.key});
  }
});

test("asset worker routes image, magic and animation searches to distinct text-only results", async t => {
  const f = fixture(t);
  await call("set-game-dir", f, {path:f.gameDir});
  const tool = await loadTool("find-game-asset");
  f.put(join(f.assets,"InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure:{value:{
    ResourceMap:{1008:[{Key:"sample",Path:"UI/sample"}]}
  }}}));
  f.put(join(f.assets,"Game/Magic/1.txt"), JSON.stringify({Data:{value:{Id:1,Name:{InputText:"sample"}}}}));
  f.put(join(f.assets,"Game/ExtraAnim/test.txt"), JSON.stringify({Data:{value:{EffectName:"sample",AnimationList:[]}}}));
  for (const kind of ["image","magic","animation"]) {
    assert.ok(tool.parameters.properties.kind.anyOf.some(x => x.const === kind), kind);
    const result = await call("find-game-asset", f, {installed:true, kind,keywords:["sample"]});
    assert.deepEqual(result.content.map(c => c.type), ["text"]);
    checkReturnedCounts(result, Number(kind !== "image") + " records and " + Number(kind !== "animation") + " resources");
    const r = result.structuredContent;
    assert.equal(r.kind,kind);
    assert.deepEqual([r.shown,r.resourceShown], [Number(kind !== "image"),Number(kind !== "animation")]);
    assert.equal((r.candidates[0] ?? r.assetMatches[0]).score,100);
    assert.ok(!("preview" in r) && !("page" in r));
  }
});

test("asset extension switches from snapshot to installed records and reports unreadable records", async t => {
  const f = fixture(t);
  const query = (kind, installed = true) => call("find-game-asset", f, {kind, installed, keywords: ["sample"]});
  assert.match((await query("item", false)).content[0].text, /^PASS:.*\nNOTE: Snapshot/);
  await call("set-game-dir", f, {path: f.gameDir});
  assert.doesNotMatch((await query("item")).content[0].text, /NOTE: Snapshot/);
  for (const kind of ["character","room","item"]) assert.match((await query(kind)).content[0].text, /^PASS:/);
  const project = join(f.assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources");
  mkdirSync(join(project, "Config"), { recursive: true });
  f.put(join(f.assets, "Game/Item/9.txt"), JSON.stringify({Data:{value:{
    ItemId:9, ItemName:{InputText:"Sample"}, IconPathReference:{ReferenceType:1004, Key:"glass"}
  }}}));
  assert.doesNotMatch((await query("item")).content[0].text, /NEXT:/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64");
  f.put(join(project, "Texture/Item/glass.txt.rtview"), png);
  const item = await query("item");
  assert.deepEqual(item.content.map(c => c.type), ["text"]);
  assert.doesNotMatch(JSON.stringify(item), /"preview(s)?"|image\/png|candidate sheet/);
  assert.equal(item.structuredContent.candidates[0].icon.Key, "glass");
  assert.equal(item.structuredContent.candidates[0].id, 9);
  f.put(join(project, "Texture/Item/sample-spare.txt.rtview"), png);
  const assetOnly = await call("find-game-asset", f, {installed:true, kind:"item", keywords:["spare"]});
  checkReturnedCounts(assetOnly, "0 records and 1 resources");
  assert.equal(assetOnly.structuredContent.assetMatches[0].key, "sample-spare");
  assert.doesNotMatch(JSON.stringify(assetOnly), /"preview(s)?"|image\/png|candidate sheet/);
  assert.doesNotMatch(assetOnly.content[0].text, /Try another name/);
  for (const kind of ["room","character"]) assert.match((await query(kind)).content[0].text, /NEXT: Try another name or resource key/);
  f.put(join(project, "Texture/SceneTexture/station_bg.txt.rtview"), png);
  const layer = { name: "Backdrop", components: [{Config:{SpriteTexture:{ReferenceType:1021, Key:"station_bg"}}}] };
  f.put(join(project, "Config/Game/SceneTemplate/Interior.txt"), JSON.stringify({
    Data:{value:{TemplateName:"Interior"}}, SceneTemplate:{value:{name:"Interior",children:[layer]}}
  }));
  f.put(join(project, "Config/GameModules/Test/Room/Sample.txt"), JSON.stringify({
    Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp", RoomKey:"Sample", ArtBranchConfig:[{BranchId:0,BranchSceneKey:"Interior"}]}}
  }));
  const room = await query("room");
  assert.equal(room.structuredContent.stage, "candidates");
  checkReturnedCounts(room, "1 room candidates");
  assert.ok(!("hasMore" in room.structuredContent));
  assert.equal(room.structuredContent.preview, undefined);
  const candidate = room.structuredContent.rooms[0];
  assert.equal(candidate.name, "Sample");
  const detail = await call("find-game-asset", f, { kind: "room", roomId: candidate.roomId });
  assert.equal(detail.structuredContent.stage, "detail");
  assert.doesNotMatch(detail.content[0].text, /Try another name/);
  assert.equal(detail.structuredContent.roomStructure.nodes.some(n => n.node.endsWith("/Backdrop")), true);
  f.put(join(f.assets, "Game/Item/bad.txt"), "invalid");
  const incomplete = await call("find-game-asset", f, {installed:true, kind: "item", keywords: ["zzzzzz"] });
  assert.match(incomplete.content[0].text, /^PARTIAL: Returned 0 records and 0 resources/);
  assert.doesNotMatch(incomplete.content[0].text, /Try another name/);
  const partial = (await query("item")).content[0].text;
  assert.match(partial, /^PARTIAL:/);
  assert.ok(partial.includes("NEXT: Check the source path. Before referencing this resource, verify that the target mod can resolve it and that players have the required DLC."));
  assert.ok(partial.endsWith("Inspect the listed sources or verify the appearance in game."));
});

test("copy_room_to_mod copies the selected branch and its registered scenery into a bound empty project", async t => {
  const f = fixture(t);
  f.put(f.stateFile, JSON.stringify({gameDir:f.gameDir}));
  const resources = join(f.assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources");
  const config = join(resources, "Config");
  const template = join(config, "Game/SceneTemplate/Store.txt");
  const tex = { ReferenceType: 1021, Key: "Shelf" };
  f.put(template, JSON.stringify({ Data: {value:{TemplateName:"Store"}}, PathFindScript:{value:"AQID"},
    SceneTemplate: {value:{ name:"ArtRoot", components:[{Config:{SpriteTexture:tex}}] }} }));
  f.put(join(config,"InternalConfigure.txt"), '{"ResourceReferenceConfigure":{"value":{"ResourceMap":{1021:[{"Key":"Shelf","Path":"Resources/Texture/SceneTexture/Shelf","Ext":".png"}]}}}}');
  f.put(join(resources,"Texture/SceneTexture/Shelf.png"), Buffer.from([1,2,3]));
  const source = join(config,"GameModules/M/Room/R.txt");
  f.put(source, JSON.stringify({Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"R",ModuleKey:"M",
    ArtBranchConfig:[{BranchId:0,BranchSceneKey:"Unused"},{BranchId:3,BranchSceneKey:"Store"}],NpcKeys:["OldNPC"]}},
    ModuleRecord:{value:{OldPlot:true}}, Design:{value:{name:"DesignRoot",active:true,_ES3Ref:"100",transformID:"101",components:[{__type:"Transform",_ES3Ref:"101",goID:"100"}],children:[
      {name:"OldNPC",components:[{__type:"MOD_Data_Npc,Assembly-CSharp",RoleKey:"OldNPC"}]}]}}}));
  const {roomIdentity} = await import("../../tools/room-layout.ts");
  const {parseEs3} = await import("./es3.ts");
  const tool = await loadTool("copy-room-to-mod");
  const parent = join(f.cwd,"your_mods","store");
  mkdirSync(parent,{recursive:true});
  const modDir = "your_mods/store";
  const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:parent}}]}};
  const args = {roomId:roomIdentity(f.assets,source,3),modDir,moduleKey:"Shop",roomKey:"Front"};
  const run = changes => tool.execute("copy",{...args,...changes},undefined,undefined,ctx);
  await assert.rejects(run({modDir:"."}),/INVALID_MOD_DIR/);
  await assert.rejects(run({roomKey:"../escape"}),/INVALID_KEY/);
  const copy = await run({});
  assert.equal(copy.details.entry,true);
  const target = join(parent,"Project_Depersonal/Assets/Resources");
  const read = f => readFileSync(join(target,f),"utf8");
  const record = read("Config/GameModules/Shop/Room/Front.txt");
  assert.doesNotMatch(record,/OldPlot|OldNPC|Unused/);
  assert.deepEqual(parseEs3(record).Room.value.ArtBranchConfig,[{BranchId:0,BranchSceneKey:"Store"}]);
  assert.equal(read("Config/Game/SceneTemplate/Store.txt"),readFileSync(template,"utf8"));
  assert.deepEqual(readFileSync(join(target,"Texture/SceneTexture/Shelf.png")),Buffer.from([1,2,3]));
  assert.match(read("Config/InternalConfigure.txt"),/\b1021: \[/);
  assert.equal(parseEs3(read("Config/InternalConfigure.txt")).ResourceReferenceConfigure.value.ResourceMap[1021][0].Key,"Shelf");
  const formPath="Config/GameModules/Shop/ModuleForm.txt", originalForm=read(formPath);
  const authorOf = form => parseEs3(form).Module.value.IntroduceConfig.ModuleAuthor.InputText;
  assert.equal(authorOf(originalForm), "mod agent");
  const coverRef = form => parseEs3(form).Module.value.IntroduceConfig.ModuleCoverReference;
  const { ReferenceType, Key } = coverRef(originalForm);
  assert.equal(ReferenceType, 1009);
  const [cover] = parseEs3(read("Config/InternalConfigure.txt")).ResourceReferenceConfigure.value.ResourceMap[ReferenceType];
  assert.equal(cover.Key, Key);
  const coverPath = cover.Path.slice("Resources/".length) + cover.Ext;
  const coverBytes = readFileSync(join(target, coverPath));
  assert.deepEqual(coverBytes, readFileSync(join(root, "reference/default-cover", coverPath)));
  assert.deepEqual([coverBytes.readUInt32BE(16), coverBytes.readUInt32BE(20)], [126, 177]);
  await assert.rejects(run({}),/ROOM_EXISTS/);
  assert.equal(read(formPath),originalForm);
  const originalAuthor = "原作者甲、乙";
  f.put(join(target, formPath), originalForm.replace('"ModAgentCover"', '"MyOwnCover"').replace('"mod agent"', JSON.stringify(originalAuthor)));
  const second=await run({roomKey:"Back", author:"另一个社区用户"});
  assert.equal(second.details.entry,false);
  assert.equal(authorOf(read(formPath)), originalAuthor);
  assert.equal(coverRef(read(formPath)).Key, "MyOwnCover");
  assert.deepEqual(parseEs3(read(formPath)).Module.value.Stages[0].Rooms.map(r=>r.IsBornRoom),[true,false]);
  const byline = "青鸟“工坊” / 小满";
  await run({moduleKey:"Signed", author:byline});
  assert.equal(authorOf(read("Config/GameModules/Signed/ModuleForm.txt")), byline);
  const chinese = {moduleKey:"远航之国2",roomKey:"博物馆"};
  await run(chinese);
  const base = "Config/GameModules/YUANHANGZHIGUO2/";
  const copied = parseEs3(read(base+"Room/BOWUGUAN.txt")).Room.value;
  assert.equal(copied.RoomKey,chinese.roomKey);
  assert.equal(copied.ModuleKey,chinese.moduleKey);
  assert.equal(parseEs3(read(base+"ModuleForm.txt")).Module.value.Stages[0].Rooms[0].DataKey,chinese.roomKey);
  await assert.rejects(run({...chinese,roomKey:"博物管"}),/ROOM_EXISTS/);
  assert.equal(parseEs3(read(base+"Room/BOWUGUAN.txt")).Room.value.RoomKey,chinese.roomKey);
  f.put(join(target,"Texture/SceneTexture/Shelf.png"),"edited");
  await assert.rejects(run({roomKey:"Side"}),/ASSET_CONFLICT/);
  assert.equal(existsSync(join(target,"Config/GameModules/Shop/Room/Side.txt")),false);
});

test("room edits preserve ES3 source tokens, rekey new objects, and reject mismatched references before saving", async t => {
  const f = fixture(t);
  const tool = await loadTool("edit-mod-room");
  const parent = join(f.cwd, "your_mods", "edit_test");
  const config = join(parent, "Project_Depersonal/Assets/Resources/Config/GameModules/Shop");
  f.put(join(config, "ModuleForm.txt"), '{"Module":{"value":{"ModuleKey":"Shop"}}}');
  const file = join(config, "Room/Front.txt");
  const source = replacing => `{
    "Room": {"value":{"RoomKey":"Front","ModuleKey":"Shop"}},
    "Design": {"value":{"name":"DesignRoot","_ES3Ref":"1","transformID":2,
      "components":[{"__type":"Transform","_ES3Ref":"2","goID":1}],
      "children":[{"name":"Box","_ES3Ref":"9223372036854775806","transformID":${replacing},
        "wide":9223372036854775807,"components":[{"__type":"Transform","_ES3Ref":"9223372036854775805",
          "goID":9223372036854775806,"parent":{"_ES3Ref":"2"},"localPosition":{"x":0,"y":0,"z":0}},
          {"__type":"UnityEngine.SpriteRenderer","_ES3Ref":"7","goID":9223372036854775806,"sprite":{"_ES3Ref":"8000000000000000010"}}],
        "children":[]}] }},
    "PathFindScript":{"value":"AQID"}
  }`;
  const bad = source("9223372036854775000");
  f.put(file, bad);
  const ctx = { cwd:f.cwd, sessionManager:{ getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:parent}}] } };
  const params = { modDir:parent, moduleKey:"Shop", roomKey:"Front" };
  const run = operations => tool.execute("edit", { ...params, operations }, undefined, undefined, ctx);
  const ref = "9223372036854775806";
  const move = { op:"move", nodeRef:ref, position:{x:2,y:0,z:0} };
  const rejected = await run([move]);
  assert.match(rejected.content[0].text, /^FAIL: Room validation failed/);
  assert.equal(readFileSync(file,"utf8"),bad);
  f.put(file,source("9223372036854775805"));
  const clone = { op:"clone", nodeRef:ref, parentRef:"1", name:"Spare", position:{x:3,y:0,z:0} };
  const result = await run([move,clone]);
  assert.equal(result.content[0].text,'PASS: Room saved.\nMoved "Box" from (0, 0) to (2, 0).\nAdded "Spare" at (3, 0).');
  const text = readFileSync(file,"utf8");
  const {parseEs3} = await import("./es3.ts");
  const [box,spare] = parseEs3(text).Design.value.children;
  assert.equal(box.transformID,"9223372036854775805");
  assert.equal(box.components[0].localPosition.x,2);
  assert.match(text,/"wide"\s*:\s*9223372036854775807/);
  assert.notEqual(spare._ES3Ref,ref);
  assert.equal(spare.components[0].goID,spare._ES3Ref);
  assert.equal(spare.components[0]._ES3Ref,spare.transformID);
  assert.equal(spare.components[1].sprite._ES3Ref,"8000000000000000010");
  assert.equal(result.structuredContent.roomStructure.nodes.find(n=>n.ref===spare._ES3Ref).localPosition.x,3);
});

test("room tools route embedded button events to the scene component and preserve the binding", async t => {
  const f = fixture(t, false);
  const modDir = join(f.cwd, "your_mods", "phone");
  const file = "GameModules/Shop/Room/Phone.txt";
  const saved = join(modDir, "Project_Depersonal/Assets/Resources/Config", file);
  const node = {
    _ES3Ref:"4803216440849273204", goID:"3", Key:"Note",
    EventData:{Triggers:[{Type:3, ConfigFuncs:[{__type:"GamePlayEvent.TextParserOption,Project.Scripts.Runtime",Content:"Read"}], ConfigChecks:[]}]},
  };
  const copy = structuredClone(node);
  copy.EventData.Triggers[0].ConfigFuncs[0].Content = "Stale";
  const ref = {_ES3Ref:node._ES3Ref};
  const source = JSON.stringify({
    Room:{value:{__type:"VisualRoomConfig,Assembly-CSharp",RoomKey:"Phone",ModuleKey:"Shop"}},
    Design:{value:{name:"Root",_ES3Ref:"1",components:[
      {__type:"SceneObjectBindComponent,Project.Scripts.Runtime",_ES3Ref:"2",goID:"1",NodeList:[copy,ref]},
    ],children:[{name:"Button",_ES3Ref:"3",components:[{__type:"MOD_Data_Node,Project.Scripts.Runtime",...node}]}]}},
  });
  f.put(saved, source);
  const tool = await loadTool("edit-mod-room");
  const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:modDir}}]}};
  const run = async args => (await tool.execute("edit", {modDir,file,...args}, undefined, undefined, ctx)).structuredContent;
  const alias = ["Design","value","components",0,"NodeList",0];
  const owner = ["Design","value","children",0,"components",0];
  const trigger = ["EventData","Triggers",0];
  const content = [...trigger,"ConfigFuncs",0,"Content"];
  assert.equal((await run({path:[...alias,...content]})).value, "Read");
  assert.equal((await run({path:alias})).value.__type,"MOD_Data_Node,Project.Scripts.Runtime");
  assert.equal(readFileSync(saved,"utf8"),source);
  const changes = [
    {op:"set",path:[...alias,...content],value:"Inspect"},
    {op:"set",path:[...owner,...trigger,"ConfigChecks"],value:[{__type:"RecordCheck,Project.Scripts.Runtime",State:1}]},
  ];
  const result = await run({operations:changes});
  assert.deepEqual(result.changes.map(change=>change.path), [[...owner,...content], changes[1].path]);
  const design = JSON.parse(readFileSync(saved,"utf8")).Design.value;
  const primary = design.children[0].components[0];
  const [embedded, link] = design.components[0].NodeList;
  assert.equal(primary.EventData.Triggers[0].ConfigFuncs[0].Content, "Inspect");
  assert.deepEqual(primary.EventData.Triggers[0].ConfigChecks, changes[1].value);
  assert.deepEqual(embedded.EventData, primary.EventData);
  assert.equal(embedded.__type, undefined);
  assert.deepEqual(link, ref);
});

test("place_npc registers an active character in design coordinates and preserves its ref on retry", async t => {
  const f = fixture(t);
  const parent = join(f.cwd, "your_mods", "npc_test");
  const config = join(parent, "Project_Depersonal/Assets/Resources/Config");
  f.put(join(config,"Game/Charator/custom.txt"), JSON.stringify({Data:{value:{
    CharacterId:345,ModelPathReference:{ReferenceType:10002,Key:"TestPrefab"}}}}));
  const roomFile = join(config, "GameModules/Shop/Room/Front.txt");
  f.put(join(config,"GameModules/Shop/ModuleForm.txt"),'{"Module":{"value":{"ModuleKey":"Shop"}}}');
  const transform = (id,goID,x,y) => ({__type:"Transform",_ES3Ref:id,goID,localPosition:{x,y,z:0},
    localScale:{x:1,y:1,z:1},localRotation:{x:0,y:0,z:0,w:1}});
  const common = {name:"Common",active:true,_ES3Ref:"3",transformID:"4",components:[
    {...transform("4","3",5,1),parent:{_ES3Ref:"2"}}],children:[]};
  f.put(roomFile, JSON.stringify({Room:{value:{RoomKey:"Front",NpcKeys:[]}},Design:{value:{
    name:"DesignRoot",active:false,_ES3Ref:"1",transformID:"2",components:[transform("2","1",0,0),
      {__type:"MapRoomDesignRoot,Assembly-CSharp",_ES3Ref:"5",goID:"1",Common:{_ES3Ref:"4"}}],children:[common]}}}));
  const edit = await loadTool("edit-mod-room");
  const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:parent}}]}};
  const run = (operations,target={moduleKey:"Shop",roomKey:"Front"}) =>
    edit.execute("qa",{modDir:parent,...target,operations},undefined,undefined,ctx);
  const op = {op:"place_npc",roleKey:"Tailor",roleConfigId:345,position:{x:1,y:2,z:0}};
  const old = readFileSync(roomFile,"utf8");
  await assert.rejects(run([op,{...op,roleConfigId:2147483648}]),/INVALID_NPC/);
  assert.equal(readFileSync(roomFile,"utf8"),old);
  const target = {file:"GameModules/Shop/Room/Front.txt"};
  const linkType = process.platform==="win32"?"junction":"dir";
  const linked = join(config,"Game/Charator/linked");
  symlinkSync(f.gameDir,linked,linkType);
  await assert.rejects(run([op],target),/Link or special file/);
  rmSync(linked);
  const unrelated = join(config,"Game/OtherTable");
  symlinkSync(f.gameDir,unrelated,linkType);
  const saved = (await run([op,op],target)).structuredContent;
  rmSync(unrelated);
  assert.deepEqual(saved.text.split("\n").slice(0,3),['PASS: Room saved.','Added "Tailor" at (1, 2).','Updated "Tailor" at (1, 2).']);
  assert.match(saved.text,/PARTIAL: Room preview unavailable\./);
  assert.equal(saved.changes[0].nodeRef,saved.changes[1].nodeRef);
  assert.equal(saved.roomStructure.npcs.length,1);
  const npc = saved.roomStructure.npcs[0];
  assert.equal(npc.ref,saved.changes[0].nodeRef);
  assert.deepEqual(npc.position,op.position);
  assert.equal(npc.active,true);
  assert.equal(npc.hideOnCreate,false);
  assert.equal(npc.modelKey,"TestPrefab");
  const data = JSON.parse(readFileSync(roomFile,"utf8"));
  assert.deepEqual(data.Room.value.NpcKeys,["Tailor"]);
  assert.equal(data.Design.value.active,false);
  const child = data.Design.value.children[0].children[0];
  assert.deepEqual(child.components[0].localPosition,{x:-4,y:1,z:0});
  assert.equal(child.components[1].RoleConfigId,345);
  const reopened = await run(undefined);
  assert.equal(reopened.content.length,1);
  assert.equal(reopened.structuredContent.roomStructure.npcs[0].active,true);
  data.Design.value.children[0].active = false;
  f.put(roomFile,JSON.stringify(data));
  await assert.rejects(run([op],target),/INVALID_NPC_PARENT/);
  assert.equal(readFileSync(roomFile,"utf8"),JSON.stringify(data));
  f.put(f.stateFile,JSON.stringify({gameDir:f.gameDir}));
  const prior=readFileSync(roomFile,"utf8");
  await assert.rejects(run([{...op,roleConfigId:987654}]),/CHARACTER_NOT_FOUND/);
  assert.equal(readFileSync(roomFile,"utf8"),prior);
});

test("cloning a self-linked prop moves its embedded pose but leaves bare references bare", async () => {
  const {draftScene} = await jiti.import(join(root,".pi/lib/edit-room.ts"));
  const tr = {__type:"Transform",_ES3Ref:"4",goID:"3",parent:{_ES3Ref:"2"},localPosition:{x:1,y:2,z:0}};
  const prop = {name:"Sink",_ES3Ref:"3",transformID:"4",components:[tr]};
  prop.components.push({__type:"MOD_Data_Node",_ES3Ref:"5",goID:"3",
    Trans_Nodes:[structuredClone(prop),{_ES3Ref:"3"}]});
  const parent = {name:"Room",_ES3Ref:"6",components:[{__type:"Transform",_ES3Ref:"7"}],children:[]};
  const source = JSON.stringify({Design:{value:{name:"Root",_ES3Ref:"1",
    components:[{__type:"Transform",_ES3Ref:"2"}],children:[prop,parent]}}});
  const operation = {op:"clone",nodeRef:"3",parentRef:"6",name:"Second sink",position:{x:4,y:5,z:0}};
  const draft = await draftScene({params:{source,branch:0,operation}});
  const [original, group] = JSON.parse(draft.source).Design.value.children;
  assert.deepEqual(original, prop);
  const added = group.children[0];
  const [copy, bare] = added.components[1].Trans_Nodes;
  assert.equal(copy.name, operation.name);
  assert.deepEqual(copy.components[0].localPosition, operation.position);
  assert.deepEqual(copy.components[0].parent, {_ES3Ref:"7"});
  assert.equal(copy._ES3Ref, added._ES3Ref);
  assert.deepEqual(bare,{_ES3Ref:added._ES3Ref});
});

test("room removal checks each binding once and scopes instance IDs to the selected root", async () => {
  const {checkRemoval} = await jiti.import(join(root,".pi/lib/room-removal.ts"));
  const npc = {name:"Tailor",_ES3Ref:"3",components:[
    {__type:"MOD_Data_Npc",_ES3Ref:"4",goID:"3",RoleKey:"Tailor"},
  ]};
  const interaction = {_ES3Ref:"6",goID:"5",BindNpc:"Tailor"};
  const binding = {__type:"SceneObjectBindComponent,Project.Scripts.Runtime",NodeList:[{...interaction}]};
  const main = {__type:"MOD_Data_Node,Project.Scripts.Runtime",...interaction};
  const room = {
    Design:{value:{components:[binding],children:[npc,{name:"Ask",_ES3Ref:"5",components:[main]}]}},
    Art:{value:{components:[{__type:"Transform",_ES3Ref:"4"}]}},
  };
  const refs = () => checkRemoval(room,"room",0,npc,["Design","value","children",0],[]).references.map(r=>r.path);
  const path = ["Design","value","children",1,"components",0];
  assert.deepEqual(refs(), [[...path,"BindNpc"]]);
  main.BindNpc = null; // A prior set in the same batch has not been serialized yet.
  assert.deepEqual(refs(), []);
  main.Trans_Nodes = [structuredClone(npc)];
  assert.deepEqual(refs(), [[...path,"Trans_Nodes",0,"_ES3Ref"]]);
});

test("remove checks bindings and scene references before saving any part of a batch", async t => {
  const f = fixture(t);
  const mod = join(f.cwd, "your_mods", "removal");
  const directory = join(mod, "Project_Depersonal/Assets/Resources/Config/GameModules/Shop");
  const file = join(directory, "Room/Shop.txt");
  const form = join(directory, "ModuleForm.txt");
  const node = (name, ref, tr, components, children = []) => ({
    name, _ES3Ref:ref, transformID:tr, active:true, children, components:[
      {__type:"Transform", _ES3Ref:tr, goID:ref, localPosition:{x:0,y:0,z:0},
        localRotation:{x:0,y:0,z:0,w:1}, localScale:{x:1,y:1,z:1}}, ...components],
  });
  const ref = "9223372036854775806";
  const npc = node("Tailor", ref, "4", [{__type:"MOD_Data_Npc,Assembly-CSharp", _ES3Ref:"5",
    Key:"Tailor", RoleKey:"ShopTailor", EventData:{Tags:{Tags:[]}}}]);
  const lamp = node("Lamp", "6", "7", [{__type:"UnityEngine.SpriteRenderer", _ES3Ref:"8", sprite:{_ES3Ref:"901"}}]);
  const talk = node("Talk", "9", "10", [{__type:"MOD_Data_Node", BindNpc:"Tailor", Anchor:{_ES3Ref:"7"}}]);
  const doc = {Room:{value:{RoomKey:"Shop", NpcKeys:["Tailor"]}},
    Design:{value:node("DesignRoot","1","2",[],[npc,lamp,talk])}};
  f.put(file,JSON.stringify(doc));
  const moduleData = {Module:{value:{ModuleKey:"Shop", TargetNpcKey:"ShopTailor"}}};
  f.put(form,JSON.stringify(moduleData));
  const edit = await loadTool("edit-mod-room");
  const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:mod}}]}};
  const run = async operations => (await edit.execute("qa",{modDir:mod,moduleKey:"Shop",roomKey:"Shop",
    operations},undefined,undefined,ctx)).structuredContent;
  const remove = nodeRef => ({op:"remove",nodeRef});
  const move = {op:"move",nodeRef:"6",position:{x:2,y:0,z:0}};
  const keepTalk = {...remove(ref),keepInteractionRefs:["9"]};
  const blocked = await run([move,keepTalk]);
  assert.equal(blocked.blockedRef,ref);
  assert.deepEqual(blocked.references.map(r=>r.kind),["BindNpc","TargetNpcKey"]);
  assert.ok(blocked.references[1].file.endsWith("/ModuleForm.txt"));
  assert.equal(blocked.preview,undefined);
  assert.equal(readFileSync(file,"utf8"),JSON.stringify(doc));
  await t.test("known room and Editor draft check only this module and shared records for NPC references", async t => {
    const {draftScene} = await jiti.import(join(root,".pi/lib/edit-room.ts"));
    const other = join(directory,"../Other");
    const shared = join(directory,"../../Game/Buff/global.txt");
    f.put(shared,JSON.stringify({Data:{value:{TargetNpcKey:"ShopTailor"}}}));
    symlinkSync(f.gameDir,other,process.platform==="win32"?"junction":"dir");
    t.after(()=>{ rmSync(other); rmSync(shared); });
    const result = (await edit.execute("qa",{modDir:mod,file:"GameModules/Shop/Room/Shop.txt",
      operations:[keepTalk]},undefined,undefined,ctx)).structuredContent;
    const draft = await draftScene({cwd:f.cwd,modRoot:mod,filePath:file,params:{source:JSON.stringify(doc),branch:0,operation:keepTalk}});
    for (const check of [result,draft]) {
      assert.ok(check.references.some(r=>r.file.endsWith("/Game/Buff/global.txt")));
      assert.ok(check.references.some(r=>r.file.endsWith("/Shop/ModuleForm.txt")));
    }
  });
  const reference = (await run([remove("6")])).references[0];
  assert.equal(reference.value,"7"); // Points at the Transform rather than the GameObject.
  assert.equal(reference.node,"Talk");
  await assert.rejects(run([remove("9")]),/INVALID_REMOVE_TARGET/);
  await assert.rejects(run([remove("1")]),/INVALID_REMOVE_TARGET/);
  moduleData.Module.value.TargetNpcKey = "";
  f.put(form,JSON.stringify(moduleData));
  const cleared = {op:"set",path:blocked.references[0].path,value:null};
  const review = await run([cleared,{...remove(ref),keepInteractionRefs:["10"]}]);
  assert.match(review.text,/^WARN:/);
  assert.deepEqual(review.samePositionInteractions.map(i=>i.ref),["9"]);
  assert.equal(readFileSync(file,"utf8"),JSON.stringify(doc));
  const result = await run([cleared,keepTalk]);
  assert.deepEqual(result.roomStructure.npcs,[]);
  assert.deepEqual(JSON.parse(readFileSync(file,"utf8")).Room.value.NpcKeys,[]);
  const remaining = readFileSync(file,"utf8");
  await assert.rejects(run([remove(ref)]),/INVALID_NODE/);
  assert.equal(readFileSync(file,"utf8"),remaining);
});

test("remove finds separate interactions by room coordinates across visible layouts", async t => {
  const {checkRemoval} = await jiti.import(join(root,".pi/lib/room-removal.ts"));
  let id = 1;
  function node(name, x = 0, parts = [], children = [], y = 0, z = 0) {
    const ref = String(id++), tr = String(id++);
    return {name, active:true, _ES3Ref:ref, transformID:tr, children, components:[
      {__type:"Transform", _ES3Ref:tr, goID:ref, localPosition:{x,y,z},
        localRotation:{x:0,y:0,z:0,w:1}, localScale:{x:1,y:1,z:1}}, ...parts]};
  }
  const interact = {__type:"MOD_Data_Node",EventData:{Tags:{Tags:[{TipTitle:"Open box"}]}}};
  const box = node("Box",0.3,[{__type:"UnityEngine.SpriteRenderer",sprite:{_ES3Ref:"1000"}}]);
  const click = node("Click",0.2,[interact]);
  const door = node("Exit",0.3,[{__type:"MOD_Data_Door"}]);
  const off = {...node("Disabled",0.3,[interact]),active:false};
  const otherBox = node("Branch prop",0.3,box.components.slice(1));
  const a = node("A",0,[],[node("Offset",0.1,[],[click]),node("Nearby",0.3001,[interact]),
    node("Below",0.3,[interact],[],0,1),node("Spawn",0.3,[{__type:"MOD_Data_Node",IsBornNode:true}]),off,otherBox]);
  const b = node("B",0,[],[door]);
  const branches = {__type:"MapRoomDesignRoot,Assembly-CSharp", Branchs:[a,b].map(n=>({_ES3Ref:n.transformID}))};
  const room = {Design:{value:node("Design",0,[branches],[box,a,b])},
    Room:{value:{ArtBranchConfig:[{BranchId:0},{BranchId:1}]}}};
  const hits = (target,path) => checkRemoval(room,"room",0,target,path,[]).samePositionInteractions;
  const common = hits(box,["Design","value","children",0]);
  assert.deepEqual(common.map(i=>[i.ref,i.branchId]),[[click._ES3Ref,0],[door._ES3Ref,1]]);
  assert.deepEqual(common[0].titles,["Open box"]);
  assert.deepEqual(hits(otherBox,["Design","value","children",1,"children",5]).map(i=>i.ref),[click._ES3Ref]);

  await t.test("delete only reviewed interaction refs after checking the entire selection", async t => {
    const f = fixture(t), mod = join(f.cwd,"your_mods","joint_remove");
    const modules = join(mod,"Project_Depersonal/Assets/Resources/Config/GameModules");
    const file = join(modules,"M/Room/R.txt");
    const external = join(modules,"Other/ModuleForm.txt");
    Object.assign(door.components[1],{Key:"ExitDoor",SelfKey:"Exit"});
    Object.assign(room.Room.value,{RoomKey:"R",NodeKeys:["ExitDoor"],DoorKeys:["ExitDoor"]});
    // A reference from another selected node is internal to the deletion.
    click.components[1] = {...interact, EventData:{...interact.EventData, Triggers:[{Target_Node:{TargetNodeKey:"ExitDoor"}}]}};
    f.put(file,JSON.stringify(room));
    f.put(join(modules,"M/ModuleForm.txt"),JSON.stringify({Module:{value:{ModuleKey:"M"}}}));
    const tool = await loadTool("edit-mod-room");
    const ctx = {cwd:f.cwd,sessionManager:{getEntries:()=>[{type:"custom",customType:"mod",data:{modPath:mod}}]}};
    symlinkSync(modules, join(modules, "../Voice"), process.platform === "win32" ? "junction" : "dir");
    const run = async (options, earlier=[]) => (await tool.execute("edit",{modDir:mod,file:"GameModules/M/Room/R.txt",
      operations:[...earlier,{op:"remove",nodeRef:box._ES3Ref,...options}]},undefined,undefined,ctx)).structuredContent;
    const removeInteractionRefs = common.map(p=>p.ref);
    await assert.rejects(run({removeInteractionRefs:[off._ES3Ref]}),/INVALID_REMOVE_TARGET/);
    await assert.rejects(run({removeInteractionRefs,keepInteractionRefs:[click._ES3Ref]}),/INVALID_REMOVE_TARGET/);
    assert.match((await run({removeInteractionRefs:[click._ES3Ref]})).text,/^WARN:/);
    const blockedByKept = await run({removeInteractionRefs:[door._ES3Ref],keepInteractionRefs:[click._ES3Ref]});
    assert.ok(blockedByKept.references.some(r=>r.targetRef===door._ES3Ref && r.node==="Click"));
    const externalForm = {Module:{value:{ModuleKey:"Other",Target_Node:{TargetNodeKey:"MapRoot_1/Design/A/Offset/Click"}}},
      ModuleRecord:{value:{TaskChainConfigs:[{Nodes:[{NodeKey:"ExitDoor",TargetNodeKeys:["ExitDoor"]}]}]}}};
    f.put(external,JSON.stringify(externalForm));
    const blocked = await run({removeInteractionRefs},[{op:"move",nodeRef:off._ES3Ref,position:{x:2,y:0,z:0}}]);
    assert.match(blocked.text,/^FAIL:/);
    assert.deepEqual(blocked.references.map(r=>[r.kind,r.targetRef]),[["TargetNodeKey",click._ES3Ref]]);
    assert.ok(blocked.references[0].file.endsWith("/Other/ModuleForm.txt"));
    const {draftScene} = await jiti.import(join(root,".pi/lib/edit-room.ts"));
    const draft = await draftScene({cwd:f.cwd,modRoot:mod,filePath:file,params:{source:JSON.stringify(room),branch:0,
      operation:{op:"remove",nodeRef:box._ES3Ref,removeInteractionRefs}}});
    assert.ok(draft.references.some(r=>r.file.endsWith("/Other/ModuleForm.txt")));
    assert.equal(blocked.preview,undefined);
    assert.equal(readFileSync(file,"utf8"),JSON.stringify(room));
    externalForm.Module.value.Target_Node.TargetNodeKey = "";
    f.put(external,JSON.stringify(externalForm));
    const saved = await run({removeInteractionRefs});
    assert.match(saved.text,/^PASS: Room saved/);
    assert.deepEqual(new Set(saved.changes.map(c=>c.nodeRef)),new Set([box._ES3Ref,...removeInteractionRefs]));
    assert.ok(saved.roomStructure.interactions.some(i=>i.isBornNode));
    assert.ok(saved.roomStructure.nodes.some(n=>n.ref===otherBox._ES3Ref));
    assert.deepEqual(JSON.parse(readFileSync(file,"utf8")).Room.value.NodeKeys,[]);
    assert.deepEqual(JSON.parse(readFileSync(file,"utf8")).Room.value.DoorKeys,[]);
  });
});

test("place_prop copies a visible sprite at room coordinates without copying gameplay", async t => {
  const f = fixture(t);
  const tool = await loadTool("edit-mod-room");
  const parent = join(f.cwd, "your_mods", "prop_test");
  const config = join(parent, "Project_Depersonal/Assets/Resources/Config/GameModules/M");
  const file = join(config, "Room/R.txt");
  const ctx = {cwd:f.cwd, sessionManager:{getEntries:()=>[{type:"custom", customType:"mod", data:{modPath:parent}}]}};
  const run = operations => tool.execute("edit", {modDir:parent,moduleKey:"M",roomKey:"R",operations}, undefined, undefined, ctx);
  let next = 9007199254740993n;
  const id = () => String(next++);
  function node(name, parentTransform, types = []) {
    const goID = id(), transformID = id();
    const tr = {__type:"Transform",_ES3Ref:transformID,goID,localPosition:{x:0,y:0,z:0},
      localScale:{x:1,y:1,z:1},localRotation:{x:0,y:0,z:0,w:1},parent:{_ES3Ref:parentTransform}};
    return {name,_ES3Ref:goID,transformID,children:[],components:[tr,...types.map(c=>({...c,_ES3Ref:id(),goID}))]};
  }
  const root = node("Root","0"), shelf = node("Shelf",root.transformID);
  Object.assign(shelf.components[0], {localScale:{x:2,y:3,z:1},localPosition:{x:6,y:-2,z:0},
    localRotation:{x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2}});
  const renderer = {__type:"UnityEngine.SpriteRenderer",sprite:{_ES3Ref:"9223372036854775800"}};
  const box = node("Box",shelf.transformID,[renderer,{__type:"UnityEngine.BoxCollider2D"}]);
  const spawn = node("Spawn",box.transformID,[{__type:"MOD_Data_Node",IsBornNode:true,Key:"SpawnPoint"},renderer]);
  box.children.push(spawn);
  shelf.children.push(box);
  root.children.push(shelf);
  f.put(join(config,"ModuleForm.txt"),JSON.stringify({Module:{value:{ModuleKey:"M"}}}));
  f.put(file,JSON.stringify({Room:{value:{ModuleKey:"M",RoomKey:"R"}},Design:{value:root}}));
  const before = readFileSync(file,"utf8");
  const op = {op:"place_prop",nodeRef:box._ES3Ref,name:"Toolbox",position:{x:-3,y:2,z:4}};
  const read = await run(undefined);
  assert.deepEqual(read.structuredContent.roomStructure.props.map(p=>p.ref),[box._ES3Ref]);
  assert.equal(read.structuredContent.roomStructure.interactions[0].ref,spawn._ES3Ref);
  await assert.rejects(run([op,{...op,nodeRef:spawn._ES3Ref}]),/INVALID_PROP/);
  await assert.rejects(run([{...op,op:"clone",nodeRef:spawn._ES3Ref,parentRef:root._ES3Ref}]),/spawn point/);
  assert.equal(readFileSync(file,"utf8"),before);
  const saved = await run([op]);
  assert.equal(saved.content[0].text,'PASS: Room saved.\nAdded "Toolbox" at (-3, 2, 4).');
  const placed = saved.structuredContent.roomStructure.props.find(p=>p.ref===saved.structuredContent.changes[0].nodeRef);
  for (const axis of ["x","y","z"]) assert.ok(Math.abs(placed.position[axis]-op.position[axis])<1e-10);
  const copy = JSON.parse(readFileSync(file,"utf8")).Design.value.children[0].children[1];
  assert.deepEqual(copy.components.map(c=>c.__type),["Transform","UnityEngine.SpriteRenderer"]);
  assert.equal(copy.components[1].sprite._ES3Ref,renderer.sprite._ES3Ref);
  assert.equal(copy.children.length,0);
  assert.notEqual(copy._ES3Ref,box._ES3Ref);
  assert.equal((await run(undefined)).structuredContent.roomStructure.interactions.length,1);
  const moving = {op:"move", nodeRef:placed.ref, position:{x:1.5,y:0.5,z:1}};
  const removed = await run([moving, {...moving,position:{x:2,y:1,z:1}}, {op:"remove",nodeRef:placed.ref}]);
  assert.deepEqual(removed.content[0].text.split("\n"),[
    "PASS: Room saved.", 'Moved "Toolbox" from (-3, 2, 4) to (4.5, 1, 1).',
    'Moved "Toolbox" from (4.5, 1, 1) to (3, 2, 1).', 'Removed "Toolbox" from (3, 2, 1).',
  ]);

  // Reuse the ref in a different source room: its sprite and its parent basis
  // must come from the chosen room, even when the destination also has that ref.
  await call("set-game-dir", f, { path:f.gameDir });
  const resources = join(f.assets,"DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources");
  const sourceConfig = join(resources,"Config");
  const roomFile = join(sourceConfig,"GameModules/Hardware/Room/Counter.txt");
  f.put(roomFile, JSON.stringify({Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"Counter",
    ArtBranchConfig:[{BranchId:2,BranchSceneKey:"ShopArt"}]}}}));
  const template = join(sourceConfig,"Game/SceneTemplate/ShopArt.txt");
  box.components.push({__type:"MOD_Data_Node",Key:"DonorStory",EventData:{Tags:{Tags:[{}]}}},
    {__type:"CustomSpriteRenderEditor",_ES3Ref:id(),goID:box._ES3Ref,Config:{SpriteTexture:{Key:"DonorBox",ReferenceType:1021}}});
  box.components[1].opaqueWide = "BARE_INT";
  const sourceText = JSON.stringify({Data:{value:{TemplateName:"ShopArt"}}, SceneTemplate:{value:root}})
    .replace('"BARE_INT"','9223372036854775806');
  f.put(template,sourceText);
  const png = "Texture/SceneTexture/Toolbox.png", payload = Buffer.from([1,2,3]);
  const registry = join(sourceConfig,"InternalConfigure.txt");
  f.put(registry,'{"ResourceReferenceConfigure":{"value":{"ResourceMap":{1021:[{"Key":"DonorBox","Path":"Resources/Texture/SceneTexture/Toolbox","Ext":".png"}]}}}}');
  f.put(join(resources,png),payload);
  const {roomIdentity, positionInRoot} = await import("../../tools/room-layout.ts");
  const external = {...op,sourceRoomId:roomIdentity(f.assets,roomFile,2)};
  const prior = readFileSync(file,"utf8");
  await assert.rejects(run([{...external,sourceRoomId:roomIdentity(f.assets,roomFile,1)}]),/INVALID_ROOM_ID/);
  await assert.rejects(run([external,{...external,nodeRef:spawn._ES3Ref}]),/INVALID_PROP/);
  assert.equal(readFileSync(file,"utf8"),prior);
  const destination = join(parent,"Project_Depersonal/Assets/Resources");
  f.put(join(destination,png),"conflict");
  await assert.rejects(run([external]),/ASSET_CONFLICT/);
  assert.equal(readFileSync(file,"utf8"),prior);
  rmSync(join(destination,png));
  const imported = await run([external]);
  assert.match(imported.content[0].text,/^PASS/);
  assert.deepEqual(readFileSync(join(destination,png)),payload);
  assert.match(readFileSync(join(destination,"Config/InternalConfigure.txt"),"utf8"),/DonorBox/);
  const fresh = imported.structuredContent.roomStructure.props.find(p=>p.ref===imported.structuredContent.changes[0].nodeRef);
  assert.equal(fresh.resourceKey,"DonorBox");
  assert.deepEqual(fresh.position,op.position);
  const importedFile = readFileSync(file,"utf8");
  assert.match(importedFile,/"opaqueWide"\s*:\s*9223372036854775806/);
  assert.doesNotMatch(importedFile,/DonorStory/);
  const group = JSON.parse(importedFile).Design.value.children.at(-1);
  const leaf = group.children[0];
  assert.equal(leaf._ES3Ref,fresh.ref);
  assert.deepEqual(leaf.children,[]);
  assert.deepEqual(leaf.components.map(c=>c.__type),["Transform","UnityEngine.SpriteRenderer","CustomSpriteRenderEditor"]);
  for (const axis of [{x:1,y:0,z:0},{x:0,y:1,z:0}]) {
    const tr = {...shelf.components[0],localPosition:op.position};
    assert.deepEqual(positionInRoot(axis,[null,group.components[0],leaf.components[0]]),positionInRoot(axis,[null,tr]));
  }
  assert.equal(readFileSync(template,"utf8"),sourceText);
});
