import { findRoomContent } from "../tools/find-room-content.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs, {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseEs3 } from "../.pi/lib/room-design.ts";
import { quoteEs3String } from "../.pi/lib/es3.ts";
import { es3Document } from "../.pi/lib/es3-document.ts";
import { appIdFor, readModRepoConfig, workshopPath } from "../.pi/lib/game-paths.ts";
import { liveGame } from "./live-game.mjs";

const encodeRegistry = value => es3Document("{}").encode(value);

// Load the registration code in an isolated process without a desktop install.
const extensionDir = new URL("../.pi/extensions/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/")) {
      if (specifier === "typebox") {
        return {
          url: "data:text/javascript,export const Type = { Boolean: (options) => options, Object: (properties) => ({ properties }), String: (options) => options, Optional: (value) => value, Array: (item, options) => ({ item, ...options }) };",
          shortCircuit: true,
        };
      }
      if (specifier.startsWith("../lib/") || specifier.startsWith("./")) {
        return nextResolve(specifier.endsWith(".ts") ? specifier : `${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
const tools = new Map();
try {
  for (const source of ["mod-lint.ts", "mod-install.ts", "check-es3-file.ts"]) {
    const { default: register } = await import(new URL(source, extensionDir));
    register({ on() {}, registerTool: (tool) => tools.set(tool.name, tool) });
  }
} finally {
  hooks.deregister();
}

const project = "Project_Depersonal";
const installRecord = ".pi-mod.json";
const config = join(project, "Assets", "Resources", "Config");
const gameRepoConfig = JSON.parse(readFileSync(new URL("../mod-repo.json", import.meta.url), "utf8"));
const modulePath = join(config, "GameModules", "Station", "ModuleForm.txt");
const room = join(config, "GameModules", "Station", "Room", "WaitingRoom.txt");
const roomText = `{
  "Room": {"__type": "BaseRoomConfig,Assembly-CSharp", "value": {
    "__type": "TextRoomConfig,Assembly-CSharp", "ModuleKey": "Station", "RoomKey": "WaitingRoom",
    "Dialogue": "请听\u0009下一班火车的广播：\\“旅客请注意\\”",
    "UnknownFutureField": {"reference": 99999999999999999}
  }},
  "Design": {"__type": "GameObject", "value": {"name": "DesignRoot"}}
}
`;

function write(parent, relative, contents) {
  const path = join(parent, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function form(parent, roomKey = "WaitingRoom") {
  write(
    parent,
    modulePath,
    JSON.stringify({
      Module: {
        __type: "BaseSheetData,Assembly-CSharp",
        value: {
          __type: "ModuleConfig,Assembly-CSharp",
          ModuleKey: "Station",
          Stages: [{ Rooms: [{ DataKey: roomKey }] }],
        },
      },
    }),
  );
}

// A room whose design carries one MOD_Data_MapNode per direct room target, in
// the shape EnterRoomOption.Run takes when Target_Node resolves to no node.
// `nodeTypes` is one node type for every point, or one per point.
function mapRoomText(roomKey, targetKeys, nodeTypes = 1) {
  return JSON.stringify({
    Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
      __type: "TextRoomConfig,Assembly-CSharp", ModuleKey: "Station", RoomKey: roomKey,
    } },
    Design: { __type: "GameObject", value: {
      name: "DesignRoot",
      children: [{
        name: "Points",
        children: targetKeys.map((target, index) => ({
          name: "Point" + index,
          children: [],
          components: [
            { __type: "Transform,UnityEngine" },
            { __type: "MOD_Data_MapNode,Assembly-CSharp", NodeType: Array.isArray(nodeTypes) ? nodeTypes[index] : nodeTypes, EnterRoomOpt: {
              RoomKey: target,
              Target_Node: { IsHero: false, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null },
            } },
          ],
        })),
      }],
    } },
  });
}

// A room whose one MOD_Data_Node carries EventData tags. The tags hold the
// action slots the TouchTriggerConfig reader loads; `doors` are MOD_Data_Door
// components of the same room, which Run searches for a connecting door after
// it has resolved RoomKey to a loaded target room.
function eventRoomText(roomKey, tags, doors = []) {
  return JSON.stringify({
    Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
      __type: "TextRoomConfig,Assembly-CSharp", ModuleKey: "Station", RoomKey: roomKey,
      DoorKeys: doors,
    } },
    Design: { __type: "GameObject", value: {
      name: "DesignRoot",
      children: [{ name: "Nodes", children: [{
        name: "EventNode",
        children: [],
        components: [
          { __type: "Transform,UnityEngine" },
          { __type: "MOD_Data_Node,Assembly-CSharp", Key: "EventNode",
            EventData: { Tags: { Tags: tags } } },
          ...doors.map(Key => ({ __type: "MOD_Data_Door,Assembly-CSharp", Key })),
        ],
      }] }],
    } },
  });
}

function fixture(t, { populate = true, modName = "night_train" } = {}) {
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "depersonal-native-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const parent = join(cwd, "your_mods", modName);
  mkdirSync(parent, { recursive: true });
  if (populate) {
    form(parent);
    write(parent, room, roomText);
    write(parent, join(dirname(room), ".txt"), roomText.replace('"WaitingRoom"', "null"));
    write(parent, join(dirname(room), ".txt.rtmeta"), Buffer.from([255, 0, 125]));
    write(parent, join(project, "Project.rtmeta"), Buffer.from([0, 255, 0, 120]));
    write(parent, join(project, "Assets", "Scene.rtscene"), Buffer.from([1, 4, 9]));
    mkdirSync(join(parent, project, "Values"));
  }
  return { cwd, parent };
}

function installFixture(t, options) {
  const { cwd, parent } = fixture(t, options);
  const gameDir = join(cwd, "steamapps", "common", "Depersonalization");
  const isMac = process.platform === "darwin";
  const dataDir = isMac
    ? join(gameDir, "Depersonalization.app", "Contents", "Resources", "Data")
    : join(gameDir, "Depersonalization-Release_Data");
  const assets = join(dataDir, "StreamingAssets");
  const installRoot = join(assets, "ExtraUGCProject");
  const targetDir = join(installRoot, basename(parent));
  write(gameDir, isMac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "");
  write(dataDir, join("Managed", "Assembly-CSharp.dll"), "");
  const managedDir = join(dataDir, "Managed");
  mkdirSync(join(assets, "Game"), { recursive: true });
  write(cwd, "mod-repo.json", JSON.stringify({
    ...gameRepoConfig,
    game: { ...gameRepoConfig.game, installDirHint: { windows: gameDir, mac: gameDir } },
  }));
  write(cwd, ".gamer-agent.local.json", JSON.stringify({ gameDir }));
  return { cwd, parent, gameDir, managedDir, installRoot, targetDir };
}

const installTest = process.platform === "win32" || process.platform === "darwin" ? test : test.skip;


function run(name, cwd, modDir, bound, gameHelper = false) {
  const entries = [];
  if (bound) entries.push({ type: "custom", customType: "mod", data: { modPath: bound } });
  if (gameHelper) entries.push({ type: "custom", customType: "game-helper" });
  const getEntries = () => entries;
  return tools.get(name).execute("test", { modDir }, undefined, undefined, { cwd, sessionManager: { getEntries } });
}

// These fixtures exercise actual files, including transitions back to a removed game directory.
function validateInstallation(cwd, modDir) {
  const installed = existsSync(join(cwd, ".gamer-agent.local.json"));
  return tools.get("validate_mod").execute("test", { modDir, installed }, undefined, undefined,
    { cwd, sessionManager: { getEntries: () => [] } });
}

function output(result) {
  return result.content[0].text;
}

test("project validation walks asset directories without statting every media file", async t => {
  const { cwd, parent } = fixture(t);
  const voice = join(config, "Voice");
  write(parent, join(voice, "line.ogg"), "audio");
  const stat = t.mock.method(fs.promises, "lstat");
  syncBuiltinESMExports();
  try {
    const result = await run("validate_mod", cwd, parent);
    assert.equal(result.details.ok, true, output(result));
    assert.ok(!stat.mock.calls.some(call => call.arguments[0] === join(parent, voice, "line.ogg")));
    symlinkSync(join(parent, project, "Values"), join(parent, voice, "link"), process.platform === "win32" ? "junction" : "dir");
    const blocked = await run("validate_mod", cwd, parent);
    assert.match(output(blocked), /Link or special file.*Voice\/link/);
  } finally {
    stat.mock.restore();
    syncBuiltinESMExports();
  }
});

test("snapshot dependencies distinguish named MDJX models, typed textures and local overrides", async t => {
  const {cwd,parent} = fixture(t,{populate:false});
  const check = () => run("validate_mod",cwd,parent);
  const npc = fields => write(parent,join(config,"Game/Charator/9001.txt"),
    JSON.stringify({Data:{value:{CharacterId:9001,...fields}}}));
  const key = "t-1-正常";
  // A numeric ID can identify different records across tables. Only the referenced table matters.
  for (const [field, table, id] of [
    ["CharacterSkillList","BattleSkill",458488001], ["Bufflist","Buff",458488101],
    ["ItemBagList","Item",458489025], ["ItemEquipmentList","Item",458489050],
    ["ItemWeaponList","Item",458488107],
  ]) {
    npc({[field]:{Ids:[id]}});
    assert.equal((await check()).details.usesMDJX,true,field);
    write(parent,join(config,"Game",table,id+".txt"),JSON.stringify({
      Data:{value:table==="Item" ? {ItemId:id} : {Id:id}}
    }));
    assert.equal((await check()).details.usesMDJX,false,field);
  }
  npc({RoleModeName:"靶场警员"});
  assert.match(output(await check()),/NOTE: This mod references MDJX/);
  write(parent,join(config,"Game/RoleModel/local.txt"),JSON.stringify({
    Data:{value:{ModelName:"靶场警员",AnimationList:[]}}
  }));
  assert.doesNotMatch(output(await check()),/references MDJX/);
  npc({CharacterIconReference:{ReferenceType:1004,Key:key}});
  assert.doesNotMatch(output(await check()),/references MDJX/);
  npc({CharacterIconReference:{ReferenceType:1001,Key:key}});
  assert.match(output(await check()),/NOTE: This mod references MDJX/);
  write(parent,join(config,"InternalConfigure.txt"),JSON.stringify({
    ResourceReferenceConfigure:{value:{ResourceMap:{1001:[{Key:key,Path:"local"}]}}}
  }));
  assert.doesNotMatch(output(await check()),/references MDJX/);
});

installTest("snapshot default validates Mod and MDJX references with a conflicting game configured", async t => {
  const {cwd,parent,installRoot} = installFixture(t,{populate:false});
  const data = value => JSON.stringify({Data:{value}});
  const mod = (name,value) => write(parent,join(config,"Game",name),data(value));
  const validate = (installed) => tools.get("validate_mod").execute("check",{
    modDir:parent,...(installed===undefined?{}:{installed})
  },undefined,undefined,{cwd,sessionManager:{getEntries:()=>[]}});
  const id = 458488900;
  mod("Charator/9001.txt",{CharacterId:9001,MonsterSkillList:{Ids:[id]}});
  write(dirname(installRoot),"Game/MonsterBattleSkill/458488900.txt",data({Id:id,IsCover:true}));
  for (const installed of [undefined,true,false,true,undefined]) {
    const result = await validate(installed);
    const hit = result.details.references.find(ref=>ref.id===id);
    assert.equal(result.details.ok,!installed,output(result));
    if (installed) {
      assert.doesNotMatch(hit.target,/^snapshot:/);
      assert.match(output(result),/IsCover/);
      assert.doesNotMatch(output(result),/NOTE: Snapshot/);
    } else {
      assert.match(hit.target,/^snapshot:27670744-cfg611-code621\/DLCUGCProject\/MDJX\//);
      assert.match(output(result),/NOTE: This mod references MDJX/);
      assert.match(output(result),/NOTE: Snapshot 27670744-cfg611-code621 only/);
    }
  }
  mod("MonsterBattleSkill/local.txt",{Id:id});
  const local = await validate();
  assert.equal(basename(local.details.references.find(ref=>ref.id===id).target),"local.txt");
  assert.doesNotMatch(output(local),/references MDJX/);
  mod("Charator/9001.txt",{CharacterId:9001,MonsterSkillList:{Ids:[987654321]}});
  const missing = await validate();
  assert.match(output(missing),/PARTIAL:/);
  assert.deepEqual(missing.details.errors,[]);
  rmSync(join(cwd,".gamer-agent.local.json"));
  assert.match(output(await validate(true)),/^FAIL: GAME_DIRECTORY_NOT_FOUND/);
});

installTest("factory loads resolve base, DLC and current mod but never unrelated Workshop copies", async t => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t, { populate: false });
  const assets = dirname(installRoot);
  const game = join(config, "Game");
  const data = value => JSON.stringify({ Data: { value } });
  const trait = (id, random = false) => data({ Id: 12, Inherent: [{
    __type: "MOD.TraitEvent.AddMagicOption,Assembly-CSharp", Magic: { Id: id }, IsRandom: random,
  }] });
  const validate = () => validateInstallation(cwd, parent);
  write(parent, join(game, "Trait/12.txt"), trait(300));
  write(parent, join(game, "Magic/local.txt"), data({ Id: 300 }));
  write(assets, "Game/Magic/original.txt", data({ Id: 10 }));
  write(assets, join("DLCUGCProject/MDJX", game, "Magic/shipped.txt"), data({ Id: 11 }));
  for (const [folder, id] of [["3098816861", 12], ["3149119351", 13]]) {
    write(installRoot, join(folder, game, "Magic/workshop.txt"), data({ Id: id }));
    write(parent, join(game, "Trait/12.txt"), trait(id));
    const result = await validate();
    assert.equal(result.details.ok, false, output(result));
    assert.match(output(result), new RegExp("Magic ID " + id + " was not found"));
    assert.equal(result.details.references[0].target, undefined);
  }
  write(installRoot, join("unrelated", game, "Magic/301.txt"), data({ Id: 301 }));
  for (const [id, file] of [[300, "local.txt"], [10, "original.txt"], [11, "shipped.txt"]]) {
    write(parent, join(game, "Trait/12.txt"), trait(id));
    const result = await validate();
    assert.equal(result.details.ok, true, output(result));
    assert.equal(basename(result.details.references[0].target), file);
  }
  write(parent, join(game, "Trait/12.txt"), trait(301));
  assert.match(output(await validate()), /FAIL: .*Magic ID 301/);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.reason, "INVALID_PROJECT");
  assert.equal(existsSync(targetDir), false);
  write(parent, join(game, "Magic/local.txt"), JSON.stringify({ value: { Id: 301 } }));
  assert.match(output(await validate()), /Magic\/local.txt: missing required ES3 load key Data/);
  write(parent, join(game, "Magic/local.txt"), data({ Id: 300 }));
  write(parent, join(game, "Trait/12.txt"), trait(301, true));
  assert.equal((await validate()).details.ok, true);
  write(parent, join(game, "TextModule/story.txt"), JSON.stringify({ TextModule: { value: { ModuleKey: "story" } } }));
  assert.equal((await validate()).details.ok, true);
  rmSync(join(cwd, ".gamer-agent.local.json"));
  write(parent, join(game, "Trait/12.txt"), trait(301));
  const offline = await validate();
  assert.match(output(offline), /PARTIAL:/);
  assert.deepEqual(offline.details.errors, []);
  write(parent, join(game, "Trait/12.txt"), trait(1));
  write(parent, join(game, "Charator/9001.txt"), data({ CharacterId: 9001, MonsterSkillList: { Ids: [458488900] } }));
  const refs = (await validate()).details.references;
  assert.equal(refs.find(r => r.table === "Magic").target, "snapshot:27670744-cfg611-code621/Game/Magic/1.txt");
  assert.match(refs.find(r => r.table === "MonsterBattleSkill").target,
    /^snapshot:27670744-cfg611-code621\/DLCUGCProject\/MDJX\/.+\/MonsterBattleSkill\/458488900.txt$/);
  write(parent, join(game, "Magic/local.txt"), data({ Id: 1 }));
  assert.equal(basename((await validate()).details.references.find(r => r.table === "Magic").target), "local.txt");
});

test("ending collection uses the scoped definition and allows several routes to one ending", async t => {
  const { cwd, parent } = fixture(t);
  const loc = InputText => ({ InputText, TarKey: "" });
  const ending = (title, prose, key = "") => ({
    __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", EndingKey: key, Localization_Name: loc(title),
    ClearText: { Datas: prose.map(loc) },
  });
  const clear = async (...actions) => {
    write(parent, room, eventRoomText("WaitingRoom", [{
      __type: "GamePlayTag.GameTag,Assembly-CSharp",
      Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: actions },
    }]));
    return run("validate_mod", cwd, parent);
  };
  const cold = ending("遗嘱", ["工钱", "到账。"]);
  assert.equal((await clear(cold, ending("遗嘱", ["工钱到账。"]))).details.ok, true);
  assert.match(output(await clear(cold, ending("遗嘱", ["雨停了。"]))), /FAIL: .*collection title "遗嘱"/);
  assert.equal((await clear(cold, ending("雨停了", ["雨停了。"]))).details.ok, true);
  const formDoc = JSON.parse(readFileSync(join(parent, modulePath)));
  formDoc.ModuleRecord = { value: { EndingConfig: [{ Key: "warm", Name: loc("雨停了") }] } };
  write(parent, modulePath, JSON.stringify(formDoc));
  assert.match(output(await clear(ending("遗嘱", [], "bad"))), /FAIL: .*EndingKey "bad"/);
  assert.equal((await clear(cold, ending("遗嘱", [], "warm"), ending("遗嘱", [], "warm"))).details.ok, true);
});

async function endingDiagnostics(cwd, parent, ...actions) {
  write(parent, room, eventRoomText("WaitingRoom", [{
    __type: "GamePlayTag.GameTag,Assembly-CSharp",
    Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: actions },
  }]).replace(/[“”]/gu, "\\$&"));
  return (await run("validate_mod", cwd, parent)).details.errors;
}

function clearAction(InputText, prose, ClearMode = 1, TarKey = "") {
  return {
    __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", ClearMode,
    Localization_Name: { InputText, TarKey },
    ClearText: { Datas: [{ InputText: prose }] },
  };
}

test("ending collection only compares modes that register in the lobby", async t => {
  const { cwd, parent } = fixture(t);
  const first = clearAction("遗嘱", "工钱到账。");
  const second = clearAction("遗嘱", "雨停了。");
  const errors = (...actions) => endingDiagnostics(cwd, parent, ...actions);
  assert.equal((await errors(first, second)).length, 1);
  assert.deepEqual(await errors(first, { ...second, ClearMode: 2 }), []);
  const broken = await errors(first, { ...second, ClearMode: 2, EndingKey: "bad" });
  assert.equal(broken.length, 1);
  assert.match(broken[0], /EndingKey "bad"/);
  for (const ClearMode of [0, 3, 4]) {
    const registered = await errors(first, { ...second, ClearMode });
    assert.equal(registered.length, 1);
    assert.match(registered[0], /collection title "遗嘱"/);
  }
});

test("ending collection uses the raw title when the localization key is missing", async t => {
  const { cwd, parent } = fixture(t);
  const first = clearAction("遗嘱", "工钱到账。");
  const second = clearAction("遗嘱", "雨停了。");
  const errors = (...actions) => endingDiagnostics(cwd, parent, ...actions);
  assert.equal((await errors(first, second)).length, 1);
  const missingKey = await errors(first, clearAction("遗嘱", "雨停了。", 1, "missing-ending-key"));
  assert.equal(missingKey.length, 1);
  assert.match(missingKey[0], /collection title "遗嘱"/);
  assert.deepEqual(await errors(first, clearAction("雨停了", "雨停了。")), []);
  assert.equal((await errors(first, second)).length, 1);
  const punctuation = await errors(clearAction('"密室"...', "工钱到账。"), clearAction("“密室。”……", "雨停了。"));
  assert.equal(punctuation.length, 1);
  assert.match(punctuation[0], /collection title "“密室。”……"/);
});

async function endingWorkbook(translations) {
  const { crc32, deflateRawSync } = await import("node:zlib");
  const rows = translations.map((values, row) => `<row r="${row + 1}">` + values.map((value, col) => {
    const address = `${"ABC"[col]}${row + 1}`;
    return value === "共同结局"
      ? `<c r="${address}" t="s"><v>0</v></c>`
      : `<c r="${address}" t="inlineStr"><is><t>${value}</t></is></c>`;
  }).join("") + "</row>").join("");
  const entries = {
    "xl/workbook.xml": '<workbook><sheets><sheet name="Titles" sheetId="2" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet2.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
    "xl/worksheets/sheet2.xml": `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
    "xl/sharedStrings.xml": '<sst><si><r><t>共同</t></r><r><t>结局</t></r></si></sst>',
  };
  const members = [];
  const directory = [];
  let offset = 0;
  for (const [path, xml] of Object.entries(entries)) {
    const name = Buffer.from(path);
    const data = Buffer.from(xml);
    const compressed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    members.push(local, name, compressed);
    directory.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(directory.reduce((length, member) => length + member.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...members, ...directory, end]);
}

test("ending collection compares workbook translations within the same language", async t => {
  const { cwd, parent } = fixture(t);
  const translations = [
    ["Key", "Chinese", "English"],
    ["a", "共同结局", "A"],
    ["b", "共同结局", "B"],
    ["english", "另一个结局", "A"],
    ["separate", "A", "共同结局"],
    [createHash("md5").update(Buffer.from("遗嘱", "utf8").toString("base64")).digest("hex"), "共同结局", "E"],
  ];
  write(parent, join(config, "GameModules", "Localization_Station.xlsx"), await endingWorkbook(translations));
  const first = clearAction("原题一", "工钱到账。", 1, "a");
  const errorsWith = second => endingDiagnostics(cwd, parent, first, second);
  const sameChinese = await errorsWith(clearAction("原题二", "雨停了。", 1, "b"));
  assert.equal(sameChinese.length, 1);
  assert.match(sameChinese[0], /collection title "共同结局"/);
  const sameEnglish = await errorsWith(clearAction("原题一", "雨停了。", 1, "english"));
  assert.equal(sameEnglish.length, 1);
  assert.match(sameEnglish[0], /collection title "A"/);
  assert.deepEqual(await errorsWith(clearAction("原题一", "雨停了。", 1, "separate")), []);
  const generatedKey = await errorsWith(clearAction("遗嘱", "雨停了。"));
  assert.equal(generatedKey.length, 1);
  assert.match(generatedKey[0], /collection title "共同结局"/);
});

test("ending collection leaves unreadable workbooks unverified only when titles need comparing", async t => {
  const { cwd, parent } = fixture(t);
  write(parent, join(config, "GameModules", "Localization_Station.xlsx"), "not a ZIP archive");
  const first = clearAction("遗嘱", "工钱到账。");
  const second = clearAction("遗嘱", "雨停了。");
  assert.deepEqual(await endingDiagnostics(cwd, parent, first, second), []);
  assert.match(output(await run("validate_mod", cwd, parent)), /PARTIAL:/);
  assert.deepEqual(await endingDiagnostics(cwd, parent, first, { ...second, ClearMode: 2 }), []);
  assert.equal((await run("validate_mod", cwd, parent)).details.ok, true);
});

test("ending collection takes the game localization cache before its workbook", async t => {
  const { cwd, parent } = fixture(t);
  write(parent, join(config, "GameModules", "Localization_Station.xlsx"), "not a ZIP archive");
  write(parent, join(config, "GameModules", "Localization_Station_OnlyLoad.txt"), JSON.stringify({
    LocalizationData: { value: ["a", "b"].map(Key => ({
      Key,
      Values: [{ LanguageKey: "Chinese", Value: "缓存译名" }],
    })) },
  }));
  const errors = await endingDiagnostics(cwd, parent,
    clearAction("原题一", "工钱到账。", 1, "a"), clearAction("原题二", "雨停了。", 1, "b"));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /collection title "缓存译名"/);
});

test("ending collection leaves conflicting workbooks in one folder group unverified", async t => {
  const { cwd, parent } = fixture(t);
  const header = ["Key", "Chinese"];
  const same = ["a", "共同结局"];
  const dir = join(config, "GameModules");
  write(parent, join(dir, "Localization_Station.xlsx"), await endingWorkbook([header, same, ["b", "共同结局"]]));
  write(parent, join(dir, "Localization_Second.xlsx"), await endingWorkbook([header, ["a", "另一个结局"]]));
  const first = clearAction("原题一", "工钱到账。", 1, "a");
  const second = clearAction("原题二", "雨停了。", 1, "b");
  assert.deepEqual(await endingDiagnostics(cwd, parent, first, second), []);
  assert.match(output(await run("validate_mod", cwd, parent)), /PARTIAL:/);
  write(parent, join(dir, "Localization_Second.xlsx"), await endingWorkbook([header, same]));
  const errors = await endingDiagnostics(cwd, parent, first, second);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /collection title "共同结局"/);
});

test("single-file, CLI and project checks use the same offline event types", async t => {
  const { cwd, parent } = fixture(t);
  const file = "GameModules/Station/Room/WaitingRoom.txt";
  const cli = fileURLToPath(new URL("../tools/check-es3-file.mjs", import.meta.url));
  const ctx = { cwd, sessionManager: { getEntries: () => [{ type: "custom", customType: "mod", data: { modPath: parent } }] } };
  // No game directory, runtime or workspace config is required for file-local checks.
  for (const [type, expected] of [
    ["GamePlayEvent.Drop.AddItemToEachPlayerOption,Project.Scripts.Runtime", "PASS"],
    ["RecordCheck,Assembly-CSharp", "FAIL"],
    ["GamePlayEvent.FutureOption,Assembly-CSharp", "PARTIAL"],
  ]) {
    const event = { __type: "ActionCostBaseTriggerData,Project.Scripts.Runtime", Opts: [{ __type: type }] };
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: { event } } }));
    const single = await tools.get("check_es3_file").execute("check", { modDir: parent, file }, undefined, undefined, ctx);
    const whole = await run("validate_mod", cwd, parent);
    const result = spawnSync(process.execPath, [cli, join(parent, room)], { encoding: "utf8" });
    for (const text of [output(single), output(whole), result.stdout])
      assert.match(text, new RegExp("^" + expected + ":", "m"), type + ": " + text);
    assert.equal(result.status, { PASS: 0, FAIL: 1, PARTIAL: 2 }[expected], result.stderr);
  }
});

installTest("action and condition slots follow the installed Mono ES3 readers", async (t) => {
  const { cwd, parent } = installFixture(t);
  write(parent, join(config, "Game/Item/777.txt"), JSON.stringify({ Data: { value: { ItemId: 777 } } }));
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const show = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" };
  const give = { __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp", Ids: [777] };
  const clear = { __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", EndingKey: "ghost" };
  const touch = () => ({
    __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [give, {}], TagChecks: [check],
  });
  const option = () => ({
    __type: "GamePlayEvent.Check.CheckOption,Assembly-CSharp",
    ConfigChecks: [check], ConfigSuccessOpts: [show], ConfigFailOpts: [show],
  });
  const validate = async (make) => {
    const design = { name: "Root", Touch: touch(), Check: option() };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return validateInstallation(cwd, parent);
  };

  // Nested actions stay reachable, and an element without __type reads the
  // declared base instance the same way the game does.
  const valid = await validate();
  assert.equal(valid.details.ok, true, output(valid));
  assert.ok(valid.details.references.some((ref) =>
    ref.id === 777 && ref.source === room.slice(project.length + 1).replaceAll("\\", "/") +
      ": Design.value.Touch.Opts[0].Ids[0]"));

  // A condition in the action slot and an action in the condition slot.
  const actionSlot = await validate((design) => { design.Touch.Opts = [check]; });
  assert.equal(actionSlot.details.ok, false, output(actionSlot));
  assert.match(output(actionSlot),
    /Design\.value\.Touch\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Opts reads List<BaseOption> elements \(ES3UserType_GamePlayTag_TouchTriggerConfig\.ReadObject\)/);
  const conditionSlot = await validate((design) => { design.Check.ConfigChecks = [give]; });
  assert.match(output(conditionSlot),
    /Design\.value\.Check\.ConfigChecks\[0\]: element __type "GamePlayEvent\.Drop\.AddItemOption,Assembly-CSharp" is a BaseOption type, not the expected BaseBranchCheck/);

  // All five slots reject the other hierarchy, and a same-named field on a
  // different type keeps its own reading rule.
  const slots = await validate((design) => {
    design.Touch.TagChecks = [give];
    design.Check.ConfigSuccessOpts = [check];
    design.Check.ConfigFailOpts = [check];
  });
  assert.equal(slots.details.errors.length, 3, output(slots));
  assert.match(output(slots), /Design\.value\.Touch\.TagChecks\[0\].*not the expected BaseBranchCheck/);
  assert.match(output(slots), /Design\.value\.Check\.ConfigSuccessOpts\[0\].*not the expected GamePlayEvent\.BaseOption/);
  assert.match(output(slots), /Design\.value\.Check\.ConfigFailOpts\[0\].*not the expected GamePlayEvent\.BaseOption/);
  const ordinary = await validate((design) => {
    design.Other = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Opts: [check] };
  });
  assert.equal(ordinary.details.ok, true, output(ordinary));

  // The CheckOption reader skips unknown properties: their actions never run.
  const skipped = await validate((design) => { design.Check.UnknownFutureField = [clear]; });
  assert.equal(skipped.details.ok, true, output(skipped));
  const reached = await validate((design) => { design.Check.ConfigSuccessOpts = [clear]; });
  assert.match(output(reached), /Design\.value\.Check\.ConfigSuccessOpts\[0\]: EndingKey "ghost" is missing/);

  // Empty lists, a base instance and the explicit base type are legal.
  const empty = await validate((design) => {
    design.Touch.Opts = [];
    design.Touch.TagChecks = [];
    design.Check.ConfigChecks = [];
    design.Check.ConfigSuccessOpts = [];
    design.Check.ConfigFailOpts = [];
  });
  assert.equal(empty.details.ok, true, output(empty));
  const declared = await validate((design) => {
    design.Touch.Opts = [{ _baseKey: null }, { __type: "GamePlayEvent.BaseOption,Assembly-CSharp" }];
    design.Check.ConfigChecks = [{ _baseKey: null }, { __type: "BaseBranchCheck,Assembly-CSharp" }];
  });
  assert.equal(declared.details.ok, true, output(declared));

  // An unchecked assembly is reported as a coverage gap, a missing type in the
  // checked assembly as a failure that names the type.
  const unchecked = await validate((design) => {
    design.Touch.Opts = [{ __type: "GamePlayEvent.SomeOption,SomeOtherAssembly" }];
  });
  assert.match(output(unchecked), /^PARTIAL:/m);
  assert.deepEqual(unchecked.details.errors, [], output(unchecked));
  assert.ok(unchecked.details.warnings.some((warning) =>
    /Design\.value\.Touch\.Opts\[0\].*unchecked assembly "SomeOtherAssembly"/.test(warning)));
  const missing = await validate((design) => {
    design.Touch.Opts = [{ __type: "GamePlayEvent.DoesNotExist,Assembly-CSharp" }];
  });
  assert.equal(missing.details.ok, false, output(missing));
  assert.match(output(missing),
    /^FAIL:.*Design\.value\.Touch\.Opts\[0\]: unknown element __type "GamePlayEvent\.DoesNotExist,Assembly-CSharp"/m);

  // The declared assembly decides whether the type resolves: Type.GetType only
  // searches the assembly named in __type, and every hierarchy type is declared
  // in Assembly-CSharp. The class name alone is not a verdict.
  const wrongAssembly = await validate((design) => {
    design.Touch.Opts = [{ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp-firstpass" }];
  });
  assert.equal(wrongAssembly.details.ok, false, output(wrongAssembly));
  assert.match(output(wrongAssembly),
    /^FAIL:.*Design\.value\.Touch\.Opts\[0\]: element __type "GamePlayEvent\.ShowNarratorOption,Assembly-CSharp-firstpass" names assembly "Assembly-CSharp-firstpass", but "GamePlayEvent\.ShowNarratorOption" is declared in "Assembly-CSharp"/m);
  assert.match(output(wrongAssembly), /Opts reads List<BaseOption> elements/);
  const wrongAssemblyCheck = await validate((design) => {
    design.Check.ConfigChecks = [{ __type: "RecordCheck,Assembly-CSharp-firstpass", Type: 1 }];
  });
  assert.equal(wrongAssemblyCheck.details.ok, false, output(wrongAssemblyCheck));
  assert.match(output(wrongAssemblyCheck),
    /^FAIL:.*Design\.value\.Check\.ConfigChecks\[0\]: element __type "RecordCheck,Assembly-CSharp-firstpass" names assembly "Assembly-CSharp-firstpass", but "RecordCheck" is declared in "Assembly-CSharp"/m);
  const swappedBack = await validate((design) => {
    design.Touch.Opts = [{ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" }];
    design.Check.ConfigChecks = [{ __type: "RecordCheck,Assembly-CSharp", Type: 1 }];
  });
  assert.equal(swappedBack.details.ok, true, output(swappedBack));

  // A slot element is read by ES3Reader.ReadObject, which calls StartReadObject
  // before ES3ObjectType.Read. StartReadObject (ES3JSONReader
  // ReadNullOrCharIgnoreWhitespace('{')) returns true for null and ReadObject then
  // returns default, so a null element loads as the default value. A scalar or an
  // array has no object start and fails to load.
  const shapes = [
    ["string", "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", /element is a JSON string, not a JSON object/, "Opts"],
    ["number", 7, /element is a JSON number, not a JSON object/, "ConfigChecks"],
    ["array", [show], /element is a JSON array, not a JSON object/, "Opts"],
  ];
  for (const [label, element, pattern, field] of shapes) {
    const scalar = await validate((design) => {
      if (field === "Opts") design.Touch.Opts = [element];
      else design.Check.ConfigChecks = [element];
    });
    assert.equal(scalar.details.ok, false, label + ": " + output(scalar));
    const path = new RegExp("Design\\.value\\.(?:Touch|Check)\\." + field + "\\[0\\]: " + pattern.source);
    assert.match(output(scalar), path, label);
    if (field === "Opts") assert.match(output(scalar), /Expected an object of GamePlayEvent\.BaseOption or a subclass/);
    else assert.match(output(scalar), /Expected an object of BaseBranchCheck or a subclass/);
  }
  // The reader consumes a null element before the element type is read, so both
  // slot kinds accept it. The game then skips or logs the empty entry at runtime.
  const nullElements = await validate((design) => {
    design.Touch.Opts = [null];
    design.Check.ConfigChecks = [null];
  });
  assert.equal(nullElements.details.ok, true, output(nullElements));
  assert.deepEqual(nullElements.details.errors, [], output(nullElements));
  // Nothing else may be reported for this input: a new hint or warning must not
  // slip through this positive case.
  assert.deepEqual(nullElements.details.warnings, [], output(nullElements));

  // A slot holds a list. An object or a scalar there fails StartReadCollection;
  // an empty list loads as a list and null loads as null, so both pass here.
  const objectSlot = await validate((design) => {
    design.Touch.Opts = { __type: "GamePlayEvent.Check.CheckOption,Assembly-CSharp", ConfigChecks: [check] };
  });
  assert.equal(objectSlot.details.ok, false, output(objectSlot));
  assert.match(output(objectSlot),
    /^FAIL:.*Design\.value\.Touch\.Opts: Opts is a JSON object, not a JSON array\. .*ES3JSONReader\.StartReadCollection accepts only "\[" or null/m);
  const objectCheck = await validate((design) => {
    design.Check.ConfigChecks = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  });
  assert.equal(objectCheck.details.ok, false, output(objectCheck));
  assert.match(output(objectCheck), /^FAIL:.*Design\.value\.Check\.ConfigChecks: ConfigChecks is a JSON object, not a JSON array/m);
  const stringSlot = await validate((design) => {
    design.Touch.TagChecks = "RecordCheck,Assembly-CSharp";
  });
  assert.match(output(stringSlot), /Design\.value\.Touch\.TagChecks: TagChecks is a JSON string, not a JSON array/);
  const nullSlot = await validate((design) => {
    design.Touch.Opts = null;
    design.Check.ConfigChecks = null;
  });
  assert.equal(nullSlot.details.ok, true, output(nullSlot));

  // SearchRuleModuleRoomOption.Results is declared List<CheckOption>, so its
  // elements without __type still follow the CheckOption reader.
  const implicit = await validate((design) => {
    design.Search = { __type: "GamePlayEvent.ModuleGamePlay.SearchRuleModuleRoomOption,Assembly-CSharp",
      Results: [{ ConfigChecks: [give] }] };
  });
  assert.match(output(implicit),
    /Design\.value\.Search\.Results\[0\]\.ConfigChecks\[0\]: element __type "GamePlayEvent\.Drop\.AddItemOption,Assembly-CSharp" is a BaseOption type, not the expected BaseBranchCheck/);
});

// A selection panel button is a GamePlayEvent.OptionData read from a field that
// declares it: List<OptionData> for NOptions and ShopSelects, OptionData[] for
// Options and Opts. The button itself carries no __type, so the declared type
// supplies the reader, and its ConfigFuncs list is a List<BaseOption> action slot.
test("selection panel buttons read their actions as BaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const dialogue = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  // ES3UserType_GamePlayEvent_OptionData.ReadObject reads these seven properties
  // only; every other property of the button is skipped.
  const button = (funcs) => ({ Localization_Description: { InputText: "这把刀在这里啊" }, ConfigFuncs: funcs });
  const validate = async (make) => {
    const design = {
      name: "Root",
      Panel: { __type: "GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp", NOptions: [button([dialogue])] },
    };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  // The original action passes, the condition in the action slot names the file,
  // the field path, the element index, the actual type and the expected base,
  // and putting the original action back restores the same report.
  const original = await validate();
  assert.equal(original.details.ok, true, output(original));
  const swapped = await validate((design) => { design.Panel.NOptions[0].ConfigFuncs[0] = check; });
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Design\.value\.Panel\.NOptions\[0\]\.ConfigFuncs\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. ConfigFuncs reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_OptionData\.ReadObject\)/);
  const restored = await validate((design) => {
    design.Panel.NOptions[0].ConfigFuncs[0] = check;
    design.Panel.NOptions[0].ConfigFuncs[0] = dialogue;
  });
  assert.deepEqual(restored.details.errors, original.details.errors, output(restored));
  assert.deepEqual(restored.details.warnings, original.details.warnings, output(restored));
  assert.deepEqual(restored.details.references, original.details.references, output(restored));

  // Every field this build declares with OptionData supplies the same reader, at
  // the index the bad element occupies.
  const others = await validate((design) => {
    const pair = [button([dialogue]), button([check])];
    design.Panel.Options = pair;
    design.Content = { __type: "GamePlayEvent.ShowContent,Assembly-CSharp", Options: pair };
    design.Select = { __type: "GamePlayEvent.ShowEventSelectOption,Assembly-CSharp", Opts: pair };
    design.Shop = { __type: "GamePlayEvent.ShopSelectOption,Assembly-CSharp", ShopSelects: pair };
  });
  assert.equal(others.details.errors.length, 4, output(others));
  for (const path of ["Panel.Options[1]", "Content.Options[1]", "Select.Opts[1]", "Shop.ShopSelects[1]"]) {
    assert.match(output(others), new RegExp("Design\\.value\\." + path.replaceAll("[", "\\[").replaceAll("]", "\\]") +
      "\\.ConfigFuncs\\[0\\]: element __type \"RecordCheck,Assembly-CSharp\" is a BaseBranchCheck type"), path);
  }

  // An element without __type reads as the declared base instance, and the button
  // reader skips properties that are not in its switch, so neither is a verdict.
  const base = await validate((design) => {
    design.Panel.NOptions[0].ConfigFuncs = [{ _baseKey: null }];
    design.Panel.NOptions[0]._cachFuncs = [check];
  });
  assert.equal(base.details.ok, true, output(base));

  // A button-shaped object in a field that declares no element type has no reader
  // of its own, so its ConfigFuncs list is not an action slot.
  const outside = await validate((design) => { design.Other = { ConfigFuncs: [check] }; });
  assert.equal(outside.details.ok, true, output(outside));
});

// The editor writes the rows between a room file and a selection panel button
// without __type: the Config.Opts[i] ShowContentOption carries one, but its Data
// (BranchContent) and Data.Contents[j] (ShowContent) do not, and all 41 real
// ShowContent rows of the workshop project sit on that path. Without the two
// declared hops no reader type reaches a real button, so its ConfigFuncs list is
// never read.
test("a ShowContent row written without __type still checks its buttons", async (t) => {
  const { cwd, parent } = fixture(t);
  const dialogue = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const button = (funcs) => ({ Localization_Description: { InputText: "这把刀在这里啊" }, ConfigFuncs: funcs });
  // ShowContentOption carries __type in real files; its Data and the Contents
  // rows below it do not, so only the declared types can supply their readers.
  const panel = () => ({
    __type: "GamePlayEvent.ShowContentOption,Assembly-CSharp",
    Data: { Contents: [{ Options: [button([dialogue]), button([dialogue])] }] },
  });
  const validate = async (make) => {
    const design = { name: "Root", Trigger: panel() };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  const original = await validate();
  assert.equal(original.details.ok, true, output(original));

  // The untyped rows still resolve to their declared readers: the bad element is
  // reported at its own index, and the second button stays silent.
  const swapped = await validate((design) => {
    design.Trigger.Data.Contents[0].Options[0].ConfigFuncs[0] = check;
  });
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Design\.value\.Trigger\.Data\.Contents\[0\]\.Options\[0\]\.ConfigFuncs\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. ConfigFuncs reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_OptionData\.ReadObject\)/);

  // Putting the original action back restores the first report.
  const restored = await validate((design) => {
    design.Trigger.Data.Contents[0].Options[0].ConfigFuncs[0] = dialogue;
  });
  assert.deepEqual(restored.details.errors, original.details.errors, output(restored));
  assert.deepEqual(restored.details.warnings, original.details.warnings, output(restored));
  assert.deepEqual(restored.details.references, original.details.references, output(restored));

  // A condition in the button's own Checks list passes. TriggerEvent.ConfigFuncs
  // is not an OptionData slot, but its elements are ordinary actions: the game
  // reads the list with the TriggerEvent reader, so a condition there is now
  // reported against that reader instead of passing silently.
  const outOfScope = await validate((design) => {
    design.Trigger.Data.Contents[0].Options[0].Checks = [check];
    design.Event = { __type: "GamePlayEvent.TriggerEvent,Assembly-CSharp", ConfigFuncs: [check] };
  });
  assert.equal(outOfScope.details.errors.length, 1, output(outOfScope));
  assert.match(output(outOfScope),
    /Design\.value\.Event\.ConfigFuncs\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. ConfigFuncs reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_TriggerEvent\.ReadObject\)/);
  assert.doesNotMatch(output(outOfScope), /OptionData\.ReadObject/);
});

// OptionData.Checks is List<BaseBranchCheck> in build 21475384, and the OptionData
// reader reads it: the conditions that hide or show a selection panel button. A
// real button carries no __type, so the declared NOptions hop supplies the reader
// that names the slot. The index follows the element's own position in the list.
test("selection panel buttons check their display conditions as BaseBranchCheck", async (t) => {
  const { cwd, parent } = fixture(t);
  const dialogue = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const button = (checks) => ({ Localization_Description: { InputText: "这把刀在这里啊" }, Checks: checks });
  const validate = async (make) => {
    const design = { name: "Root",
      Panel: { __type: "GamePlayEvent.ShowSelectPanelOption,Assembly-CSharp", NOptions: [button([check])] } };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  // The original condition passes, an action placed second is reported at index
  // 1 with the actual type and the expected base, and putting the condition back
  // restores the same report.
  const original = await validate();
  assert.equal(original.details.ok, true, output(original));
  const swapped = await validate((design) => { design.Panel.NOptions[0].Checks = [check, dialogue]; });
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Design\.value\.Panel\.NOptions\[0\]\.Checks\[1\]: element __type "GamePlayEvent\.TimeLine\.NpcEachDialogOption,Assembly-CSharp" is a BaseOption type, not the expected BaseBranchCheck\. Checks reads List<BaseBranchCheck> elements \(ES3UserType_GamePlayEvent_OptionData\.ReadObject\)/);
  const restored = await validate((design) => { design.Panel.NOptions[0].Checks = [check]; });
  assert.deepEqual(restored.details.errors, original.details.errors, output(restored));
  assert.deepEqual(restored.details.warnings, original.details.warnings, output(restored));
  assert.deepEqual(restored.details.references, original.details.references, output(restored));

  // The list itself is read as a collection, so an object there fails to load.
  const shape = await validate((design) => { design.Panel.NOptions[0].Checks = { __type: "RecordCheck,Assembly-CSharp" }; });
  assert.match(output(shape), /Design\.value\.Panel\.NOptions\[0\]\.Checks: Checks is a JSON object, not a JSON array/);

  // An element without __type reads as the declared base instance, so it is not
  // a verdict.
  const base = await validate((design) => { design.Panel.NOptions[0].Checks = [{ _baseKey: null }]; });
  assert.equal(base.details.ok, true, output(base));
});

// BranchContent.ConfigChecks is List<BaseBranchCheck> too, and its reader reads
// it. The editor writes the Data row of a ShowContentOption without __type, so the
// declared ShowContentOption.Data hop supplies the reader; a row that carries
// __type resolves the same reader by name.
test("branch rows check their conditions as BaseBranchCheck", async (t) => {
  const { cwd, parent } = fixture(t);
  const dialogue = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const branch = (checks, typed = false) => ({
    __type: "GamePlayEvent.ShowContentOption,Assembly-CSharp",
    Data: {
      ...(typed ? { __type: "GamePlayEvent.BranchContent,Assembly-CSharp" } : {}),
      ConfigChecks: checks,
      Contents: [{ Options: [{ Localization_Description: { InputText: "这把刀在这里啊" } }] }],
    },
  });
  const validate = async (make) => {
    const design = { name: "Root", Trigger: branch([check]) };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  const original = await validate();
  assert.equal(original.details.ok, true, output(original));

  // The untyped Data row still reaches the BranchContent reader.
  const swapped = await validate((design) => { design.Trigger.Data.ConfigChecks = [dialogue]; });
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Design\.value\.Trigger\.Data\.ConfigChecks\[0\]: element __type "GamePlayEvent\.TimeLine\.NpcEachDialogOption,Assembly-CSharp" is a BaseOption type, not the expected BaseBranchCheck\. ConfigChecks reads List<BaseBranchCheck> elements \(ES3UserType_GamePlayEvent_BranchContent\.ReadObject\)/);

  // A row that carries __type resolves the same reader by name, at the index the
  // bad element occupies.
  const placed = await validate((design) => {
    design.Trigger = branch([check, dialogue], true);
  });
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Design\.value\.Trigger\.Data\.ConfigChecks\[1\]: element __type "GamePlayEvent\.TimeLine\.NpcEachDialogOption,Assembly-CSharp" is a BaseOption type, not the expected BaseBranchCheck/);

  // Putting the condition back restores the first report.
  const restored = await validate((design) => { design.Trigger.Data.ConfigChecks = [check]; });
  assert.deepEqual(restored.details.errors, original.details.errors, output(restored));
  assert.deepEqual(restored.details.warnings, original.details.warnings, output(restored));
  assert.deepEqual(restored.details.references, original.details.references, output(restored));
});

// MOD.ResultFuncData holds the four result branches of a check. Its generated
// reader reads all four lists as List<BaseOption>, and Assembly-CSharp declares it
// on four fields whose readers name it directly: DiceCheckOption.ConfigResultFuncs,
// Event.CheckSelectOption.ResultData, SkillContent.ConfigResultFuncs and
// RoleSkillOverrideNode.ConfigResultFuncs. The editor writes the result row without
// __type, so only the declaring field can supply its reader. The four field names
// also exist on sibling result types with other element bases, which keep their
// own reading rule.
test("check result branches read their actions as BaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const show = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" };
  const dialog = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const damage = { __type: "GamePlayEvent.DamageOption,Assembly-CSharp" };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const branches = () => ({
    IgnoreGreatResult: true,
    GreatSuccessOpts: [show],
    SuccessOpts: [show],
    FailOpts: [dialog],
    GreatFailOpts: [show, damage],
  });
  const dice = () => ({ __type: "GamePlayEvent.DiceCheckOption,Assembly-CSharp", ConfigResultFuncs: branches() });
  const validate = async (make) => {
    const design = { name: "Root", Dice: dice() };
    make?.(design);
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  // The original actions pass. The result row carries no __type in real files.
  const original = await validate();
  assert.equal(original.details.ok, true, output(original));

  // One swap per branch: the condition takes the action's place. The report names
  // the branch, the element's own index and the reader that produced it, and
  // putting the original action back restores the first report.
  const swaps = [["SuccessOpts", 0], ["FailOpts", 0], ["GreatSuccessOpts", 0], ["GreatFailOpts", 1]];
  for (const [field, index] of swaps) {
    const swapped = await validate((design) => { design.Dice.ConfigResultFuncs[field][index] = check; });
    assert.equal(swapped.details.ok, false, field + ": " + output(swapped));
    assert.equal(swapped.details.errors.length, 1, field + ": " + output(swapped));
    assert.match(output(swapped), new RegExp(
      "Design\\.value\\.Dice\\.ConfigResultFuncs\\." + field + "\\[" + index + "\\]: element __type \"RecordCheck,Assembly-CSharp\" is a BaseBranchCheck type, " +
      "not the expected GamePlayEvent\\.BaseOption\\. " + field +
      " reads List<BaseOption> elements \\(ES3UserType_MOD_ResultFuncData\\.ReadObject\\)"), field);
    const restored = await validate();
    assert.deepEqual(restored.details.errors, original.details.errors, field);
    assert.deepEqual(restored.details.warnings, original.details.warnings, field);
    assert.deepEqual(restored.details.references, original.details.references, field);
  }

  // The index follows the bad element's position in its own list.
  const placed = await validate((design) => {
    design.Dice.ConfigResultFuncs.SuccessOpts = [show, show, check];
  });
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Design\.value\.Dice\.ConfigResultFuncs\.SuccessOpts\[2\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type/);

  // The other three declaring fields supply the same reader to an untyped result
  // row, and a result row that carries __type resolves the same reader by name.
  // Each declaring field gets its own bad element, so dropping any single hop
  // makes this case fail instead of passing silently.
  const others = await validate((design) => {
    design.Select = { __type: "GamePlayEvent.Event.CheckSelectOption,Assembly-CSharp",
      ResultData: { ...branches(), FailOpts: [dialog, check] } };
    design.Skill = { __type: "GamePlayEvent.SkillContent,Assembly-CSharp",
      ConfigResultFuncs: { ...branches(), SuccessOpts: [check] } };
    design.Override = { __type: "RoleSkillOverrideNode,Assembly-CSharp",
      ConfigResultFuncs: { ...branches(), GreatFailOpts: [show, check] } };
    design.Typed = { __type: "MOD.ResultFuncData,Assembly-CSharp", ...branches(), GreatSuccessOpts: [check] };
  });
  assert.equal(others.details.errors.length, 4, output(others));
  assert.match(output(others),
    /Design\.value\.Select\.ResultData\.FailOpts\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. FailOpts reads List<BaseOption> elements \(ES3UserType_MOD_ResultFuncData\.ReadObject\)/);
  assert.match(output(others),
    /Design\.value\.Skill\.ConfigResultFuncs\.SuccessOpts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption/);
  assert.match(output(others),
    /Design\.value\.Override\.ConfigResultFuncs\.GreatFailOpts\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption/);
  assert.match(output(others),
    /Design\.value\.Typed\.GreatSuccessOpts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type/);

  // The same four field names on sibling result types read other element bases:
  // a trait result row and an item result row keep their own reader, so their
  // elements are not judged as BaseOption. A bare object with those field names
  // has no reader at all.
  const siblings = await validate((design) => {
    design.Trait = { __type: "MOD.TraitEvent.DiceResultCheckOption,Assembly-CSharp",
      ConfigResultFuncs: { SuccessOpts: [{ __type: "MOD.TraitEvent.ActiveBuffOption,Assembly-CSharp" }] } };
    design.Item = { __type: "MOD.ItemInfoData,Assembly-CSharp",
      ConfigResultFuncs: { SuccessOpts: [{ __type: "MOD.Item_AddBuffOption,Assembly-CSharp" }] } };
    design.Unrelated = { SuccessOpts: [check] };
  });
  assert.equal(siblings.details.ok, true, output(siblings));

  // An element without __type reads as the declared base instance. A slot that
  // holds an object instead of a list fails StartReadCollection.
  const base = await validate((design) => {
    design.Dice.ConfigResultFuncs.SuccessOpts = [{ _baseKey: null }];
  });
  assert.equal(base.details.ok, true, output(base));
  const shape = await validate((design) => {
    design.Dice.ConfigResultFuncs.SuccessOpts = show;
  });
  assert.equal(shape.details.ok, false, output(shape));
  assert.match(output(shape),
    /Design\.value\.Dice\.ConfigResultFuncs\.SuccessOpts: SuccessOpts is a JSON object, not a JSON array\. .*ES3JSONReader\.StartReadCollection accepts only "\[" or null/s);
});

// Build 21475384: ES3UserType_MOD_BuffTableData.ReadObject reads Events as
// List<BuffEventData>, and ES3UserType_MOD_BuffEventData.ReadObject reads Funcs as
// List<BaseBuffOption>, so each element of Funcs must be a MOD.BaseBuffOption. The
// editor writes the event row without __type, so only the declaring field supplies
// its reader. Function actions of the other battle-skill hierarchy do not belong in
// a buff event and are reported at their own index.
test("buff event actions read their elements as BaseBuffOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Buff/201.txt");
  const validate = async (events) => {
    write(parent, file, JSON.stringify({ Data: { value: {
      __type: "MOD.BuffTableData,Assembly-CSharp", Id: 201, Events: events,
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const event = (funcs) => ({
    EBuffTrigger: 1, DiceCheckElements: [], Checks: [], SatisfyAny: false, Funcs: funcs, CanBeDisabled: false,
  });
  const damage = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const convert = { __type: "MOD.Buff_ConvertToGameOption,Assembly-CSharp",
    Opts: [{ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" }] };
  const battleSkillAction = { __type: "BattleSkillEvent.BuffChangeOption,Assembly-CSharp", ChangeType: 1 };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };

  // The original buff actions pass. An empty Events list and an empty Funcs list
  // load as empty lists and are not reported.
  const original = await validate([event([convert, damage])]);
  assert.equal(original.details.ok, true, output(original));
  assert.equal((await validate([event([]), event([])])).details.ok, true);
  assert.equal((await validate([])).details.ok, true);

  // One swap puts the battle-skill action in the buff slot. The report names the
  // element's own index and the reader that reads the list.
  const swapped = await validate([event([convert, battleSkillAction])]);
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Game\/Buff\/201\.txt: Data\.value\.Events\[0\]\.Funcs\[1\]: element __type "BattleSkillEvent\.BuffChangeOption,Assembly-CSharp" is a BattleSkillBaseOption type, not the expected MOD\.BaseBuffOption\. Funcs reads List<BaseBuffOption> elements \(ES3UserType_MOD_BuffEventData\.ReadObject\)/);
  assert.deepEqual(swapped.details.warnings, original.details.warnings);
  assert.deepEqual(swapped.details.references, original.details.references);

  // The index follows the bad element's position in its own list.
  const placed = await validate([event([battleSkillAction, damage])]);
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Data\.value\.Events\[0\]\.Funcs\[0\]: element __type "BattleSkillEvent\.BuffChangeOption,Assembly-CSharp" is a BattleSkillBaseOption type/);

  // An event row that carries its own __type resolves the same reader, and a
  // deeper subclass of the same hierarchy is legal.
  const typed = await validate([{
    __type: "MOD.BuffEventData,Assembly-CSharp", ...event([damage, battleSkillAction]),
  }]);
  assert.equal(typed.details.errors.length, 1, output(typed));
  assert.match(output(typed), /Data\.value\.Events\[0\]\.Funcs\[1\]: element __type "BattleSkillEvent\.BuffChangeOption/);
  const deep = await validate([event([{ __type: "MOD.Buff_WhileOption,Assembly-CSharp" }, damage])]);
  assert.equal(deep.details.ok, true, output(deep));

  // A property the BuffEventData reader does not read is skipped, as the game
  // skips it, and it reaches no action slot.
  const skipped = await validate([{ ...event([damage]), UnknownFutureFuncs: [check] }]);
  assert.equal(skipped.details.ok, true, output(skipped));

  // Ordinary actions nested inside a buff action keep their own check.
  const nested = await validate([event([{ ...convert, Opts: [check] }, damage])]);
  assert.equal(nested.details.errors.length, 1, output(nested));
  assert.match(output(nested),
    /Data\.value\.Events\[0\]\.Funcs\[0\]\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Opts reads List<BaseOption> elements \(ES3UserType_MOD_Buff_ConvertToGameOption\.ReadObject\)/);

  // The field name alone is not a verdict: MOD.TraitEvent.RoleAttrResultOption
  // also declares Funcs, but reads List<MOD.TraitEvent.BaseTraitOption>, so a
  // battle-skill action is reported there instead of accepted.
  rmSync(join(parent, file));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Trait: { __type: "MOD.TraitEvent.RoleAttrResultOption,Assembly-CSharp", Funcs: [battleSkillAction] },
  } } }));
  const otherOwner = await run("validate_mod", cwd, parent);
  assert.equal(otherOwner.details.errors.length, 1, output(otherOwner));
  assert.ok(otherOwner.details.errors[0].includes(
    "Design.value.Trait.Funcs[0]: element __type \"BattleSkillEvent.BuffChangeOption,Assembly-CSharp\" is a BattleSkillBaseOption type, not the expected MOD.TraitEvent.BaseTraitOption."),
    output(otherOwner));
  assert.ok(otherOwner.details.errors[0].includes("(ES3UserType_MOD_TraitEvent_RoleAttrResultOption.ReadObject)"), output(otherOwner));
});

// Build 21475384: ES3UserType_MOD_BattleSkillTableData.ReadObject reads EffectList
// as List<BattleSkillEffectData>, and ES3UserType_MOD_BattleSkillEffectData.ReadObject
// reads EffectOption as List<BattleSkillBaseOption>. The editor writes the effect row
// without __type, so only the declaring field supplies its reader. A buff action of
// the other hierarchy does not belong in a battle-skill effect.
test("battle skill effect actions read their elements as BattleSkillBaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/BattleSkill/201.txt");
  const validate = async (effects) => {
    write(parent, file, JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 201, EffectList: effects,
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const effect = (options) => ({ Trigger: 1, EffectChecks: [], EffectOption: options, AnyCheckReach: false });
  const change = { __type: "BattleSkillEvent.ChangeValueOption,Assembly-CSharp", ChangeType: 1 };
  const buffChange = { __type: "BattleSkillEvent.BuffChangeOption,Assembly-CSharp", ChangeType: 1 };
  const buffAction = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };

  // The original battle-skill effects pass. An empty EffectList list and an empty
  // EffectOption list load as empty lists and are not reported.
  const original = await validate([effect([change, buffChange])]);
  assert.equal(original.details.ok, true, output(original));
  assert.equal((await validate([effect([])])).details.ok, true);
  assert.equal((await validate([])).details.ok, true);

  // One swap puts the buff action in the battle-skill slot. The report names the
  // element's own index and the reader that reads the list.
  const swapped = await validate([effect([change, buffAction])]);
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Game\/BattleSkill\/201\.txt: Data\.value\.EffectList\[0\]\.EffectOption\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. EffectOption reads List<BattleSkillBaseOption> elements \(ES3UserType_MOD_BattleSkillEffectData\.ReadObject\)/);
  assert.deepEqual(swapped.details.warnings, original.details.warnings);
  assert.deepEqual(swapped.details.references, original.details.references);

  // The index follows the bad element's position in its own list.
  const placed = await validate([effect([buffAction, change])]);
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Data\.value\.EffectList\[0\]\.EffectOption\[0\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type/);

  // An effect row that carries its own __type resolves the same reader, and a
  // deeper subclass of the same hierarchy is legal.
  const typed = await validate([{
    __type: "MOD.BattleSkillEffectData,Assembly-CSharp", ...effect([change, buffAction]),
  }]);
  assert.equal(typed.details.errors.length, 1, output(typed));
  assert.match(output(typed), /Data\.value\.EffectList\[0\]\.EffectOption\[1\]: element __type "MOD\.Buff_DamageOption/);
  const deep = await validate([effect([{ __type: "BattleSkillEvent.AncientIncantationEffectOption,Assembly-CSharp" }])]);
  assert.equal(deep.details.ok, true, output(deep));

  // A property the effect reader does not read is skipped, as the game skips it.
  const skipped = await validate([{ ...effect([change]), UnknownFutureOptions: [check] }]);
  assert.equal(skipped.details.ok, true, output(skipped));

  // Ordinary actions nested inside a battle-skill action keep their own check.
  const nested = await validate([effect([
    { __type: "BattleSkillEvent.ConvertToGameOption,Assembly-CSharp", Opts: [check] },
  ])]);
  assert.equal(nested.details.errors.length, 1, output(nested));
  assert.match(output(nested),
    /Data\.value\.EffectList\[0\]\.EffectOption\[0\]\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Opts reads List<BaseOption> elements \(ES3UserType_BattleSkillEvent_ConvertToGameOption\.ReadObject\)/);

  // The field name alone is not a verdict: a row of another type that happens to
  // carry an EffectOption property is not read by the effect reader.
  rmSync(join(parent, file));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Plain: { __type: "MOD.Buff_DamageOption,Assembly-CSharp", EffectOption: [buffAction] },
  } } }));
  const otherOwner = await run("validate_mod", cwd, parent);
  assert.equal(otherOwner.details.ok, true, output(otherOwner));
});

// Build 21475384: ES3UserType_MOD_MagicData.ReadObject reads MagicEffectList as
// List<BattleSkillEffectData>, the same declared type the battle-skill table uses
// in EffectList. The editor writes those rows without __type, so the magic field
// is the second declared parent of the same EffectOption slot, and the magic
// reader also names the object children it reads.
test("magic effect lists read their rows and elements as BattleSkillEffectData", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Magic/201.txt");
  const validate = async (value) => {
    write(parent, file, JSON.stringify({ Data: { value: {
      __type: "MOD.MagicData,Assembly-CSharp", Id: 201, ...value,
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const effect = (options) => ({ Trigger: 1, EffectChecks: [], EffectOption: options, AnyCheckReach: false });
  const change = { __type: "BattleSkillEvent.ChangeValueOption,Assembly-CSharp", ChangeType: 1 };
  const buffChange = { __type: "BattleSkillEvent.BuffChangeOption,Assembly-CSharp", ChangeType: 1 };
  const buffAction = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const magicCost = { DataType: 0, Count: "1" };
  const showEffect = { Duration: 0.5, EffectShows: [] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };

  // The magic row loads with its effect list; the costs and the effect show data
  // the reader declares are walked without a verdict of their own.
  const original = await validate({ Costs: [magicCost], EffectShow: showEffect,
    MagicEffectList: [effect([change, buffChange])] });
  assert.equal(original.details.ok, true, output(original));
  assert.equal((await validate({ MagicEffectList: [] })).details.ok, true);
  assert.equal((await validate({})).details.ok, true);

  // One swap puts the buff action in the slot the magic reader reaches. The
  // report names the full path, the element's own index and the reader that
  // reads the list, which is the effect reader and not the magic reader.
  const swapped = await validate({ MagicEffectList: [effect([change, buffAction])] });
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Game\/Magic\/201\.txt: Data\.value\.MagicEffectList\[0\]\.EffectOption\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. EffectOption reads List<BattleSkillBaseOption> elements \(ES3UserType_MOD_BattleSkillEffectData\.ReadObject\)/);
  assert.deepEqual(swapped.details.warnings, original.details.warnings);
  assert.deepEqual(swapped.details.references, original.details.references);

  // The index follows the bad element's position in its own list.
  const placed = await validate({ MagicEffectList: [effect([buffAction, change])] });
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Data\.value\.MagicEffectList\[0\]\.EffectOption\[0\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type/);

  // A row that carries its own __type resolves the same reader, and a deeper
  // subclass of the same hierarchy is legal.
  const typed = await validate({ MagicEffectList: [{
    __type: "MOD.BattleSkillEffectData,Assembly-CSharp", ...effect([buffAction]),
  }] });
  assert.equal(typed.details.errors.length, 1, output(typed));
  assert.match(output(typed),
    /Data\.value\.MagicEffectList\[0\]\.EffectOption\[0\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. EffectOption reads List<BattleSkillBaseOption> elements \(ES3UserType_MOD_BattleSkillEffectData\.ReadObject\)/);
  const typedOk = await validate({ MagicEffectList: [{
    __type: "MOD.BattleSkillEffectData,Assembly-CSharp", ...effect([change, buffChange]),
  }] });
  assert.equal(typedOk.details.ok, true, output(typedOk));
  const deep = await validate({ MagicEffectList: [effect([
    { __type: "BattleSkillEvent.AncientIncantationEffectOption,Assembly-CSharp" },
  ])] });
  assert.equal(deep.details.ok, true, output(deep));

  // A property the magic reader does not read is skipped, as the game skips it,
  // even when it holds a row of the declared effect type with a bad element.
  const skipped = await validate({ UnknownFutureEffectList: [{
    __type: "MOD.BattleSkillEffectData,Assembly-CSharp", ...effect([buffAction]),
  }], MagicEffectList: [effect([change])] });
  assert.equal(skipped.details.ok, true, output(skipped));

  // The same list name on another row type is not magic data.
  rmSync(join(parent, file));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Plain: { __type: "MOD.Buff_DamageOption,Assembly-CSharp", MagicEffectList: [effect([buffAction])] },
  } } }));
  const otherOwner = await run("validate_mod", cwd, parent);
  assert.equal(otherOwner.details.ok, true, output(otherOwner));

  // Ordinary actions nested inside an effect of a magic row keep their own check.
  write(parent, file, JSON.stringify({ Data: { value: {
    __type: "MOD.MagicData,Assembly-CSharp", Id: 201,
    MagicEffectList: [effect([{ __type: "BattleSkillEvent.ConvertToGameOption,Assembly-CSharp", Opts: [check] }])],
  } } }));
  const nested = await run("validate_mod", cwd, parent);
  assert.equal(nested.details.errors.length, 1, output(nested));
  assert.match(output(nested),
    /Data\.value\.MagicEffectList\[0\]\.EffectOption\[0\]\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Opts reads List<BaseOption> elements \(ES3UserType_BattleSkillEvent_ConvertToGameOption\.ReadObject\)/);
});

// Build 21475384: the generated readers of the buff action types read their own
// action lists as List<BaseBuffOption>: ES3UserType_MOD_Buff_DiceCheckOption reads
// SuccessOptions, GreatSuccessOptions, FailOptions and GreatFailOptions that way,
// ES3UserType_MOD_Buff_CheckOption reads SuccessList and FailList, and so on for
// 21 fields of 13 MOD.Buff_* types plus MOD.BuffRandomData.BuffOpts. Each element
// must be a MOD.BaseBuffOption. The parent row is reached through the buff event
// action list, and the report names the reader of the parent that owns the list.
test("buff action lists nested in a buff action read BaseBuffOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Buff/201.txt");
  const validate = async (funcs) => {
    write(parent, file, JSON.stringify({ Data: { value: {
      __type: "MOD.BuffTableData,Assembly-CSharp", Id: 201,
      Events: [{ EBuffTrigger: 1, DiceCheckElements: [], Checks: [], SatisfyAny: false, Funcs: funcs, CanBeDisabled: false }],
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const damage = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const battleSkillAction = { __type: "BattleSkillEvent.BuffChangeOption,Assembly-CSharp", ChangeType: 1 };
  const dice = (great) => ({ __type: "MOD.Buff_DiceCheckOption,Assembly-CSharp",
    SuccessOptions: [], GreatSuccessOptions: great, FailOptions: [], GreatFailOptions: [] });

  // The original rows pass. Empty lists and a row that omits all four lists load
  // as empty or null lists and are not reported.
  const original = await validate([dice([damage])]);
  assert.equal(original.details.ok, true, output(original));
  assert.equal((await validate([dice([])])).details.ok, true);
  assert.equal((await validate([{ __type: "MOD.Buff_DiceCheckOption,Assembly-CSharp" }])).details.ok, true);

  // One swap puts the battle-skill action in the buff list. The report names the
  // element's own index, the expected base and the reader of the parent row.
  const swapped = await validate([dice([damage, battleSkillAction])]);
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Game\/Buff\/201\.txt: Data\.value\.Events\[0\]\.Funcs\[0\]\.GreatSuccessOptions\[1\]: element __type "BattleSkillEvent\.BuffChangeOption,Assembly-CSharp" is a BattleSkillBaseOption type, not the expected MOD\.BaseBuffOption\. GreatSuccessOptions reads List<BaseBuffOption> elements \(ES3UserType_MOD_Buff_DiceCheckOption\.ReadObject\)/);
  assert.deepEqual(swapped.details.warnings, original.details.warnings);
  assert.deepEqual(swapped.details.references, original.details.references);

  // The index follows the bad element's position in its own list.
  const placed = await validate([dice([battleSkillAction, damage])]);
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Data\.value\.Events\[0\]\.Funcs\[0\]\.GreatSuccessOptions\[0\]: element __type "BattleSkillEvent\.BuffChangeOption/);

  // A sibling list on another parent keeps its own field name and reader.
  const sibling = await validate([{ __type: "MOD.Buff_CheckOption,Assembly-CSharp",
    CheckList: [], SuccessList: [damage], FailList: [battleSkillAction] }]);
  assert.equal(sibling.details.errors.length, 1, output(sibling));
  assert.match(output(sibling),
    /Data\.value\.Events\[0\]\.Funcs\[0\]\.FailList\[0\]: element __type "BattleSkillEvent\.BuffChangeOption,Assembly-CSharp" is a BattleSkillBaseOption type, not the expected MOD\.BaseBuffOption\. FailList reads List<BaseBuffOption> elements \(ES3UserType_MOD_Buff_CheckOption\.ReadObject\)/);

  // The list itself must be an array, as ES3JSONReader.StartReadCollection needs.
  const shape = await validate([{ ...dice([damage]), SuccessOptions: damage }]);
  assert.equal(shape.details.ok, false, output(shape));
  assert.match(output(shape),
    /Data\.value\.Events\[0\]\.Funcs\[0\]\.SuccessOptions: SuccessOptions is a JSON object, not a JSON array\. .*Expected an array of MOD\.BaseBuffOption\./s);

  // A property the DiceCheckOption reader does not read is skipped, as the game
  // skips it, and it reaches no list check.
  const skipped = await validate([{ ...dice([damage]), UnknownFutureGreatSuccessOptions: [battleSkillAction] }]);
  assert.equal(skipped.details.ok, true, output(skipped));

  // A deeper subclass of the same hierarchy is legal, and its own list is checked
  // at its own path.
  const deep = await validate([dice([{ __type: "MOD.Buff_WhileOption,Assembly-CSharp", WhileOpts: [damage] }])]);
  assert.equal(deep.details.ok, true, output(deep));
  const deeper = await validate([dice([{ __type: "MOD.Buff_WhileOption,Assembly-CSharp", WhileOpts: [battleSkillAction] }])]);
  assert.equal(deeper.details.errors.length, 1, output(deeper));
  assert.match(output(deeper),
    /Data\.value\.Events\[0\]\.Funcs\[0\]\.GreatSuccessOptions\[0\]\.WhileOpts\[0\]: element __type "BattleSkillEvent\.BuffChangeOption,Assembly-CSharp" is a BattleSkillBaseOption type, not the expected MOD\.BaseBuffOption\. WhileOpts reads List<BaseBuffOption> elements \(ES3UserType_MOD_Buff_WhileOption\.ReadObject\)/);
});

// The same list name reads the other base on a battle-skill parent:
// ES3UserType_BattleSkillEvent_DiceCheckOption reads GreatSuccessOptions as
// List<BattleSkillBaseOption>, so a buff action in that list is reported there.
// The verdict therefore follows the parent type and its reader, not the name.
test("the same list name on a battle-skill parent reads BattleSkillBaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/BattleSkill/201.txt");
  const validate = async (effects) => {
    write(parent, file, JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 201, EffectList: effects,
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const effect = (options) => ({ Trigger: 1, EffectChecks: [], EffectOption: options, AnyCheckReach: false });
  const change = { __type: "BattleSkillEvent.ChangeValueOption,Assembly-CSharp", ChangeType: 1 };
  const damage = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const dice = (great) => ({ __type: "BattleSkillEvent.DiceCheckOption,Assembly-CSharp",
    SuccessOptions: [], DiffSuccessOptions: [], GreatSuccessOptions: great, FailOptions: [], GreatFailOptions: [] });

  const original = await validate([effect([change, dice([change])])]);
  assert.equal(original.details.ok, true, output(original));
  assert.equal((await validate([effect([dice([])])])).details.ok, true);

  // The second effect carries the dice row, so the bad element sits at [1] of that
  // effect's own list and is reported with the battle-skill reader.
  const swapped = await validate([effect([change, dice([change, damage])])]);
  assert.equal(swapped.details.ok, false, output(swapped));
  assert.equal(swapped.details.errors.length, 1, output(swapped));
  assert.match(output(swapped),
    /Game\/BattleSkill\/201\.txt: Data\.value\.EffectList\[0\]\.EffectOption\[1\]\.GreatSuccessOptions\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. GreatSuccessOptions reads List<BattleSkillBaseOption> elements \(ES3UserType_BattleSkillEvent_DiceCheckOption\.ReadObject\)/);
  assert.deepEqual(swapped.details.warnings, original.details.warnings);
  assert.deepEqual(swapped.details.references, original.details.references);

  // A second list of the same row keeps its own name and index.
  const placed = await validate([effect([{ ...dice([]), FailOptions: [change, damage] }])]);
  assert.equal(placed.details.errors.length, 1, output(placed));
  assert.match(output(placed),
    /Data\.value\.EffectList\[0\]\.EffectOption\[0\]\.FailOptions\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type/);

  // GamePlayEvent.Battle.ConvertToBattleSkillOption is an ordinary action of the
  // room hierarchy whose own reader declares List as List<BattleSkillBaseOption>.
  rmSync(join(parent, file));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Convert: { __type: "GamePlayEvent.Battle.ConvertToBattleSkillOption,Assembly-CSharp", List: [change, damage] },
  } } }));
  const converted = await run("validate_mod", cwd, parent);
  assert.equal(converted.details.errors.length, 1, output(converted));
  assert.match(output(converted),
    /Design\.value\.Convert\.List\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. List reads List<BattleSkillBaseOption> elements \(ES3UserType_GamePlayEvent_Battle_ConvertToBattleSkillOption\.ReadObject\)/);
});

// Build 21475384: ES3UserType_MOD_Buff_CustomRandomOption reads ConfigData as
// List<BuffRandomData> and ES3UserType_BattleSkillEvent_BattleSkillRandom reads
// ConfigData as List<BattleSkillRandomData>. The editor writes those random-group
// rows without __type, so only the declaring field supplies the reader, and that
// reader in turn owns BuffOpts/SkillOpts.
test("random groups read their BuffOpts and SkillOpts through the declared ConfigData field", async (t) => {
  const { cwd, parent } = fixture(t);
  const buff = join(config, "Game/Buff/201.txt");
  const skill = join(config, "Game/BattleSkill/201.txt");
  const damage = { __type: "MOD.Buff_DamageOption,Assembly-CSharp", IsDirectDamage: false };
  const change = { __type: "BattleSkillEvent.ChangeValueOption,Assembly-CSharp", ChangeType: 1 };

  // Buff side: BuffOpts is List<BaseBuffOption>.
  const validateBuff = async (groups) => {
    write(parent, buff, JSON.stringify({ Data: { value: {
      __type: "MOD.BuffTableData,Assembly-CSharp", Id: 201,
      Events: [{ EBuffTrigger: 1, DiceCheckElements: [], Checks: [], SatisfyAny: false, CanBeDisabled: false, Funcs: [
        { __type: "MOD.Buff_CustomRandomOption,Assembly-CSharp", ConfigData: groups },
      ] }],
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const originalBuff = await validateBuff([{ TarRandomValue: 1, BuffOpts: [damage] }]);
  assert.equal(originalBuff.details.ok, true, output(originalBuff));
  assert.equal((await validateBuff([])).details.ok, true);
  assert.equal((await validateBuff([{ TarRandomValue: 1, BuffOpts: [] }])).details.ok, true);

  const swappedBuff = await validateBuff([{ TarRandomValue: 1, BuffOpts: [damage, change] }]);
  assert.equal(swappedBuff.details.ok, false, output(swappedBuff));
  assert.equal(swappedBuff.details.errors.length, 1, output(swappedBuff));
  assert.match(output(swappedBuff),
    /Game\/Buff\/201\.txt: Data\.value\.Events\[0\]\.Funcs\[0\]\.ConfigData\[0\]\.BuffOpts\[1\]: element __type "BattleSkillEvent\.ChangeValueOption,Assembly-CSharp" is a BattleSkillBaseOption type, not the expected MOD\.BaseBuffOption\. BuffOpts reads List<BaseBuffOption> elements \(ES3UserType_MOD_BuffRandomData\.ReadObject\)/);
  assert.deepEqual(swappedBuff.details.warnings, originalBuff.details.warnings);
  assert.deepEqual(swappedBuff.details.references, originalBuff.details.references);

  // Battle-skill side: SkillOpts is List<BattleSkillBaseOption>.
  rmSync(join(parent, buff));
  const validateSkill = async (groups) => {
    write(parent, skill, JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 201,
      EffectList: [{ Trigger: 1, EffectChecks: [], AnyCheckReach: false, EffectOption: [
        { __type: "BattleSkillEvent.BattleSkillRandom,Assembly-CSharp", ConfigData: groups },
      ] }],
    } } }));
    return run("validate_mod", cwd, parent);
  };
  const originalSkill = await validateSkill([{ TarRandomValue: 0, SkillOpts: [change] }]);
  assert.equal(originalSkill.details.ok, true, output(originalSkill));
  assert.equal((await validateSkill([{ TarRandomValue: 0, SkillOpts: [] }])).details.ok, true);

  const swappedSkill = await validateSkill([{ TarRandomValue: 0, SkillOpts: [change, damage] }]);
  assert.equal(swappedSkill.details.ok, false, output(swappedSkill));
  assert.equal(swappedSkill.details.errors.length, 1, output(swappedSkill));
  assert.match(output(swappedSkill),
    /Game\/BattleSkill\/201\.txt: Data\.value\.EffectList\[0\]\.EffectOption\[0\]\.ConfigData\[0\]\.SkillOpts\[1\]: element __type "MOD\.Buff_DamageOption,Assembly-CSharp" is a BaseBuffOption type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. SkillOpts reads List<BattleSkillBaseOption> elements \(ES3UserType_BattleSkillEvent_BattleSkillRandomData\.ReadObject\)/);
});

// Every nested List<BaseBuffOption>/List<BattleSkillBaseOption> field in
// native-element-types.ts is checked. This sweep builds one typed row per parent,
// puts one wrong element in every registered field, and reads the table itself: a
// field that stops being checked, a row whose reader name is wrong, or a new field
// added without a test fails here. The 37 fields are the build's serialized lists
// of the two hierarchies minus the two outer slots T17 checks.
test("every registered nested buff and battle-skill action list is checked at its own field", async (t) => {
  const { cwd, parent } = fixture(t);
  const { nestedListSchemas } = await import("../.pi/lib/native-element-types.ts");
  const wrong = {
    BaseBuffOption: { __type: "BattleSkillEvent.DirectDamageOption,Assembly-CSharp" },
    BattleSkillBaseOption: { __type: "MOD.Buff_DamageOption,Assembly-CSharp" },
  };
  const design = { name: "Root" };
  const expected = [];
  let index = 0;
  for (const [type, schema] of nestedListSchemas) {
    // The table also holds the trait action lists, which have their own test.
    const slots = schema.slots.filter((slot) => slot.base === "BaseBuffOption" || slot.base === "BattleSkillBaseOption");
    if (!slots.length) continue;
    const row = { __type: type + ",Assembly-CSharp" };
    const key = "Case" + index++;
    design[key] = row;
    for (const slot of slots) {
      row[slot.field] = [wrong[slot.base]];
      expected.push({ path: "Design.value." + key + "." + slot.field + "[0]", base: slot.base, reader: schema.method });
    }
  }
  // 37 fields over 23 Buff and battle-skill parent types; the six trait parents
  // below them are fixed by build 21475384 and have their own test.
  assert.equal(nestedListSchemas.size, 29);
  assert.equal(expected.length, 37);
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  const typeErrors = result.details.errors.filter((error) => error.includes(": Design.value.Case"));
  assert.equal(typeErrors.length, expected.length, output(result));
  for (const { path, base, reader } of expected) {
    const hit = typeErrors.find((error) => error.includes(": " + path + ": "));
    assert.ok(hit, path + " is not reported: " + output(result));
    assert.ok(hit.includes("the expected " + (base === "BaseBuffOption" ? "MOD.BaseBuffOption" : "BattleSkillEvent.BattleSkillBaseOption")), path + " names its base: " + hit);
    assert.ok(hit.includes("(" + reader + ")"), path + " names " + reader + ": " + hit);
  }
  // A row of another type that happens to carry the same field name is not read
  // by any of these readers, so it stays unchecked.
  rmSync(join(parent, room));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Plain: { __type: "MOD.Buff_ClearCurrentAction,Assembly-CSharp", SuccessOptions: [wrong.BaseBuffOption] },
  } } }));
  const otherOwner = await run("validate_mod", cwd, parent);
  assert.equal(otherOwner.details.ok, true, output(otherOwner));
});

// Every List<MOD.BaseBuffCheck>/List<BattleSkillEvent.BattleSkillBaseCheck> field
// in native-element-types.ts is checked against its own hierarchy. One typed row
// per parent holds one wrong element in every registered field, so the sweep
// reads the table itself: a field that stops being checked, a row whose reader
// name is wrong, or a new field without a test fails here. The 11 fields and the
// 10 parent types are fixed by build 21475384: four Buff lists and seven
// battle-skill lists, two of them the outer slots in readerSchemas.
test("every registered buff and battle-skill condition list is checked at its own field", async (t) => {
  const { cwd, parent } = fixture(t);
  const { readerSchemas, nestedCheckListSchemas } = await import("../.pi/lib/native-element-types.ts");
  const wrong = {
    BaseBuffCheck: { __type: "BattleSkillEvent.FilterCheck,Assembly-CSharp" },
    BattleSkillBaseCheck: { __type: "MOD.Buff_LayerCheck,Assembly-CSharp" },
  };
  const expectedName = {
    BaseBuffCheck: "MOD.BaseBuffCheck",
    BattleSkillBaseCheck: "BattleSkillEvent.BattleSkillBaseCheck",
  };
  const actualBase = {
    BaseBuffCheck: "BattleSkillBaseCheck",
    BattleSkillBaseCheck: "BaseBuffCheck",
  };
  const design = { name: "Root" };
  const expected = [];
  let index = 0;
  // The two outer lists belong to a readerSchemas row; the other nine to rows of
  // the nested table.
  for (const [type, schema] of readerSchemas) {
    const slots = schema.slots.filter((slot) => slot.base === "BaseBuffCheck" || slot.base === "BattleSkillBaseCheck");
    if (!slots.length) continue;
    const key = "Case" + index++;
    const row = { __type: type + ",Assembly-CSharp" };
    design[key] = row;
    for (const slot of slots) {
      row[slot.field] = [wrong[slot.base]];
      expected.push({ path: "Design.value." + key + "." + slot.field + "[0]", base: slot.base, reader: schema.method });
    }
  }
  for (const [type, schema] of nestedCheckListSchemas) {
    // The table also holds the trait condition list, whose base has its own test.
    const slots = schema.slots.filter((slot) => slot.base === "BaseBuffCheck" || slot.base === "BattleSkillBaseCheck");
    if (!slots.length) continue;
    const key = "Case" + index++;
    const row = { __type: type + ",Assembly-CSharp" };
    design[key] = row;
    for (const slot of slots) {
      row[slot.field] = [wrong[slot.base]];
      expected.push({ path: "Design.value." + key + "." + slot.field + "[0]", base: slot.base, reader: schema.method });
    }
  }
  assert.equal(expected.length, 11);
  assert.equal(nestedCheckListSchemas.size, 9);
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  const typeErrors = result.details.errors.filter((error) => error.includes(": Design.value.Case"));
  assert.equal(typeErrors.length, expected.length, output(result));
  for (const { path, base, reader } of expected) {
    const hit = typeErrors.find((error) => error.includes(": " + path + ": "));
    assert.ok(hit, path + " is not reported: " + output(result));
    assert.ok(hit.includes("is a " + actualBase[base] + " type, not the expected " + expectedName[base]), path + " names its base: " + hit);
    assert.ok(hit.includes("(" + reader + ")"), path + " names " + reader + ": " + hit);
  }
  // An empty list of either hierarchy is a legal value and reports nothing.
  for (const key of Object.keys(design)) {
    if (key === "name") continue;
    for (const field of Object.keys(design[key])) {
      if (field !== "__type") design[key][field] = [];
    }
  }
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
  const empty = await run("validate_mod", cwd, parent);
  assert.equal(empty.details.ok, true, output(empty));
  // The same field name on another parent keeps that parent's own base: the trait
  // reader's Checks holds MOD.TraitEvent.BaseTraitCheck elements, so this parent
  // does not accept a battle-skill condition. The trait test covers the positive
  // shape of that list.
  rmSync(join(parent, room));
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Plain: { __type: "MOD.TraitEvent.CheckOption,Assembly-CSharp", Checks: [wrong.BattleSkillBaseCheck] },
  } } }));
  const otherOwner = await run("validate_mod", cwd, parent);
  assert.equal(otherOwner.details.errors.length, 1, output(otherOwner));
  assert.ok(otherOwner.details.errors[0].includes(
    "Checks[0]: element __type \"MOD.Buff_LayerCheck,Assembly-CSharp\" is a BaseBuffCheck type, not the expected MOD.TraitEvent.BaseTraitCheck."),
    output(otherOwner));
});

// The seven condition lists the workshop fills keep the reading path of the real
// package: Buff events and battle-skill effects carry no __type (their parent
// field declares the type), so does every target selector, and the Magic reader
// holds two of the lists itself. File names and indices below are the fixture's;
// every case swaps one element of the valid project and restores it.
test("the seven workshop condition shapes report one swapped type at their own path", async (t) => {
  const { cwd, parent } = fixture(t);
  const game = join(config, "Game");
  const buffCheck = () => ({ __type: "MOD.Buff_LayerCheck,Assembly-CSharp", IsSelf: true, BuffId: 1, CompareType: 1, Value: 1 });
  const skillCheck = () => ({ __type: "BattleSkillEvent.FilterCheck,Assembly-CSharp" });
  const buffLayer = { __type: "MOD.Buff_LayerCheck,Assembly-CSharp" };
  const targetBehavior = { __type: "BattleSkillEvent.TargetBehaviorCheck,Assembly-CSharp" };
  const target = (checks) => ({
    Checks: checks, TargetType: 1, TargetId: 0,
    UseWeaponTargetType: false, RandomSelectTarget: false, CanChooseDeathRole: false,
  });
  const writeTables = (model) => {
    write(parent, join(game, "Buff/201.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.BuffTableData,Assembly-CSharp", Id: 201,
      Events: [
        { EBuffTrigger: 1, DiceCheckElements: [], Checks: [], SatisfyAny: false, Funcs: [{
          __type: "MOD.Buff_CheckOption,Assembly-CSharp", CheckList: model.buffCheckList,
          SatisfyAny: false, SuccessList: [], FailList: [],
        }] },
        { EBuffTrigger: 1, DiceCheckElements: [], Checks: model.buffChecks, SatisfyAny: false, Funcs: [] },
      ],
    } } }));
    write(parent, join(game, "MonsterBattleSkill/202.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 202, ShowCheck: [], TargetSelectDatas: [],
      EffectList: [{ Trigger: 1, EffectChecks: model.effectChecks, EffectOption: [], AnyCheckReach: false }],
    } } }));
    write(parent, join(game, "BattleSkill/203.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 203,
      ShowCheck: model.showCheck, EffectList: [], TargetSelectDatas: [target(model.battleTarget)],
    } } }));
    write(parent, join(game, "Magic/720.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.MagicData,Assembly-CSharp", Id: 720,
      CheckList: model.magicCheck, ShowCheckList: model.magicShow, MagicEffectList: [],
      TargetSelectDatas: [target([]), target(model.magicTarget)],
    } } }));
  };
  const model = () => ({
    buffChecks: [buffCheck(), buffCheck()],
    buffCheckList: [buffCheck(), buffCheck()],
    effectChecks: [skillCheck()],
    showCheck: [skillCheck(), skillCheck()],
    magicShow: [skillCheck()],
    magicCheck: [skillCheck(), skillCheck()],
    magicTarget: [skillCheck(), skillCheck()],
    battleTarget: [skillCheck()],
  });
  writeTables(model());
  const original = await run("validate_mod", cwd, parent);
  assert.equal(original.details.ok, true, output(original));

  const buffWrong = /is a BattleSkillBaseCheck type, not the expected MOD\.BaseBuffCheck\./;
  const skillWrong = (field, reader) => new RegExp(
    "is a BaseBuffCheck type, not the expected BattleSkillEvent\\.BattleSkillBaseCheck\\. " +
    field + " reads List<BattleSkillBaseCheck> elements \\(" + reader + "\\).");
  const swaps = [
    ["Buff event Checks", "Game/Buff/201.txt: Data.value.Events[1].Checks[1]", buffWrong, (m) => {
      m.buffChecks[1] = targetBehavior;
    }],
    ["Buff check-option CheckList", "Game/Buff/201.txt: Data.value.Events[0].Funcs[0].CheckList[1]", buffWrong, (m) => {
      m.buffCheckList[1] = targetBehavior;
    }],
    ["battle-skill effect EffectChecks", "Game/MonsterBattleSkill/202.txt: Data.value.EffectList[0].EffectChecks[0]", skillWrong("EffectChecks", "ES3UserType_MOD_BattleSkillEffectData\\.ReadObject"), (m) => {
      m.effectChecks[0] = buffLayer;
    }],
    ["battle-skill ShowCheck", "Game/BattleSkill/203.txt: Data.value.ShowCheck[1]", skillWrong("ShowCheck", "ES3UserType_MOD_BattleSkillTableData\\.ReadObject"), (m) => {
      m.showCheck[1] = buffLayer;
    }],
    ["magic ShowCheckList", "Game/Magic/720.txt: Data.value.ShowCheckList[0]", skillWrong("ShowCheckList", "ES3UserType_MOD_MagicData\\.ReadObject"), (m) => {
      m.magicShow[0] = buffLayer;
    }],
    ["magic CheckList", "Game/Magic/720.txt: Data.value.CheckList[1]", skillWrong("CheckList", "ES3UserType_MOD_MagicData\\.ReadObject"), (m) => {
      m.magicCheck[1] = buffLayer;
    }],
    ["magic target selector", "Game/Magic/720.txt: Data.value.TargetSelectDatas[1].Checks[1]", skillWrong("Checks", "ES3UserType_MOD_TargetSelectData\\.ReadObject"), (m) => {
      m.magicTarget[1] = buffLayer;
    }],
    // The same target-selector hop on the battle-skill side, so both declaring
    // fields of build 21475384 reach the TargetSelectData reader.
    ["battle-skill target selector", "Game/BattleSkill/203.txt: Data.value.TargetSelectDatas[0].Checks[0]", skillWrong("Checks", "ES3UserType_MOD_TargetSelectData\\.ReadObject"), (m) => {
      m.battleTarget[0] = buffLayer;
    }],
  ];
  for (const [label, location, pattern, mutate] of swaps) {
    const changed = model();
    mutate(changed);
    writeTables(changed);
    const swapped = await run("validate_mod", cwd, parent);
    assert.equal(swapped.details.ok, false, label + ": " + output(swapped));
    assert.equal(swapped.details.errors.length, 1, label + ": " + output(swapped));
    assert.ok(swapped.details.errors[0].includes(location + ": "), label + " is reported at its path: " + output(swapped));
    assert.match(swapped.details.errors[0], pattern, label);
    assert.deepEqual(swapped.details.warnings, original.details.warnings, label);
    assert.deepEqual(swapped.details.references, original.details.references, label);
    writeTables(model());
    const restored = await run("validate_mod", cwd, parent);
    assert.deepEqual(restored.details.errors, original.details.errors, label);
    assert.deepEqual(restored.details.warnings, original.details.warnings, label);
    assert.deepEqual(restored.details.references, original.details.references, label);
  }
});

// Trait records read their three event fields as MOD.TraitEventData, and each
// event reads Inherent and a trigger's Options as List<MOD.TraitEvent.BaseTraitOption>.
// A trait result row reads its four branches the same way, and a trait check
// reads Checks as List<MOD.TraitEvent.BaseTraitCheck>. The rows below carry no
// __type, as the editor writes them, so the declaring fields supply the readers.
// The three positions the task card runs on workshop data come first, then the
// seven other action lists and the condition list.
test("trait records check their action and condition lists", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Trait/301.txt");
  const action = (id = 1) => ({ __type: "MOD.TraitEvent.ActiveBuffOption,Assembly-CSharp", BuffId: id });
  const condition = () => ({ __type: "MOD.TraitEvent.RecordCheck,Assembly-CSharp" });
  const show = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" };
  const traitFile = (value) => write(parent, file, JSON.stringify({ Data: { value } }));
  const validate = async (value) => {
    traitFile(value);
    return run("validate_mod", cwd, parent);
  };
  const expectOk = async (value, label) => {
    const result = await validate(value);
    assert.equal(result.details.ok, true, label + ": " + output(result));
    return result;
  };
  // One report at the inner path, naming the actual hierarchy, the expected base
  // and the reader of the parent that owns the list.
  const expectOne = async (value, path, actual, expected, reader) => {
    const result = await validate(value);
    assert.equal(result.details.errors.length, 1, path + ": " + output(result));
    const error = result.details.errors[0];
    assert.ok(error.includes(": " + path + ": "), path + " is reported at its path: " + error);
    assert.ok(error.includes("is a " + actual + " type, not the expected " + expected + "."), path + " names both bases: " + error);
    assert.ok(error.includes("(" + reader + ")"), path + " names " + reader + ": " + error);
    return result;
  };

  // The three outer positions, in the shape the workshop writes them: the table
  // row carries MOD.TraitData, the event rows carry no __type, and only the leaf
  // actions are typed.
  const dice = () => ({ __type: "MOD.TraitEvent.DiceResultCheckOption,Assembly-CSharp",
    ConfigResultFuncs: { IgnoreGreatResult: false, GreatSuccessOpts: [], SuccessOpts: [action()], FailOpts: [], GreatFailOpts: [] } });
  const workshop = () => ({ __type: "MOD.TraitData,Assembly-CSharp", Id: 301,
    CreateEvent: { Inherent: [action(1), action(2)], Triggers: [{ TriggerType: 201, Options: [dice()] }] },
    WakeEvent: { Inherent: [action(3)], Triggers: [{ TriggerType: 203, Options: [action(4), action(5)] }] } });
  const original = await expectOk(workshop(), "original");
  const traitRecord = "MOD.TraitEvent.RecordCheck,Assembly-CSharp";
  const outer = [
    ["Data.value.CreateEvent.Inherent[1]", (value) => { value.CreateEvent.Inherent[1].__type = traitRecord; },
      "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_TraitEventData.ReadObject"],
    ["Data.value.WakeEvent.Triggers[0].Options[1]",
      (value) => { value.WakeEvent.Triggers[0].Options[1].__type = traitRecord; },
      "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_TriggerFunctionData.ReadObject"],
    ["Data.value.CreateEvent.Triggers[0].Options[0].ConfigResultFuncs.SuccessOpts[0]",
      (value) => { value.CreateEvent.Triggers[0].Options[0].ConfigResultFuncs.SuccessOpts[0].__type = traitRecord; },
      "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_ResultTraitFuncData.ReadObject"],
  ];
  for (const [path, mutate, actual, expected, reader] of outer) {
    const value = workshop();
    mutate(value);
    const swapped = await expectOne(value, path, actual, expected, reader);
    assert.deepEqual(swapped.details.warnings, original.details.warnings, path);
    assert.deepEqual(swapped.details.references, original.details.references, path);
    await expectOk(workshop(), path + " restored");
  }

  // A trait check holds the action branches and the condition list of the same
  // parent. The condition list rejects an action, and each branch rejects a
  // condition; an empty list of either is legal.
  const checkRow = (row) => ({ __type: "MOD.TraitData,Assembly-CSharp", Id: 302,
    CreateEvent: { Inherent: [row] } });
  const checkOption = (overrides) => ({ __type: "MOD.TraitEvent.CheckOption,Assembly-CSharp",
    Checks: [condition()], SuccessOpts: [], FailOpts: [], AnyReach: false, ...overrides });
  await expectOk(checkRow(checkOption({})), "Checks positive");
  await expectOk(checkRow(checkOption({ Checks: [] })), "Checks empty");
  await expectOne(checkRow(checkOption({ Checks: [action()] })), "Data.value.CreateEvent.Inherent[0].Checks[0]",
    "BaseTraitOption", "MOD.TraitEvent.BaseTraitCheck", "ES3UserType_MOD_TraitEvent_CheckOption.ReadObject");
  for (const branch of ["SuccessOpts", "FailOpts"]) {
    await expectOk(checkRow(checkOption({ [branch]: [] })), branch + " empty");
    await expectOk(checkRow(checkOption({ [branch]: [action()] })), branch + " positive");
    await expectOne(checkRow(checkOption({ [branch]: [condition()] })),
      "Data.value.CreateEvent.Inherent[0]." + branch + "[0]",
      "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_TraitEvent_CheckOption.ReadObject");
  }

  // The two other parents that own a trait action list.
  const effects = (list) => ({ __type: "MOD.TraitEvent.BuffTriggerCheckOption,Assembly-CSharp", BuffId: 1, Effects: list });
  await expectOk(checkRow(effects([])), "Effects empty");
  await expectOk(checkRow(effects([action()])), "Effects positive");
  await expectOne(checkRow(effects([condition()])), "Data.value.CreateEvent.Inherent[0].Effects[0]",
    "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_TraitEvent_BuffTriggerCheckOption.ReadObject");
  const funcs = (list) => ({ __type: "MOD.TraitEvent.RoleAttrResultOption,Assembly-CSharp", Funcs: list });
  await expectOk(checkRow(funcs([])), "Funcs empty");
  await expectOk(checkRow(funcs([action()])), "Funcs positive");
  await expectOne(checkRow(funcs([condition()])), "Data.value.CreateEvent.Inherent[0].Funcs[0]",
    "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_TraitEvent_RoleAttrResultOption.ReadObject");

  // The three result branches the workshop leaves empty. Each takes a legal action,
  // rejects a condition at the inner index, and accepts the empty list again.
  const resultRow = (overrides) => ({ __type: "MOD.TraitData,Assembly-CSharp", Id: 303,
    CreateEvent: { Triggers: [{ TriggerType: 201, Options: [{
      __type: "MOD.TraitEvent.DiceResultCheckOption,Assembly-CSharp",
      ConfigResultFuncs: { IgnoreGreatResult: false, GreatSuccessOpts: [], SuccessOpts: [], FailOpts: [], GreatFailOpts: [], ...overrides },
    }] }] } });
  for (const branch of ["GreatSuccessOpts", "FailOpts", "GreatFailOpts"]) {
    await expectOk(resultRow({ [branch]: [] }), branch + " empty");
    await expectOk(resultRow({ [branch]: [action()] }), branch + " filled");
    await expectOne(resultRow({ [branch]: [condition()] }),
      "Data.value.CreateEvent.Triggers[0].Options[0].ConfigResultFuncs." + branch + "[0]",
      "BaseTraitCheck", "MOD.TraitEvent.BaseTraitOption", "ES3UserType_MOD_ResultTraitFuncData.ReadObject");
    await expectOk(resultRow({ [branch]: [] }), branch + " restored empty");
  }

  // The same field names on the sibling result readers keep their own base: a
  // trait result row rejects an ordinary action, an ordinary result row rejects a
  // trait action.
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: {
    name: "Root",
    Trait: { __type: "MOD.TraitEvent.DiceResultCheckOption,Assembly-CSharp",
      ConfigResultFuncs: { SuccessOpts: [show] } },
    Plain: { __type: "MOD.ResultFuncData,Assembly-CSharp", SuccessOpts: [action()] },
  } } }));
  const siblings = await run("validate_mod", cwd, parent);
  assert.equal(siblings.details.errors.length, 2, output(siblings));
  assert.ok(siblings.details.errors[0].includes(": Design.value.Trait.ConfigResultFuncs.SuccessOpts[0]: "), output(siblings));
  assert.ok(siblings.details.errors[0].includes("is a BaseOption type, not the expected MOD.TraitEvent.BaseTraitOption."), output(siblings));
  assert.ok(siblings.details.errors[1].includes(": Design.value.Plain.SuccessOpts[0]: "), output(siblings));
  assert.ok(siblings.details.errors[1].includes("is a BaseTraitOption type, not the expected GamePlayEvent.BaseOption."), output(siblings));
});

// The four condition lists that only exist when a condition or action nests
// another one: a Buff event's Checks can hold a Buff_NotCheck, its Funcs a
// Buff_WhileOption, a battle-skill effect's EffectChecks a CheckListOption and
// its EffectOption a ReselectTargetOption. Each case holds a legal condition, a
// condition of the other hierarchy (reported once, at the inner index), an empty
// list and the restored value.
test("nested conditions check their own condition lists", async (t) => {
  const { cwd, parent } = fixture(t);
  const game = join(config, "Game");
  const buffLegal = () => ({ __type: "MOD.Buff_LayerCheck,Assembly-CSharp" });
  const skillLegal = () => ({ __type: "BattleSkillEvent.FilterCheck,Assembly-CSharp" });
  const writeTables = (inner) => {
    write(parent, join(game, "Buff/201.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.BuffTableData,Assembly-CSharp", Id: 201,
      Events: [{
        EBuffTrigger: 1, DiceCheckElements: [], SatisfyAny: false,
        Checks: [{ __type: "MOD.Buff_NotCheck,Assembly-CSharp", NotChecks: inner.notChecks }],
        Funcs: [{ __type: "MOD.Buff_WhileOption,Assembly-CSharp", WhileChecks: inner.whileChecks, WhileOpts: [] }],
      }],
    } } }));
    write(parent, join(game, "BattleSkill/201.txt"), JSON.stringify({ Data: { value: {
      __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 201, ShowCheck: [], TargetSelectDatas: [],
      EffectList: [{
        Trigger: 1, AnyCheckReach: false,
        EffectChecks: [{ __type: "BattleSkillEvent.CheckListOption,Assembly-CSharp", Checks: inner.checkListOption }],
        EffectOption: [{ __type: "BattleSkillEvent.ReselectTargetOption,Assembly-CSharp", Checks: inner.reselect }],
      }],
    } } }));
  };
  const legal = () => ({
    notChecks: [buffLegal()], whileChecks: [buffLegal()],
    checkListOption: [skillLegal()], reselect: [skillLegal()],
  });
  writeTables(legal());
  const original = await run("validate_mod", cwd, parent);
  assert.equal(original.details.ok, true, output(original));

  const cases = [
    { key: "notChecks", field: "NotChecks", buff: true,
      location: "Game/Buff/201.txt: Data.value.Events[0].Checks[0].NotChecks[0]",
      reader: "ES3UserType_MOD_Buff_NotCheck\\.ReadObject",
      foreign: { __type: "BattleSkillEvent.FilterCheck,Assembly-CSharp" } },
    { key: "whileChecks", field: "WhileChecks", buff: true,
      location: "Game/Buff/201.txt: Data.value.Events[0].Funcs[0].WhileChecks[0]",
      reader: "ES3UserType_MOD_Buff_WhileOption\\.ReadObject",
      foreign: { __type: "BattleSkillEvent.FilterCheck,Assembly-CSharp" } },
    { key: "checkListOption", field: "Checks", buff: false,
      location: "Game/BattleSkill/201.txt: Data.value.EffectList[0].EffectChecks[0].Checks[0]",
      reader: "ES3UserType_BattleSkillEvent_CheckListOption\\.ReadObject",
      foreign: { __type: "MOD.Buff_LayerCheck,Assembly-CSharp" } },
    { key: "reselect", field: "Checks", buff: false,
      location: "Game/BattleSkill/201.txt: Data.value.EffectList[0].EffectOption[0].Checks[0]",
      reader: "ES3UserType_BattleSkillEvent_ReselectTargetOption\\.ReadObject",
      foreign: { __type: "MOD.Buff_LayerCheck,Assembly-CSharp" } },
  ];
  for (const { key, field, buff, location, reader, foreign } of cases) {
    const label = location + " (" + field + ")";
    const inner = legal();
    inner[key] = [foreign];
    writeTables(inner);
    const swapped = await run("validate_mod", cwd, parent);
    assert.equal(swapped.details.ok, false, label + ": " + output(swapped));
    assert.equal(swapped.details.errors.length, 1, label + ": " + output(swapped));
    assert.ok(swapped.details.errors[0].includes(location + ": "), label + " is reported at its path: " + output(swapped));
    assert.match(swapped.details.errors[0], new RegExp(
      "element __type .* is a " + (buff ? "BattleSkillBaseCheck" : "BaseBuffCheck") +
      " type, not the expected " + (buff ? "MOD\\.BaseBuffCheck" : "BattleSkillEvent\\.BattleSkillBaseCheck") +
      "\\. " + field + " reads List<" + (buff ? "BaseBuffCheck" : "BattleSkillBaseCheck") +
      "> elements \\(" + reader + "\\)."), label);
    assert.deepEqual(swapped.details.warnings, original.details.warnings, label);
    assert.deepEqual(swapped.details.references, original.details.references, label);
    // A legal empty list is the boundary case: the reader accepts null and an
    // empty collection without reaching ES3Reader.ReadObject.
    const empty = legal();
    empty[key] = [];
    writeTables(empty);
    const emptied = await run("validate_mod", cwd, parent);
    assert.equal(emptied.details.ok, true, label + " empty list: " + output(emptied));
    writeTables(legal());
    const restored = await run("validate_mod", cwd, parent);
    assert.deepEqual(restored.details.errors, original.details.errors, label);
    assert.deepEqual(restored.details.warnings, original.details.warnings, label);
    assert.deepEqual(restored.details.references, original.details.references, label);
  }
});

// Every ordinary action list in native-element-types.ts is read by the generated
// ES3 reader of its parent type as List<BaseOption> (a single BaseOption for the
// list = 0 fields), so an element of the other hierarchy is reported at its own
// path and index. The parent rows of a real room file often carry no __type; the
// declared type of the action field supplies the reader. The three positions the
// task card runs first come first; the other fields follow as independent rows.
test("ordinary action lists check their elements as BaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const show = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" };
  const dialog = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: "这把刀在这里啊" } } }] };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const validate = async (design) => {
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
    return run("validate_mod", cwd, parent);
  };

  // One typed component holds the three card positions. The TriggerEvent row, the
  // SwitchOption row and the text parser's OptLines are written without __type, as
  // the editor writes them, so only the declared action fields reach their readers.
  const node = () => ({
    name: "Root",
    Node: {
      __type: "MOD_Data_MapNode,Assembly-CSharp",
      OptionsDatas: [{ Options: [{
        __type: "GamePlayEvent.RandomOption,Assembly-CSharp",
        ConfigOpts: [{ __type: "GamePlayEvent.Check.CheckSwitchOption,Assembly-CSharp",
          CheckOptions: [{ Checks: [check], Options: [show, dialog] }] }],
      }] }],
      EventData: {
        Triggers: [{ ConfigFuncs: [show, dialog] }],
        Tags: { Tags: [{ __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
          Opts: [{ __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", OptLines: [show, dialog] }] }] },
      },
    },
  });
  const original = await validate(node());
  assert.equal(original.details.ok, true, output(original));

  const swaps = [
    ["OptLines", (design) => { design.Node.EventData.Tags.Tags[0].Opts[0].OptLines[1] = check; },
      /Design\.value\.Node\.EventData\.Tags\.Tags\[0\]\.Opts\[0\]\.OptLines\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. OptLines reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_TextParserOption\.ReadObject\)/],
    ["TriggerEvent.ConfigFuncs", (design) => { design.Node.EventData.Triggers[0].ConfigFuncs[1] = check; },
      /Design\.value\.Node\.EventData\.Triggers\[0\]\.ConfigFuncs\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. ConfigFuncs reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_TriggerEvent\.ReadObject\)/],
    ["SwitchOption.Options", (design) => { design.Node.OptionsDatas[0].Options[0].ConfigOpts[0].CheckOptions[0].Options[1] = check; },
      /Design\.value\.Node\.OptionsDatas\[0\]\.Options\[0\]\.ConfigOpts\[0\]\.CheckOptions\[0\]\.Options\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Options reads List<BaseOption> elements \(ES3UserType_GamePlayEvent_Check_SwitchOption\.ReadObject\)/],
  ];
  for (const [label, mutate, pattern] of swaps) {
    const design = node();
    mutate(design);
    const swapped = await validate(design);
    assert.equal(swapped.details.ok, false, label + ": " + output(swapped));
    assert.equal(swapped.details.errors.length, 1, label + ": " + output(swapped));
    assert.match(output(swapped), pattern, label);
    assert.deepEqual(swapped.details.warnings, original.details.warnings, label);
    assert.deepEqual(swapped.details.references, original.details.references, label);
    const restored = await validate(node());
    assert.deepEqual(restored.details.errors, original.details.errors, label);
    assert.deepEqual(restored.details.warnings, original.details.warnings, label);
    assert.deepEqual(restored.details.references, original.details.references, label);
  }

  // A slot the handwritten reader already checks must not produce a second
  // report: the action table and readerSchemas name the same Opts field.
  const shared = node();
  shared.Node.EventData.Tags.Tags[0].Opts[0] = check;
  const sharedRun = await validate(shared);
  assert.equal(sharedRun.details.errors.length, 1, output(sharedRun));
  assert.match(output(sharedRun),
    /Tags\[0\]\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. Opts reads List<BaseOption> elements \(ES3UserType_GamePlayTag_TouchTriggerConfig\.ReadObject\)/);

  // The remaining ordinary action fields, one typed row each. Every row holds two
  // valid actions; the second becomes the condition, so the report names index 1
  // and the reader of that row's type.
  const others = () => ({
    name: "Root",
    List: { __type: "GamePlayEvent.Helper.ListOption,Assembly-CSharp", ConfigBaseOpts: [show, show] },
    Fight: { __type: "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp",
      ConfigSuc_Opt: [show, show], ConfigFail_Opt: [show, show] },
    Dark: { __type: "GamePlayEvent.DarkDiceCheckOption,Assembly-CSharp", ConfigFailOpts: [show, show] },
    Skill: { __type: "GamePlayEvent.Skill.SkillCompareOption,Assembly-CSharp", ConfigFailOpt: [show, show] },
    Black: { __type: "GamePlayEvent.TimeLine.ShowBlackScreenOption,Assembly-CSharp", Opts: [show, show] },
    Random: { __type: "GamePlayEvent.WorkShopExtra.CustomRandomOption,Assembly-CSharp",
      AllDatas: [{ Opts: [show, show] }] },
    Story: { __type: "GamePlayEvent.TimeLine.ShowStorySwitchOption,Assembly-CSharp", Nodes: [{ Opts: [show, show] }] },
    StoryText: { __type: "TextStoryData,Assembly-CSharp", Opts: [show, show] },
    Buff: { __type: "MOD.Buff_ConvertToGameOption,Assembly-CSharp", Opts: [show, show] },
    Item: { __type: "MOD.Item_ConvertToGameOption,Assembly-CSharp", Opts: [show, show] },
    ItemUse: { __type: "MOD.Item_ToGameFuntionOption,Assembly-CSharp", Opts: [show, show] },
    Initiative: { __type: "Initiative_ConvertToGameOption,Assembly-CSharp", Opts: [show, show] },
    Door: { __type: "MOD_Data_Door,Assembly-CSharp", ConfigBeforeOpts: [show, show] },
    Content: { __type: "GamePlayEvent.ShowContentOption,Assembly-CSharp",
      Data: { Contents: [{ ConfigTriggerContents: [show, show] }] } },
  });
  const otherFields = [
    ["Design.value.List.ConfigBaseOpts", (d) => { d.List.ConfigBaseOpts[1] = check; },
      "ES3UserType_GamePlayEvent_Helper_ListOption.ReadObject"],
    ["Design.value.Fight.ConfigSuc_Opt", (d) => { d.Fight.ConfigSuc_Opt[1] = check; },
      "ES3UserType_GamePlayEvent_NPC_EnterFightOption.ReadObject"],
    ["Design.value.Fight.ConfigFail_Opt", (d) => { d.Fight.ConfigFail_Opt[1] = check; },
      "ES3UserType_GamePlayEvent_NPC_EnterFightOption.ReadObject"],
    ["Design.value.Dark.ConfigFailOpts", (d) => { d.Dark.ConfigFailOpts[1] = check; },
      "ES3UserType_GamePlayEvent_DarkDiceCheckOption.ReadObject"],
    ["Design.value.Skill.ConfigFailOpt", (d) => { d.Skill.ConfigFailOpt[1] = check; },
      "ES3UserType_GamePlayEvent_Skill_SkillCompareOption.ReadObject"],
    ["Design.value.Black.Opts", (d) => { d.Black.Opts[1] = check; },
      "ES3UserType_GamePlayEvent_TimeLine_ShowBlackScreenOption.ReadObject"],
    ["Design.value.Random.AllDatas[0].Opts", (d) => { d.Random.AllDatas[0].Opts[1] = check; },
      "ES3UserType_GamePlayEvent_WorkShopExtra_RandomOptionData.ReadObject"],
    ["Design.value.Story.Nodes[0].Opts", (d) => { d.Story.Nodes[0].Opts[1] = check; },
      "ES3UserType_BaseStoryData.ReadObject"],
    ["Design.value.StoryText.Opts", (d) => { d.StoryText.Opts[1] = check; },
      "ES3UserType_TextStoryData.ReadObject"],
    ["Design.value.Buff.Opts", (d) => { d.Buff.Opts[1] = check; },
      "ES3UserType_MOD_Buff_ConvertToGameOption.ReadObject"],
    ["Design.value.Item.Opts", (d) => { d.Item.Opts[1] = check; },
      "ES3UserType_MOD_Item_ConvertToGameOption.ReadObject"],
    ["Design.value.ItemUse.Opts", (d) => { d.ItemUse.Opts[1] = check; },
      "ES3UserType_MOD_Item_ToGameFuntionOption.ReadObject"],
    ["Design.value.Initiative.Opts", (d) => { d.Initiative.Opts[1] = check; },
      "ES3UserType_Initiative_ConvertToGameOption.ReadObject"],
    ["Design.value.Door.ConfigBeforeOpts", (d) => { d.Door.ConfigBeforeOpts[1] = check; },
      "ES3UserType_MOD_Data_Door.ReadComponent"],
    ["Design.value.Content.Data.Contents[0].ConfigTriggerContents",
      (d) => { d.Content.Data.Contents[0].ConfigTriggerContents[1] = check; },
      "ES3UserType_GamePlayEvent_ShowContent.ReadObject"],
  ];
  const otherBase = await validate(others());
  assert.equal(otherBase.details.ok, true, output(otherBase));
  for (const [path, mutate, reader] of otherFields) {
    const design = others();
    mutate(design);
    const bad = await validate(design);
    assert.equal(bad.details.errors.length, 1, path + ": " + output(bad));
    const prefix = path + "[1]: element __type \"RecordCheck,Assembly-CSharp\" is a BaseBranchCheck type, " +
      "not the expected GamePlayEvent.BaseOption. ";
    assert.ok(bad.details.errors[0].includes(prefix), path + ": " + bad.details.errors[0]);
    assert.ok(bad.details.errors[0].includes("(" + reader + ")"), path + ": " + bad.details.errors[0]);
    const restored = await validate(others());
    assert.deepEqual(restored.details.errors, otherBase.details.errors, path);
  }

  // Empty lists are legal, and a null single slot loads as null.
  const empty = others();
  empty.List.ConfigBaseOpts = [];
  empty.Fight.ConfigSuc_Opt = [];
  empty.Fight.ConfigFail_Opt = [];
  empty.Dark.ConfigFailOpts = [];
  empty.Skill.ConfigFailOpt = [];
  empty.Black.Opts = [];
  empty.Random.AllDatas[0].Opts = [];
  empty.Story.Nodes[0].Opts = [];
  empty.StoryText.Opts = [];
  empty.Buff.Opts = [];
  empty.Item.Opts = [];
  empty.ItemUse.Opts = [];
  empty.Initiative.Opts = [];
  empty.Door.ConfigBeforeOpts = [];
  empty.Content.Data.Contents[0].ConfigTriggerContents = [];
  const emptyRun = await validate(empty);
  assert.equal(emptyRun.details.ok, true, output(emptyRun));

  // An element without __type is read as the declared base instance, the same
  // rule the handwritten readers follow.
  const baseInstance = others();
  baseInstance.List.ConfigBaseOpts = [{ _baseKey: null }];
  baseInstance.Black.Opts = [{}, show];
  const baseRun = await validate(baseInstance);
  assert.equal(baseRun.details.ok, true, output(baseRun));

  // A single-object slot is read with Read<BaseOption>, so the same base check
  // applies and a list or scalar fails StartReadObject.
  const single = () => ({
    name: "Root",
    Record: { __type: "GamePlayEvent.Record.RecordSwitchOption.RecordSwitchData,Assembly-CSharp", TarOpt: show },
    Storage: { __type: "GamePlayTag.StorageConfig,Assembly-CSharp", ConfigFirstOpt: show },
  });
  const singleBase = await validate(single());
  assert.equal(singleBase.details.ok, true, output(singleBase));
  const tarOpt = single();
  tarOpt.Record.TarOpt = check;
  const tarOptRun = await validate(tarOpt);
  assert.equal(tarOptRun.details.errors.length, 1, output(tarOptRun));
  assert.match(output(tarOptRun),
    /Design\.value\.Record\.TarOpt: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. TarOpt is declared BaseOption \(ES3UserType_GamePlayEvent_Record_RecordSwitchData\.ReadObject\)/);
  const tarShape = single();
  tarShape.Record.TarOpt = [show];
  const tarShapeRun = await validate(tarShape);
  assert.match(output(tarShapeRun),
    /Design\.value\.Record\.TarOpt: TarOpt is a JSON array, not a JSON object\. .*StartReadObject accepts only "\{" or null/s);
  const nullSingle = single();
  nullSingle.Record.TarOpt = null;
  nullSingle.Storage.ConfigFirstOpt = null;
  const nullSingleRun = await validate(nullSingle);
  assert.equal(nullSingleRun.details.ok, true, output(nullSingleRun));
  const storage = single();
  storage.Storage.ConfigFirstOpt = check;
  assert.match(output(await validate(storage)),
    /Design\.value\.Storage\.ConfigFirstOpt: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. ConfigFirstOpt is declared BaseOption \(ES3UserType_GamePlayTag_StorageConfig\.ReadObject\)/);

  // The same field name on another hierarchy keeps its own reader: the battle
  // skill Opts and the trait Funcs are not BaseOption lists. Opts is checked
  // against BattleSkillBaseOption since T18, and Funcs against
  // MOD.TraitEvent.BaseTraitOption since T20, so a branch condition is reported
  // in either list.
  const foreignBattle = await validate((() => {
    const design = others();
    design.Battle = { __type: "BattleSkillEvent.CheckOption,Assembly-CSharp", Opts: [check] };
    return design;
  })());
  assert.equal(foreignBattle.details.errors.length, 1, output(foreignBattle));
  assert.match(output(foreignBattle),
    /Design\.value\.Battle\.Opts\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected BattleSkillEvent\.BattleSkillBaseOption\. Opts reads List<BattleSkillBaseOption> elements \(ES3UserType_BattleSkillEvent_CheckOption\.ReadObject\)/);
  const foreignTrait = await validate((() => {
    const design = others();
    design.Trait = { __type: "MOD.TraitEvent.RoleAttrResultOption,Assembly-CSharp", Funcs: [check] };
    return design;
  })());
  assert.equal(foreignTrait.details.errors.length, 1, output(foreignTrait));
  assert.match(output(foreignTrait),
    /Design\.value\.Trait\.Funcs\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected MOD\.TraitEvent\.BaseTraitOption\. Funcs reads List<BaseTraitOption> elements \(ES3UserType_MOD_TraitEvent_RoleAttrResultOption\.ReadObject\)/);

  // MOD.ResultFuncData's four branches stay on the reader schema path: one report
  // per bad element, named after that reader, not repeated by the action table.
  const result = await validate((() => {
    const design = others();
    design.Dice = { __type: "GamePlayEvent.DiceCheckOption,Assembly-CSharp",
      ConfigResultFuncs: { SuccessOpts: [show, check] } };
    return design;
  })());
  assert.equal(result.details.errors.length, 1, output(result));
  assert.match(output(result),
    /Design\.value\.Dice\.ConfigResultFuncs\.SuccessOpts\[1\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption\. SuccessOpts reads List<BaseOption> elements \(ES3UserType_MOD_ResultFuncData\.ReadObject\)/);
});

// Buff, item and magic records carry the conversions from their own hierarchies
// into ordinary actions. MOD.Buff_ConvertToGameOption, MOD.Item_ConvertToGameOption,
// MOD.Item_ToGameFuntionOption and BattleSkillEvent.ConvertToGameOption all declare
// Opts as List<BaseOption>, so the same check applies to the records themselves.
test("conversion records in buff, item and magic tables check their Opts as BaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const show = { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" };
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const records = [
    ["Game/Buff/100.txt", (opts) => ({ Data: { value: { __type: "MOD.BuffTableData,Assembly-CSharp", Id: 100,
      Events: [{ Funcs: [{ __type: "MOD.Buff_ConvertToGameOption,Assembly-CSharp", Opts: opts }] }] } } }),
      "Data.value.Events[0].Funcs[0].Opts[1]", "ES3UserType_MOD_Buff_ConvertToGameOption.ReadObject"],
    ["Game/Item/200.txt", (opts) => ({ Data: { value: { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 200,
      ConfigData: [{ ConfigResultFuncs: { SuccessOpts: [
        { __type: "MOD.Item_ConvertToGameOption,Assembly-CSharp", Opts: opts },
        { __type: "MOD.Item_ToGameFuntionOption,Assembly-CSharp", Opts: [show, show] },
      ] } }] } } }),
      "Data.value.ConfigData[0].ConfigResultFuncs.SuccessOpts[0].Opts[1]",
      "ES3UserType_MOD_Item_ConvertToGameOption.ReadObject"],
    ["Game/Magic/300.txt", (opts) => ({ Data: { value: { __type: "MOD.MagicTableData,Assembly-CSharp", Id: 300,
      MagicEffectList: [{ EffectOption: [
        { __type: "BattleSkillEvent.ConvertToGameOption,Assembly-CSharp", Opts: opts },
      ] }] } } }),
      "Data.value.MagicEffectList[0].EffectOption[0].Opts[1]",
      "ES3UserType_BattleSkillEvent_ConvertToGameOption.ReadObject"],
  ];
  for (const [file, document, path, reader] of records) {
    write(parent, join(config, file), JSON.stringify(document([show, show])));
    const original = await run("validate_mod", cwd, parent);
    assert.equal(original.details.ok, true, file + ": " + output(original));
    write(parent, join(config, file), JSON.stringify(document([show, check])));
    const bad = await run("validate_mod", cwd, parent);
    assert.equal(bad.details.errors.length, 1, file + ": " + output(bad));
    assert.ok(bad.details.errors[0].includes(": " + path + ": element __type \"RecordCheck,Assembly-CSharp\""), output(bad));
    assert.ok(bad.details.errors[0].includes("(" + reader + ")"), output(bad));
    write(parent, join(config, file), JSON.stringify(document([show, show])));
    const restored = await run("validate_mod", cwd, parent);
    assert.equal(restored.details.ok, true, file + ": " + output(restored));
  }
});

test("equipment trigger actions read their elements as ItemBaseOption", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Item/220.txt");
  const wrongType = "MOD.TraitEvent.RecordCheck,Assembly-CSharp";
  const action = { __type: "MOD.Item_AddBuffOption,Assembly-CSharp", BuffList: [100] };
  const trigger = {
    DisableTrigger: false,
    TriggerType: 12,
    ItemCheckList: [],
    BaseOptions: [action, { __type: "MOD.Item_ChargingOption,Assembly-CSharp", IsSelf: true }],
  };
  const equipment = { __type: "MOD.EquipConfigData,Assembly-CSharp", InfoDatas: [trigger] };
  const item = { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 220, EquipmentConfigData: equipment };
  const document = { Data: { __type: "BaseSheetData,Assembly-CSharp", value: item } };
  const validate = async () => {
    write(parent, file, JSON.stringify(document));
    return (await run("validate_mod", cwd, parent)).details;
  };
  const original = await validate();
  assert.equal(original.ok, true, original.errors.join("\n"));

  const correctType = action.__type;
  action.__type = wrongType;
  const wrong = await validate();
  assert.equal(wrong.errors.length, 1, wrong.errors.join("\n"));
  assert.match(wrong.errors[0],
    /Game\/Item\/220\.txt: Data\.value\.EquipmentConfigData\.InfoDatas\[0\]\.BaseOptions\[0\]: element __type "MOD\.TraitEvent\.RecordCheck,Assembly-CSharp"/);
  assert.match(wrong.errors[0], /is a BaseTraitCheck type, not the expected MOD\.ItemBaseOption\. BaseOptions reads List<ItemBaseOption> elements \(ES3UserType_MOD_ItemConfigInfoData\.ReadObject\)/);
  item.EquipmentConfigData = { __type: "MOD.WeaponConfigData,Assembly-CSharp", InfoDatas: [trigger] };
  assert.deepEqual((await validate()).errors, wrong.errors);
  item.EquipmentConfigData = { InfoDatas: [trigger] };
  assert.deepEqual((await validate()).errors, wrong.errors);
  item.EquipmentConfigData = equipment;

  action.__type = "MOD.UnknownAction,Assembly-CSharp";
  const unknown = await validate();
  assert.deepEqual(unknown.errors, []);
  assert.equal(unknown.ok, false);
  assert.match(unknown.warnings.join("\n"), /\.InfoDatas\[0\]\.BaseOptions\[0\]: Element type "MOD\.UnknownAction,Assembly-CSharp" could not be verified/);
  action.__type = correctType;
  assert.deepEqual(await validate(), original);

  const unreadTrigger = {
    __type: "MOD.ItemConfigInfoData,Assembly-CSharp",
    BaseOptions: [{ __type: wrongType }],
  };
  item.Ignored = { EquipmentConfigData: equipment, ItemConfig: unreadTrigger };
  equipment.Ignored = unreadTrigger;
  trigger.Ignored = unreadTrigger;
  assert.deepEqual(await validate(), original);
});

test("replacement charging triggers read the inherited ItemBaseOption list", async (t) => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "Game/Item/210.txt");
  const action = { __type: "MOD.Item_ChargingOption,Assembly-CSharp", IsSelf: true };
  const item = { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 210, ReplaceChargingConfig: [{ BaseOptions: [action] }] };
  const validate = async () => {
    write(parent, file, JSON.stringify({ Data: { value: item } }));
    return (await run("validate_mod", cwd, parent)).details;
  };
  const original = await validate();
  assert.equal(original.ok, true, original.errors.join("\n"));
  action.__type = "GamePlayEvent.ShowNarratorOption,Assembly-CSharp";
  const wrong = await validate();
  assert.equal(wrong.errors.length, 1, wrong.errors.join("\n"));
  assert.match(wrong.errors[0], /Data\.value\.ReplaceChargingConfig\[0\]\.BaseOptions\[0\]: .*is a BaseOption type, not the expected MOD\.ItemBaseOption\..*ES3UserType_MOD_ReplaceChargingConfigData\.ReadObject/);
  action.__type = "MOD.Item_ChargingOption,Assembly-CSharp";
  assert.deepEqual(await validate(), original);
});

test("skipped fields hide references but Trans_Nodes children expose their component actions", async (t) => {
  const { cwd, parent } = fixture(t);
  const grant = { __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp", Ids: [2147483175] };
  const condition = { __type: "RecordCheck,Assembly-CSharp" };
  const parser = { __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "", List: [], OptLines: [] };
  const doc = JSON.parse(eventRoomText("WaitingRoom", [{
    __type: "GamePlayTag.GameTag,Assembly-CSharp",
    Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [parser] },
  }]));
  const node = doc.Design.value.children[0].children[0].components[1];
  const actions = [];
  const component = {
    __type: "MOD_Data_Node,Assembly-CSharp", EventData: { Triggers: [{ ConfigFuncs: actions }] },
  };
  node.Trans_Nodes = [{ children: [{ children: [{ components: [component] }] }] }];
  const validate = async () => {
    write(parent, room, JSON.stringify(doc));
    return (await run("validate_mod", cwd, parent)).details;
  };
  const baseline = await validate();
  doc.Design.value.Opts = [grant];
  const text = node.EventData.Tags.Tags[0].Config.Opts[0];
  text.Ignored = { __type: "GamePlayEvent.RandomOption,Assembly-CSharp", ConfigOpts: [condition, grant] };
  assert.deepEqual(await validate(), baseline);
  actions.push(condition, grant);
  const result = await validate();
  const field = "Trans_Nodes[0].children[0].children[0].components[0].EventData.Triggers[0].ConfigFuncs";
  assert.ok(result.errors.some(error => error.includes(field + "[0]") && error.includes("RecordCheck")));
  const grants = result.references.filter(ref => ref.id === grant.Ids[0]);
  assert.equal(grants.length, 1);
  assert.ok(grants[0].source.endsWith("." + field + "[1].Ids[0]"));
  actions.length = 0;
  assert.deepEqual(await validate(), baseline);
});

// GamePlayEvent.TextParserOption.ParseScript splits Content, stores the parsed
// command lines in List and the converted actions in OptLines, and Run executes
// OptLines. These cases edit only Content first, so the two stored lists stay on
// the old text, then update them to show the diagnostic disappears.
test("text command lines and the actions OptLines executes stay in step", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t, { populate: false });
  const assets = dirname(installRoot);
  const data = value => JSON.stringify({ Data: { value } });
  write(parent, join(project, "Project.rtmeta"), Buffer.from([0, 255, 0, 120]));
  write(parent, modulePath, JSON.stringify({ Module: { value: { ModuleKey: "Station" } } }));
  write(parent, join(config, "Game/Item/720001.txt"), data({ ItemId: 720001, ItemName: { InputText: "核电池" } }));
  write(parent, join(config, "Game/Item/720002.txt"), data({ ItemId: 720002, ItemName: { InputText: "高性能电池" } }));
  write(assets, "Game/Item/900.txt", data({ ItemId: 900, ItemName: { InputText: "Sample" } }));
  // The bindings MODHelper.LoadTextParserConfig reads, copied from the shipped
  // shape: four text parsers, the two conversions these cases use, the dice-check
  // range command and the keywords the check reads.
  write(assets, "Game/MOD_TextParserSaveData.txt", JSON.stringify({
    TextParserSaveData: { __type: "TextParserSaveData,Assembly-CSharp", value: {
      TextParsers: [
        ["ActionCommandParser", ["^\\[(.*?)\\]$"]],
        ["DialogTextParser", ["^.*[:]$"]],
        ["RangeTextParser", ["->$"]],
        ["CheckTextParser", ["^<(.*?)>$"]],
      ].map(([name, patterns]) => ({ Patterns: patterns, MatchTypeName: name,
        MatchType: { __type: "Game.TextParser." + name + ",Assembly-CSharp" } })),
      Commands: [
        ["RoleGetItemCommandConversion", ["(.*?)获得道具(.+)"]],
        ["SaveRecordCommandConversion", ["存储全局记录:(.+)"]],
      ].map(([name, patterns]) => ({ Patterns: patterns, MatchTypeName: name,
        MatchType: { __type: "Game.TextParser." + name + ",Assembly-CSharp" } })),
      RangeCommands: [{ Keys: ["骰子检定"], TargetLineTypeName: "DiceCheckCommandLine",
        Target: { __type: "Game.TextParser.DiceCheckCommandLine,Assembly-CSharp" } }],
      CheckCommands: [], ParamCommands: [{ Type: 1, Patterns: ["(?:(\\w+)头像)|头像(\\w+)"] }],
      KeywordCommands: ["旁白", "成功事件", "失败事件"].map(Key => ({ Key, Searchs: [Key] })),
    } },
  }));

  const narrator = text => ({ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Localization_Des: { InputText: text } });
  const dialogue = (text, hero = false, npc = null) => ({ __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp",
    Dialogs: [{ Data: { Localization_DesKey: { InputText: text }, Target_Role: { IsHero: hero, TargetNpcKey: npc, TargetNodeKey: null } } }] });
  const grant = ids => ({ __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp", Id: 0, Ids: ids });
  const record = key => ({ __type: "GamePlayEvent.Record.SaveRecordOption,Assembly-CSharp", RecordType: 1, WorldKey: key });
  const dice = (success, fail) => ({ __type: "GamePlayEvent.DiceCheckOption,Assembly-CSharp", CheckSkillId: 301,
    ConfigResultFuncs: { SuccessOpts: success, FailOpts: fail } });
  const commandLine = command => ({ __type: "Game.TextParser.ActionCommandLine,Assembly-CSharp", Command: command });
  const dialogLine = (role, text) => ({ __type: "Game.TextParser.DialogueCommandLine,Assembly-CSharp", RoleCommand: role, Text: text });
  const diceLine = contents => ({ __type: "Game.TextParser.DiceCheckCommandLine,Assembly-CSharp", StartLine: "骰子检定->", Contents: contents });

  const validate = async option => {
    const design = eventRoomText("WaitingRoom", [{ __type: "GamePlayTag.GameTag,Assembly-CSharp",
      Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [option] } }]);
    write(parent, room, design.replace(/"([^"\\]|\\[\s\S])*"/g, token => quoteEs3String(JSON.parse(token))));
    return validateInstallation(cwd, parent);
  };
  const action = "Assets/Resources/Config/GameModules/Station/Room/WaitingRoom.txt: Design.value.children[0].children[0].components[1].EventData.Tags.Tags[0].Config.Opts[0]";

  // --- Dialogue: only Content changes; List and OptLines keep the old line.
  const speech = (content, text, role = "影山姬") => ({
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: content,
    List: [dialogLine(role + "：", text)], OptLines: [dialogue(text, false, role)],
  });
  const speechOption = speech("影山姬：\r\n核电池？", "核电池？");
  const alignedSpeech = await validate(speechOption);
  assert.equal(alignedSpeech.details.ok, true, output(alignedSpeech));

  await t.test("Chinese head icon parameters preserve speaker checks and literal hyphens", async () => {
    for (const suffix of ["开心头像", "头像开心"]) {
      const role = "珍妮-" + suffix;
      const option = speech(role + "：\n你好。", "你好。", role);
      const data = option.OptLines[0].Dialogs[0].Data;
      data.HeadIconStr = "开心";
      data.Target_Role.TargetNpcKey = "珍妮";
      const aligned = await validate(option);
      assert.deepEqual(aligned.details.errors, [], output(aligned));
      data.Target_Role.TargetNpcKey = "詹森";
      const wrong = await validate(option);
      assert.match(wrong.details.errors[0], /Target_Role.*speaks as "珍妮"/);
    }
    const literal = speech("调查员-甲：\n你好。", "你好。", "调查员-甲");
    const aligned = await validate(literal);
    assert.deepEqual(aligned.details.errors, [], output(aligned));
  });

  await t.test("BEIKEJIE expression actions do not consume dialogue or narration", async () => {
    const expression = (npc, box) => {
      const option = dialogue(null, false, npc);
      Object.assign(option.Dialogs[0].Data, { ShowType: 1, ExpressionBox: box });
      return option;
    };
    const think = "【道尔顿表情思考】";
    const angry = "【工人表情愤怒】";
    const option = {
      __type: "GamePlayEvent.TextParserOption,Assembly-CSharp",
      Content: [think, "道尔顿:", "稍等。", angry, "旁白:", "门开了。", "工人:", "让开！"].join("\n"),
      List: [commandLine(think), dialogLine("道尔顿:", "稍等。"), commandLine(angry),
        dialogLine("旁白:", "门开了。"), dialogLine("工人:", "让开！")],
      OptLines: [expression("道尔顿", 13), dialogue("稍等。", false, "道尔顿"),
        expression("工人", 0), narrator("门开了。"), dialogue("让开！", false, "工人")],
    };
    const aligned = await validate(option);
    assert.deepEqual(aligned.details.errors, [], output(aligned));

    const spoken = option.OptLines[1].Dialogs[0].Data;
    spoken.ShowType = 0;
    spoken.Localization_DesKey.InputText = null;
    const blank = await validate(option);
    assert.equal(blank.details.errors.length, 1, output(blank));
    assert.match(blank.details.errors[0], /OptLines\[1\].*Content line 2/);
    spoken.Localization_DesKey.InputText = "稍等。";
    option.OptLines[4].Dialogs[0].Data.Target_Role.TargetNpcKey = "道尔顿";
    const wrongSpeaker = await validate(option);
    assert.equal(wrongSpeaker.details.errors.length, 1, output(wrongSpeaker));
    assert.match(wrongSpeaker.details.errors[0], /OptLines\[4\].*Content line 7/);
  });

  // A field the reader does not declare never reaches the game, so an action
  // there is not executed and must not be reported. The same element in the
  // reader's OptLines is reported.
  const skippedAction = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "影山姬：\r\n核电池？",
    List: [dialogLine("影山姬：", "核电池？")], OptLines: [dialogue("核电池？", false, "影山姬")],
    Ignored: { __type: "GamePlayEvent.DiceCheckOption,Assembly-CSharp",
      ConfigResultFuncs: { SuccessOpts: [{ __type: "RecordCheck,Assembly-CSharp" }] } },
  };
  const skipped = await validate(skippedAction);
  assert.equal(skipped.details.ok, true, output(skipped));
  const badOptLine = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "", List: [],
    OptLines: [{ __type: "RecordCheck,Assembly-CSharp" }],
  };
  const reportedBadAction = await validate(badOptLine);
  assert.equal(reportedBadAction.details.errors.length, 1, output(reportedBadAction));
  assert.match(output(reportedBadAction), /OptLines\[0\]: element __type "RecordCheck,Assembly-CSharp" is a BaseBranchCheck type, not the expected GamePlayEvent\.BaseOption/);
  speechOption.Content = "影山姬：\r\n核电池在哪里？";
  const staleLine = await validate(speechOption);
  assert.equal(staleLine.details.errors.length, 1, output(staleLine));
  assert.match(output(staleLine), /OptLines\[0\]\.Dialogs\[0\]\.Data\.Localization_DesKey\.InputText: Content line 1 \("影山姬："\) reads "核电池在哪里？", but the executed action still holds "核电池？"/);
  assert.match(output(staleLine), /List\[0\] still holds/);
  // Rebuild the command record as well and leave only the executed action stale.
  // ParseScript writes List and OptLines in one pass and Run plays OptLines only,
  // so the difference stands whether or not the two stored lists agree.
  speechOption.List = [dialogLine("影山姬：", "核电池在哪里？")];
  const staleAction = await validate(speechOption);
  assert.equal(staleAction.details.errors.length, 1, output(staleAction));
  assert.match(output(staleAction), /reads "核电池在哪里？", but the executed action still holds "核电池？"/);
  assert.doesNotMatch(output(staleAction), /List\[0\] still holds/);
  speechOption.OptLines = [dialogue("核电池在哪里？", false, "影山姬")];
  const syncedSpeech = await validate(speechOption);
  assert.equal(syncedSpeech.details.ok, true, output(syncedSpeech));

  // In the AVG dialogue path, GetDialogGroupStr drops empty lines before
  // displaying the text.
  const blankLine = await validate(speech("影山姬：\r\n核电池？\r\n", "核电池？"));
  assert.equal(blankLine.details.ok, true, output(blankLine));
  assert.deepEqual(blankLine.details.warnings, []);

  // The shipped workshop project already holds records written that way: the
  // command record carries the blank line and the executed action does not. A
  // normal Content edit there must still be reported.
  const drifted = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "影山姬：\r\n核电池？\r\n",
    List: [dialogLine("影山姬：", "核电池？\n")], OptLines: [dialogue("核电池？", false, "影山姬")],
  };
  assert.deepEqual((await validate(drifted)).details.errors, []);
  drifted.Content = "影山姬：\r\n核电池在哪里？\r\n";
  const driftedEdit = await validate(drifted);
  assert.equal(driftedEdit.details.errors.length, 1, output(driftedEdit));
  assert.match(output(driftedEdit), /reads "核电池在哪里？\\n", but the executed action still holds "核电池？"/);

  // CheckTextParser claims an entire line delimited by angle brackets. The
  // stored action can still contain exactly that text or independently differ.
  const checkLine = content => ({ __type: "Game.TextParser.CheckCommandLine,Assembly-CSharp", CommonContent: content });
  const rebuildRisk = /Rebuilding OptLines from this Content can change the displayed text or how the narrator advances\./;
  const colored = (role, line, stored) => ({
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: role + "：\r\n" + line,
    List: [dialogLine(role + "：", ""), checkLine(line)],
    OptLines: [stored],
  });

  await t.test("standalone color lines matching stored text warn without shifting later actions", async () => {
    for (const [role, line, stored] of [
      ["影山姬", "<color=#FF0000>核电池？</color>", dialogue("<color=#FF0000>核电池？</color>", false, "影山姬")],
      ["主人公", "<color=#CD7F32>蒂林哈斯特机器</color>", dialogue("<color=#CD7F32>蒂林哈斯特机器</color>", true)],
      ["旁白", "<color=#CD7F32>二十年后，我成为了怎样的人？</color>", narrator("<color=#CD7F32>二十年后，我成为了怎样的人？</color>")],
    ]) {
      const option = colored(role, line, stored);
      option.Content += "\r\n旁白：\r\n后文已更新。";
      option.List.push(dialogLine("旁白：", "后文已更新。"));
      option.OptLines.push(narrator("后文未更新。"));
      const result = await validate(option);
      assert.equal(result.details.errors.length, 1, output(result));
      assert.match(result.details.errors[0], /OptLines\[1\]\.Localization_Des\.InputText: Content line 3 .* reads "后文已更新。"/);
      assert.equal(result.details.warnings.length, 1, output(result));
      assert.match(result.details.warnings[0], /OptLines\[0\].*Content line 1/);
      assert.ok(result.details.warnings[0].includes(JSON.stringify(line)), output(result));
      assert.match(result.details.warnings[0], rebuildRisk);
    }
  });

  await t.test("standalone color lines cannot hide stored text or speaker differences", async () => {
    const line = "<color=#CD7F32>“二十年后，我会成为怎样的人？”</color>";
    const result = await validate(colored("旁白", line, narrator("<color=#CD7F32>二十年后，我成为了怎样的人？</color>")));
    assert.equal(result.details.errors.length, 1, output(result));
    assert.match(result.details.errors[0], /OptLines\[0\]\.Localization_Des\.InputText: Content line 1/);
    assert.deepEqual(result.details.warnings, []);

    const colorChange = await validate(colored("旁白", line, narrator(line.replace("CD7F32", "FF0000"))));
    assert.equal(colorChange.details.errors.length, 1, output(colorChange));
    assert.deepEqual(colorChange.details.warnings, []);
    const blankBeforeColor = colored("旁白", line, narrator("序言"));
    blankBeforeColor.Content = "旁白：\n序言\n\n" + line;
    blankBeforeColor.List[0] = dialogLine("旁白：", "序言\n");
    const detachedAfterBlank = await validate(blankBeforeColor);
    assert.equal(detachedAfterBlank.details.errors.length, 1, output(detachedAfterBlank));
    assert.deepEqual(detachedAfterBlank.details.warnings, []);
    const differentRole = await validate(colored("主人公", line, dialogue(line, false, "影山姬")));
    assert.equal(differentRole.details.errors.length, 1, output(differentRole));
    assert.deepEqual(differentRole.details.warnings, []);
    const ordinaryCheck = await validate(colored("旁白", "<状态检定>", narrator("<状态检定>")));
    assert.equal(ordinaryCheck.details.errors.length, 1, output(ordinaryCheck));
    assert.deepEqual(ordinaryCheck.details.warnings, []);
  });

  // A dialogue record with an empty Text serialises as one trailing empty line,
  // and the current Content compiles to the same empty dialogue, so the record is
  // current even though the source line has no trailing blank line. The workshop
  // file already holds this shape at the K0 node; the diagnostic must keep
  // reporting the stale OptLines and must not claim the record was not rebuilt.
  const emptyTextRecord = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "影山姬：",
    List: [dialogLine("影山姬：", "")], OptLines: [dialogue("核电池？", false, "影山姬")],
  };
  const emptyTextLine = await validate(emptyTextRecord);
  assert.equal(emptyTextLine.details.errors.length, 1, output(emptyTextLine));
  assert.match(output(emptyTextLine), /Content line 1 \("影山姬："\) reads "", but the executed action still holds "核电池？"/);
  assert.doesNotMatch(output(emptyTextLine), /List\[0\] still holds/);

  // The installed standard narrator panel groups one raw line per step and
  // retains earlier text when it advances.
  const narration = (content, text) => ({
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: content,
    List: [dialogLine("旁白：", text)], OptLines: [narrator(text)],
  });

  await t.test("standard narration warns when rebuilding adds a blank step at either line count", async () => {
    for (const text of ["一句话", "第一句\n第二句"]) {
      const content = "旁白：\r\n" + text.replaceAll("\n", "\r\n");
      const result = await validate(narration(content + "\r\n", text));
      assert.deepEqual(result.details.errors, [], output(result));
      assert.equal(result.details.warnings.length, 1, output(result));
      assert.match(result.details.warnings[0], rebuildRisk);
      assert.doesNotMatch(result.details.warnings[0], /pages of two|empty page/);
      assert.equal((await validate(narration(content, text))).details.ok, true);
    }
  });

  await t.test("standard narration preserves storage-only step and wording errors", async () => {
    const reversed = await validate(narration("旁白：\r\n一句话", "一句话\n"));
    assert.equal(reversed.details.errors.length, 1, output(reversed));
    assert.match(reversed.details.errors[0], /reads "一句话", but the executed action still holds "一句话\\n"/);
    assert.doesNotMatch(reversed.details.errors[0], /pages of two|empty page/);
    assert.deepEqual(reversed.details.warnings, []);
    const wording = await validate(narration("旁白：\r\n档案室权限卡\r\n", "实验室权限卡"));
    assert.equal(wording.details.errors.length, 1, output(wording));
    assert.match(wording.details.errors[0], /reads "档案室权限卡\\n", but the executed action still holds "实验室权限卡"/);
    assert.deepEqual(wording.details.warnings, []);
  });

  // --- Item grant: the source names one item, the stored action grants another.
  const grantOption = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "【主人公获得道具:核电池】",
    List: [commandLine("【主人公获得道具:核电池】")], OptLines: [grant([720001])],
  };
  const alignedGrant = await validate(grantOption);
  assert.equal(alignedGrant.details.ok, true, output(alignedGrant));
  grantOption.Content = "【主人公获得道具:高性能电池】";
  const staleGrant = await validate(grantOption);
  assert.equal(staleGrant.details.errors.length, 1, output(staleGrant));
  assert.match(output(staleGrant), /OptLines\[0\]\.Ids: the source command "【主人公获得道具:高性能电池】" \(Content line 1\) asks for item \[720002\], but the executed AddItemOption still grants \[720001\]/);
  grantOption.List = [commandLine("【主人公获得道具:高性能电池】")];
  const staleGrantAction = await validate(grantOption);
  assert.equal(staleGrantAction.details.errors.length, 1, output(staleGrantAction));
  assert.match(output(staleGrantAction), /asks for item \[720002\], but the executed AddItemOption still grants \[720001\]/);
  assert.doesNotMatch(output(staleGrantAction), /List\[0\] still holds/);
  grantOption.OptLines = [grant([720002])];
  const syncedGrant = await validate(grantOption);
  assert.equal(syncedGrant.details.ok, true, output(syncedGrant));

  // A name the editor list cannot resolve leaves Id 0; the existing item check
  // reports that field, and the same line explains why ParseScript kept it.
  const unknown = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: "【主人公获得道具:过载升级】",
    List: [commandLine("【主人公获得道具:过载升级】")], OptLines: [grant([])],
  };
  const unresolved = await validate(unknown);
  assert.equal(unresolved.details.errors.length, 1, output(unresolved));
  assert.match(output(unresolved), /OptLines\[0\]\.Id: Item ID 0 was not found/);
  assert.match(output(unresolved), /no item record in this project or the installed game has that name, so ParseScript keeps the action's default Id 0 and adds no Ids entry/);

  await t.test("world records skip player and element records but still check the stored key", async () => {
    const commands = ["【存储角色记录:打听身世】", "【存储单位记录:已交谈】", "【存储全局记录:前往工厂】"];
    const option = {
      __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: commands.join("\n"),
      List: commands.map(commandLine),
      OptLines: [
        { ...record(null), RecordType: 2, PlayerRecordKey: "打听身世" },
        { ...record(null), RecordType: 0, ElementKey: "已交谈" },
        record("前往工厂"),
      ],
    };
    const aligned = await validate(option);
    assert.deepEqual(aligned.details.errors, [], output(aligned));
    option.OptLines[2].WorldKey = "旧记录";
    for (const type of [1, undefined]) {
      option.OptLines[2].RecordType = type;
      const stale = await validate(option);
      assert.equal(stale.details.errors.length, 1, output(stale));
      assert.match(stale.details.errors[0], /OptLines\[2\]\.WorldKey: .*前往工厂.*旧记录/);
    }
  });

  // --- Dice check: swapping the two source blocks keeps the top-level count.
  const branchContent = ["骰子检定->", "感知检定-消耗幸运", "成功事件", "主人公：", "他好像在指卫生间？",
    "【存储全局记录：潘多拉之盒】", "失败事件", "旁白：", "你根本无法理解这个疯子", "骰子检定-<"];
  const branchOption = {
    __type: "GamePlayEvent.TextParserOption,Assembly-CSharp", Content: branchContent.join("\r\n"),
    List: [diceLine(branchContent.slice(1, -1))],
    OptLines: [dice([dialogue("他好像在指卫生间？", true), record("潘多拉之盒")], [narrator("你根本无法理解这个疯子")])],
  };
  const alignedBranch = await validate(branchOption);
  assert.equal(alignedBranch.details.ok, true, output(alignedBranch));
  branchOption.Content = ["骰子检定->", "感知检定-消耗幸运", "成功事件", "旁白：", "你根本无法理解这个疯子",
    "失败事件", "主人公：", "他好像在指卫生间？", "【存储全局记录：潘多拉之盒】", "骰子检定-<"].join("\r\n");
  const staleBranch = await validate(branchOption);
  assert.equal(staleBranch.details.errors.length, 2, output(staleBranch));
  assert.match(output(staleBranch), /OptLines\[0\]\.ConfigResultFuncs\.SuccessOpts: the source's 成功事件 block now holds the narration "你根本无法理解这个疯子", but the executed branch starts with the 主人公 dialogue "他好像在指卫生间？"/);
  assert.match(output(staleBranch), /OptLines\[0\]\.ConfigResultFuncs\.FailOpts: the source's 失败事件 block now holds/);
  assert.match(output(staleBranch), /the number of top-level actions in OptLines is unchanged/);
  branchOption.List = [diceLine(branchOption.Content.split("\r\n").slice(1, -1))];
  const staleBranchAction = await validate(branchOption);
  assert.equal(staleBranchAction.details.errors.length, 2, output(staleBranchAction));
  assert.match(output(staleBranchAction), /OptLines\[0\]\.ConfigResultFuncs\.SuccessOpts: the source's 成功事件 block now holds the narration "你根本无法理解这个疯子"/);
  assert.doesNotMatch(output(staleBranchAction), /List\[0\] still holds/);
  branchOption.OptLines = [dice([narrator("你根本无法理解这个疯子")], [dialogue("他好像在指卫生间？", true), record("潘多拉之盒")])];
  const syncedBranch = await validate(branchOption);
  assert.equal(syncedBranch.details.ok, true, output(syncedBranch));

  // Removing the source line that stored the record leaves the stored branch with
  // an action the current source no longer produces.
  branchOption.Content = ["骰子检定->", "感知检定-消耗幸运", "成功事件", "主人公：", "他好像在指卫生间？",
    "失败事件", "旁白：", "你根本无法理解这个疯子", "骰子检定-<"].join("\r\n");
  branchOption.List = [diceLine(branchOption.Content.split("\r\n").slice(1, -1))];
  branchOption.OptLines = [dice([dialogue("他好像在指卫生间？", true), record("潘多拉之盒")], [narrator("你根本无法理解这个疯子")])];
  const leftoverBranch = await validate(branchOption);
  assert.equal(leftoverBranch.details.errors.length, 1, output(leftoverBranch));
  assert.match(output(leftoverBranch), /ConfigResultFuncs\.SuccessOpts: the source's 成功事件 block now holds \"主人公\"'s dialogue "他好像在指卫生间？", but the executed branch still executes the record key "潘多拉之盒" that the source no longer produces/);
  branchOption.OptLines = [dice([dialogue("他好像在指卫生间？", true)], [narrator("你根本无法理解这个疯子")])];
  const trimmedBranch = await validate(branchOption);
  assert.equal(trimmedBranch.details.ok, true, output(trimmedBranch));
});

installTest("character, inventory and story actions follow their active fields and module scope", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const data = value => JSON.stringify({ Data: { value } });
  write(dirname(installRoot), "Game/Item/18.txt", data({ ItemId: 18 }));
  write(parent, join(config, "Game/Item/20.txt"), data({ ItemId: 20 }));
  const companionFile = join(config, "Game/PartnerData/4.txt");
  const partner = (endingKey) => data({ PartnerId: 4, EndingKeys: [{ ModuleKey: "BaseStory", EndingKey: endingKey }] });
  write(parent, companionFile, partner("home"));
  write(dirname(installRoot), "GameModules/BaseStory/ModuleForm.txt", JSON.stringify({
    Module: { value: { ModuleKey: "BaseStory" } }, ModuleRecord: { value: { EndingConfig: [{ Key: "home" }] } },
  }));
  write(parent, join(config, "Game/Career/5.txt"), data({ Id: 5, BaseItems: [18, 20] }));
  const doc = JSON.parse(readFileSync(join(parent, modulePath)));
  doc.ModuleRecord = { value: { TaskChainConfigs: [{ ChainKey: "errand", Nodes: [{ NodeKey: "find" }] }] } };
  write(parent, modulePath, JSON.stringify(doc));
  const task = { TaskDataType: 1, ChainKey: "errand", NodeKey: "find" };
  const mapNode = { __type: "MOD_Data_MapNode,Assembly-CSharp", NodeType: 1, EnterRoomOpt: { RoomKey: "WaitingRoom" } };
  const actions = [
    { __type: "GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp", taskList: [task] },
    { __type: "GamePlayEvent.UnlockPartnerOption,Assembly-CSharp", Ids: [4] },
    { __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp", Id: 999, Ids: [18, 20] },
    { __type: "GamePlayEvent.Drop.DeleteItemOption,Assembly-CSharp", IdList: [20] },
  ];
  const check = async () => {
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } },
      Design: { value: { name: "DesignRoot", children: [mapNode], Opts: actions } } }));
    return validateInstallation(cwd, parent);
  };
  const valid = await check();
  assert.equal(valid.details.ok, true, output(valid));
  assert.equal(valid.details.references.length, 7);
  assert.ok(valid.details.references.some(ref => ref.endingKey === "home" && basename(ref.target) === "ModuleForm.txt"));
  write(parent, companionFile, partner("unknown-ending"));
  task.NodeKey = "missing-node";
  mapNode.EnterRoomOpt.RoomKey = "missing-room";
  const bad = await check();
  assert.match(output(bad), /FAIL: .*unknown NodeKey "missing-node"/);
  assert.match(output(bad), /FAIL: .*map target room "missing-room"/);
  assert.match(output(bad),
    /FAIL: .*PartnerData\/4\.txt: Data\.value\.EndingKeys\[0\]: no ending key "unknown-ending" in ModuleRecord\.value\.EndingConfig of .*GameModules[\\/]BaseStory[\\/]ModuleForm\.txt \(module key "BaseStory"\)/);
});

installTest("task chain close and delete require ChainKey only", async t => {
  const { cwd, parent } = installFixture(t);
  const doc = JSON.parse(readFileSync(join(parent, modulePath)));
  doc.ModuleRecord = { value: { TaskChainConfigs: [{ ChainKey: "errand", Nodes: [{ NodeKey: "find" }] }] } };
  write(parent, modulePath, JSON.stringify(doc));
  const task = (TaskDataType, ChainKey, extra = {}) => ({ TaskDataType, ChainKey, NodeKey: null, SubTaskDataNodeKey: null, ...extra });
  const check = async (tasks) => {
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } },
      Design: { value: { name: "DesignRoot", Opts: [
        { __type: "GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp", taskList: tasks },
      ] } } }));
    return run("validate_mod", cwd, parent);
  };
  const accept = async (label, tasks) => {
    const result = await check(tasks);
    assert.equal(result.details.ok, true, label + ": " + output(result));
  };
  // SaveTaskChainOption.Run checks Delete and Close for ChainKey alone; the
  // editor hides NodeKey for both, and these kinds match saved records, so a
  // chain that only the save holds is not an error.
  await accept("close", [task(4, "errand")]);
  await accept("close with a whitespace key", [task(4, " ")]);
  await accept("close with a chain only the save holds", [task(4, "saved only")]);
  await accept("delete", [task(3, "errand")]);
  await accept("delete with a chain only the save holds", [task(3, "saved only")]);
  for (const kind of [3, 4]) for (const value of [null, ""]) {
    const label = (kind === 3 ? "delete" : "close") + " with " + (value === null ? "null" : "an empty") + " ChainKey";
    const result = await check([task(kind, value)]);
    assert.equal(result.details.errors.length, 1, label + ": " + output(result));
    assert.match(result.details.errors[0], new RegExp(
      "\\.taskList\\[0\\]\\.ChainKey: " + (value === null ? "null" : '""') +
      " is empty\\. SaveTaskChainOption\\.Run checks every task in the group before it runs any of them, so one Delete or Close task with an empty ChainKey ends the whole group early, and no task record in the group is changed\\."));
  }
  // Run checks the whole list before it changes any saved record, so one empty
  // key is reported once, on its own task, and the other kinds stay valid.
  const group = await check([task(0, "errand", { NodeKey: "find" }), task(1, "errand", { NodeKey: "find" }), task(4, "errand"), task(3, null)]);
  assert.equal(group.details.errors.length, 1, output(group));
  assert.match(group.details.errors[0], /Opts\[0\]\.taskList\[3\]\.ChainKey: null is empty\./);
  // The generated reader leaves an absent member at its constructor default.
  const absent = await check([{ TaskDataType: 4, NodeKey: null, SubTaskDataNodeKey: null }]);
  assert.equal(absent.details.errors.length, 1, output(absent));
  assert.match(absent.details.errors[0], /Opts\[0\]\.taskList\[0\]\.ChainKey: null is empty\./);
});

installTest("validation reads only requested module forms and stops at the last requested monster skill", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = value => JSON.stringify({ Data: { value } });
  const form = key => JSON.stringify({ Module: { value: { ModuleKey: key } },
    ModuleRecord: { value: { ModuleKey: key, EndingConfig: [{ Key: "Finish" }] } } });
  const partner = key => write(parent, join(config, "Game/PartnerData/4.txt"),
    data({ PartnerId: 4, EndingKeys: [{ ModuleKey: key, EndingKey: "Finish" }] }));
  write(assets, "GameModules/Other/ModuleForm.txt", form("Other"));
  write(assets, "GameModules/BASE/ModuleForm.txt", form("Base"));
  write(parent, join(config, "GameModules/Custom/ModuleForm.txt"), form("Custom"));
  write(parent, join(config, "Game/Charator/9001.txt"),
    data({ CharacterId: 9001, MonsterSkillList: { Type: 9, Ids: [77] } }));
  const dir = join(assets, "Game/MonsterBattleSkill");
  for (const name of ["one.txt", "two.txt"]) write(dir, name, data({ Id: 77, IsCover: false }));
  const reads = [];
  const original = fs.promises.readFile;
  const asyncRead = t.mock.method(fs.promises, "readFile", (file, ...args) => {
    if (typeof file === "string" && file.startsWith(assets + sep)) reads.push(relative(assets, file));
    return original(file, ...args);
  });
  const syncRead = t.mock.method(fs, "readFileSync");
  syncBuiltinESMExports();
  try {
    for (const key of ["Custom", "Base"]) {
      partner(key);
      reads.length = 0;
      const result = await validateInstallation(cwd, parent);
      assert.equal(result.details.ok, true, output(result));
      assert.deepEqual(reads.filter(path => basename(path) === "ModuleForm.txt"),
        key === "Custom" ? [] : [join("GameModules", "BASE", "ModuleForm.txt")]);
      assert.equal(reads.filter(path => path.includes("MonsterBattleSkill")).length, 1);
    }
    assert.ok(!syncRead.mock.calls.some(call => String(call.arguments[0]).endsWith("pinyin.csv")));
  } finally {
    asyncRead.mock.restore();
    syncRead.mock.restore();
    syncBuiltinESMExports();
  }
});

installTest("partner experiences come only from the module record GetRecordSign reads", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = value => JSON.stringify({ Data: { value } });
  const partnerFile = join(config, "Game/PartnerData/4.txt");
  const companion = refs => write(parent, partnerFile, data({ PartnerId: 4, EndingKeys: refs }));
  // ModuleRecord is what GameHelper.ESLoad reads from the ModuleRecord key. The
  // Module section is optional here: GetRecordSign never reads it.
  const moduleForm = ({ key, recordKey, endings, record = true }) => JSON.stringify({
    ...(key === undefined ? {} : { Module: { value: { ModuleKey: key } } }),
    ...(record ? { ModuleRecord: { value: {
      ...(recordKey === undefined ? {} : { ModuleKey: recordKey }), EndingConfig: endings.map(Key => ({ Key })),
    } } } : {}),
  });
  const shippedForm = (folder, contents) => write(assets, join("GameModules", folder, "ModuleForm.txt"), contents);
  const projectForm = (folder, contents) => write(parent, join(config, "GameModules", folder, "ModuleForm.txt"), contents);
  const extraConfig = join(installRoot, "3149119351", config);
  // native-project.ts builds the project form path with "/" separators.
  const projectFormPath = folder => `Assets/Resources/Config/GameModules/${folder}/ModuleForm.txt`;
  const ending = async refs => {
    companion(refs);
    const result = await validateInstallation(cwd, parent);
    return { result, refs: result.details.references.filter(ref => ref.endingKey !== undefined) };
  };

  // A readable record at the game's path answers the lookup even when the form
  // carries no Module section: GetRecordSign reads only the ModuleRecord key.
  shippedForm("BodyOnly", moduleForm({ endings: ["body"] }));
  const bodyOnly = await ending([{ ModuleKey: "BodyOnly", EndingKey: "body" }]);
  assert.equal(bodyOnly.result.details.ok, true, output(bodyOnly.result));
  assert.equal(bodyOnly.refs[0].target, join(assets, "GameModules", "BodyOnly", "ModuleForm.txt"));
  // The editor names a pinyin folder after ToPinYin(moduleKey). A shipped form
  // states that key only in its record, and the folder name is still computed.
  shippedForm("PIANYINMOKUAI", moduleForm({ recordKey: "偏音模块", endings: ["rec"] }));
  const recordKey = await ending([{ ModuleKey: "偏音模块", EndingKey: "rec" }]);
  assert.equal(recordKey.result.details.ok, true, output(recordKey.result));
  assert.equal(recordKey.refs[0].target, join(assets, "GameModules", "PIANYINMOKUAI", "ModuleForm.txt"));

  // The installed game's folder is named after the module key, so the form needs
  // no Module section for this lookup. The project form keeps its module key
  // because other checks read it.
  shippedForm("BaseStory", moduleForm({ endings: ["home"] }));
  projectForm("BaseStory", moduleForm({ key: "BaseStory", endings: ["home", "project-only"] }));
  projectForm("LocalStory", moduleForm({ key: "LocalStory", endings: ["home"] }));
  shippedForm("OtherStory", moduleForm({ key: "OtherStory", endings: ["home"] }));
  const found = await ending([
    { ModuleKey: "BaseStory", EndingKey: "home" },
    { ModuleKey: "OtherStory", EndingKey: "home" },
    { ModuleKey: "LocalStory", EndingKey: "home" },
  ]);
  assert.equal(found.result.details.ok, true, output(found.result));
  assert.deepEqual(found.refs.map(ref => ref.target), [
    join(assets, "GameModules", "BaseStory", "ModuleForm.txt"),
    join(assets, "GameModules", "OtherStory", "ModuleForm.txt"),
    projectFormPath("LocalStory"),
  ]);

  // GetRecordSign reads the installed game first. A project form with the same
  // module and ending keys cannot answer the reference or hide a missing ending.
  const shadowed = await ending([
    { ModuleKey: "BaseStory", EndingKey: "home" },
    { ModuleKey: "BaseStory", EndingKey: "project-only" },
  ]);
  assert.equal(shadowed.result.details.ok, false, output(shadowed.result));
  assert.equal(shadowed.refs[0].target, join(assets, "GameModules", "BaseStory", "ModuleForm.txt"));
  assert.equal(shadowed.refs[1].target, undefined);
  assert.match(output(shadowed.result),
    /FAIL: .*EndingKeys\[1\]: no ending key "project-only" in ModuleRecord\.value\.EndingConfig of .*GameModules[\\/]BaseStory[\\/]ModuleForm\.txt \(module key "BaseStory"\)/);

  // A bundled editor project is an install location, not a GetRecordSign source.
  write(extraConfig, join("GameModules", "ExtraOnly", "ModuleForm.txt"),
    moduleForm({ key: "ExtraOnly", endings: ["extra"] }));
  const bundled = await ending([{ ModuleKey: "ExtraOnly", EndingKey: "extra" }]);
  assert.equal(bundled.result.details.ok, false, output(bundled.result));
  assert.equal(bundled.refs[0].target, undefined);
  assert.match(output(bundled.result),
    /FAIL: .*EndingKeys\[0\]: no module record for module key "ExtraOnly" in .*GameModules[\\/]ExtraOnly[\\/]ModuleForm\.txt or Assets\/Resources\/Config\/GameModules\/ExtraOnly\/ModuleForm\.txt/);
  // The same form under the installed game's GameModules is the positive control.
  shippedForm("ExtraOnly", moduleForm({ key: "ExtraOnly", endings: ["extra"] }));
  const readable = await ending([{ ModuleKey: "ExtraOnly", EndingKey: "extra" }]);
  assert.equal(readable.result.details.ok, true, output(readable.result));
  assert.equal(readable.refs[0].target, join(assets, "GameModules", "ExtraOnly", "ModuleForm.txt"));
  rmSync(join(assets, "GameModules", "ExtraOnly", "ModuleForm.txt"), { recursive: true, force: true });

  // The same layout as the workshop project: a CJK module key in a pinyin
  // folder. GetRecordSign builds that folder with ToPinYin, so the tool computes
  // the name instead of trusting the key a form records.
  projectForm("NIZHUAISHAOHUAN", moduleForm({ key: "逆转召唤", endings: ["老人与海结局TE"] }));
  const pinyin = await ending([{ ModuleKey: "逆转召唤", EndingKey: "老人与海结局TE" }]);
  assert.equal(pinyin.result.details.ok, true, output(pinyin.result));
  assert.equal(pinyin.refs[0].target, projectFormPath("NIZHUAISHAOHUAN"));

  // Renaming the folder moves the form away from the name GetRecordSign builds,
  // so the experience is dropped even though a form still records the key.
  renameSync(join(parent, config, "GameModules", "NIZHUAISHAOHUAN"),
    join(parent, config, "GameModules", "NIZHUAISHAOHUANX"));
  const renamed = await ending([{ ModuleKey: "逆转召唤", EndingKey: "老人与海结局TE" }]);
  assert.equal(renamed.result.details.ok, false, output(renamed.result));
  assert.equal(renamed.refs[0].target, undefined);
  assert.doesNotMatch(output(renamed.result), /PARTIAL:/, output(renamed.result));
  assert.match(output(renamed.result),
    /FAIL: .*EndingKeys\[0\]: module key "逆转召唤" is recorded in .*GameModules[\\/]NIZHUAISHAOHUANX[\\/]ModuleForm\.txt, whose folder is "NIZHUAISHAOHUANX", but GetRecordSign reads ToPinYin\(moduleKey\) = "NIZHUAISHAOHUAN"/);
  assert.match(output(renamed.result),
    /FAIL: .*GameModules[\\/]NIZHUAISHAOHUANX[\\/]ModuleForm\.txt: module key "逆转召唤" does not match its directory name "NIZHUAISHAOHUANX"; ToPinYin\(moduleKey\) is "NIZHUAISHAOHUAN"/);
  renameSync(join(parent, config, "GameModules", "NIZHUAISHAOHUANX"),
    join(parent, config, "GameModules", "NIZHUAISHAOHUAN"));
  const restored = await ending([{ ModuleKey: "逆转召唤", EndingKey: "老人与海结局TE" }]);
  assert.equal(restored.result.details.ok, true, output(restored.result));
  assert.equal(restored.refs[0].target, projectFormPath("NIZHUAISHAOHUAN"));

  // The same module in a bundled editor project is still not a lookup source,
  // even under the folder name ToPinYin builds.
  write(extraConfig, join("GameModules", "NIZHUAISHAOHUAN", "ModuleForm.txt"),
    moduleForm({ key: "逆转召唤", endings: ["老人与海结局TE"] }));
  rmSync(join(parent, config, "GameModules", "NIZHUAISHAOHUAN"), { recursive: true, force: true });
  const bundledOnly = await ending([{ ModuleKey: "逆转召唤", EndingKey: "老人与海结局TE" }]);
  assert.equal(bundledOnly.result.details.ok, false, output(bundledOnly.result));
  assert.equal(bundledOnly.refs[0].target, undefined);
  assert.match(output(bundledOnly.result),
    /FAIL: .*EndingKeys\[0\]: no module record for module key "逆转召唤" in .*GameModules[\\/]NIZHUAISHAOHUAN[\\/]ModuleForm\.txt or Assets\/Resources\/Config\/GameModules\/NIZHUAISHAOHUAN\/ModuleForm\.txt/);

  // The game writes UXXXX for a missing reading.
  const fallback = await ending([{ ModuleKey: "丒故事", EndingKey: "home" }]);
  assert.match(output(fallback.result), /U4E12GUSHI/);
  assert.doesNotMatch(output(fallback.result), /PARTIAL:/);

  // A form the game would read first cannot be skipped when its text is broken.
  shippedForm("BaseStory", "{ this is not ES3");
  const unreadable = await ending([{ ModuleKey: "BaseStory", EndingKey: "home" }]);
  assert.equal(unreadable.result.details.ok, false, output(unreadable.result));
  assert.deepEqual(unreadable.result.details.errors, [], output(unreadable.result));
  assert.match(output(unreadable.result),
    /WARN: .*EndingKeys\[0\]: could not verify module and ending .*GameModules[\\/]BaseStory[\\/]ModuleForm\.txt could not be read/);

  // Without the installed game, a missing module stays unverified instead of
  // failing, because the first source is unknown.
  rmSync(join(cwd, ".gamer-agent.local.json"));
  const offline = await ending([{ ModuleKey: "NoSuchModule", EndingKey: "home" }]);
  assert.deepEqual(offline.result.details.errors, [], output(offline.result));
  assert.match(output(offline.result), /PARTIAL: Some ES3 keys could not be checked/);
  assert.match(output(offline.result), /could not verify module and ending .*installed game's GameModules could not be read/);
});

installTest("partner endings respect installed shadowing and resolve locally against the snapshot", async t => {
  const { cwd, parent, gameDir, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = value => JSON.stringify({ Data: { value } });
  const partnerFile = join(config, "Game/PartnerData/4.txt");
  const companion = refs => write(parent, partnerFile, data({ PartnerId: 4, EndingKeys: refs }));
  const record = endings => JSON.stringify({ ModuleRecord: { value: { EndingConfig: endings.map(Key => ({ Key })) } } });
  const projectForm = (folder, endings) => write(parent, join(config, "GameModules", folder, "ModuleForm.txt"),
    JSON.stringify({ Module: { value: { ModuleKey: folder } }, ModuleRecord: { value: { EndingConfig: endings.map(Key => ({ Key })) } } }));
  const shippedForm = (folder, contents) => write(assets, join("GameModules", folder, "ModuleForm.txt"), contents);
  const projectTarget = folder => `Assets/Resources/Config/GameModules/${folder}/ModuleForm.txt`;
  const ending = async refs => {
    companion(refs);
    const result = await validateInstallation(cwd, parent);
    return { result, refs: result.details.references.filter(ref => ref.endingKey !== undefined) };
  };
  const ref = { ModuleKey: "AStory", EndingKey: "home" };

  // An installation with no GameModules directory still answers every lookup:
  // ES3.FileExists is false for a path that is not there.
  projectForm("AStory", ["home"]);
  const noModules = await ending([ref]);
  assert.equal(noModules.result.details.ok, true, output(noModules.result));
  assert.equal(noModules.refs[0].target, projectTarget("AStory"));

  // An unrelated form makes the game's module folder readable; a form the game
  // has no file for is a real answer.
  shippedForm("Body", record(["home"]));
  const missing = await ending([ref]);
  assert.equal(missing.result.details.ok, true, output(missing.result));
  assert.equal(missing.refs[0].target, projectTarget("AStory"));

  // A game form without the ModuleRecord key does not answer either.
  shippedForm("AStory", JSON.stringify({ Module: { value: { ModuleKey: "AStory" } } }));
  const keyless = await ending([ref]);
  assert.equal(keyless.result.details.ok, true, output(keyless.result));
  assert.equal(keyless.refs[0].target, projectTarget("AStory"));

  // A game record that lacks the ending decides the lookup: the same-named
  // project ending cannot fill it in.
  shippedForm("AStory", record(["game-home"]));
  projectForm("AStory", ["home", "project-home"]);
  const shadowed = await ending([{ ModuleKey: "AStory", EndingKey: "project-home" }]);
  assert.equal(shadowed.result.details.ok, false, output(shadowed.result));
  assert.equal(shadowed.refs[0].target, undefined);
  assert.match(output(shadowed.result),
    /FAIL: .*EndingKeys\[0\]: no ending key "project-home" in ModuleRecord\.value\.EndingConfig of .*GameModules[\\/]AStory[\\/]ModuleForm\.txt \(module key "AStory"\)/);

  // The snapshot has no AStory module, so the local ending is usable in this mode.
  const state = join(cwd, ".gamer-agent.local.json");
  rmSync(state);
  const unread = await ending([ref]);
  assert.deepEqual(unread.result.details.errors, [], output(unread.result));
  assert.equal(unread.result.details.ok, true, output(unread.result));
  assert.equal(unread.refs[0].target, projectTarget("AStory"));
  assert.match(output(unread.result), /NOTE: Snapshot/);

  // Restoring a readable game whose form has no ModuleRecord key resolves the
  // same reference to the project file again.
  shippedForm("AStory", JSON.stringify({ Module: { value: { ModuleKey: "AStory" } } }));
  writeFileSync(state, JSON.stringify({ gameDir }));
  const restored = await ending([ref]);
  assert.equal(restored.result.details.ok, true, output(restored.result));
  assert.equal(restored.refs[0].target, projectTarget("AStory"));
});

installTest("a partner experience diagnosis keeps the EndingKeys index", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = value => JSON.stringify({ Data: { value } });
  const companion = refs => write(parent, join(config, "Game/PartnerData/4.txt"), data({ PartnerId: 4, EndingKeys: refs }));
  write(assets, join("GameModules", "BStory", "ModuleForm.txt"),
    JSON.stringify({ ModuleRecord: { value: { EndingConfig: [{ Key: "home" }] } } }));
  // PartnerLibraryData.Init reads EndingKeys[j] by position. A null entry is
  // skipped, but the next entry keeps the index it has in the file.
  companion([null, { ModuleKey: "BStory", EndingKey: "missing-ending" }]);
  const missing = await validateInstallation(cwd, parent);
  assert.equal(missing.details.ok, false, output(missing));
  const failed = missing.details.references.filter(ref => ref.endingKey !== undefined);
  assert.equal(failed.length, 1, output(missing));
  assert.equal(failed[0].target, undefined);
  assert.match(output(missing),
    /FAIL: .*PartnerData[\\/]4\.txt: Data\.value\.EndingKeys\[1\]: no ending key "missing-ending" in ModuleRecord\.value\.EndingConfig of .*GameModules[\\/]BStory[\\/]ModuleForm\.txt \(module key "BStory"\)/);

  // A readable entry after the null one resolves, and its source keeps the same
  // original index.
  companion([null, { ModuleKey: "BStory", EndingKey: "home" }]);
  const valid = await validateInstallation(cwd, parent);
  assert.equal(valid.details.ok, true, output(valid));
  const resolved = valid.details.references.find(ref => ref.endingKey === "home");
  assert.equal(resolved.target, join(assets, "GameModules", "BStory", "ModuleForm.txt"));
  assert.match(resolved.source, /Data\.value\.EndingKeys\[1\]$/, resolved.source);
});

installTest("module folders follow the pinyin the game builds, not the key a form records", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const partner = refs => write(parent, join(config, "Game/PartnerData/4.txt"),
    JSON.stringify({ Data: { value: { PartnerId: 4, EndingKeys: refs } } }));
  const partnerRefs = result => result.details.references.filter(ref => ref.endingKey !== undefined);
  partner([{ ModuleKey: "逆转召唤", EndingKey: "老人与海结局TE" }]);
  // The game reads Pinyins[0] of each character, so 转 yields ZHUAI before ZHUAN.
  const shipped = join(assets, "GameModules", "NIZHUAISHAOHUAN");
  write(assets, join("GameModules", "NIZHUAISHAOHUAN", "ModuleForm.txt"),
    JSON.stringify({ ModuleRecord: { value: { ModuleKey: "逆转召唤", EndingConfig: [{ Key: "老人与海结局TE" }] } } }));
  const found = await validateInstallation(cwd, parent);
  assert.equal(found.details.ok, true, output(found));
  assert.equal(partnerRefs(found)[0].target, join(shipped, "ModuleForm.txt"));

  // A renamed folder no longer holds the name GetRecordSign builds, even though
  // the record still names the key.
  renameSync(shipped, join(assets, "GameModules", "NIZHUAISHAOHUANX"));
  const renamed = await validateInstallation(cwd, parent);
  assert.equal(renamed.details.ok, false, output(renamed));
  assert.equal(partnerRefs(renamed)[0].target, undefined);
  assert.doesNotMatch(output(renamed), /PARTIAL:/, output(renamed));
  assert.match(output(renamed),
    /FAIL: .*EndingKeys\[0\]: module key "逆转召唤" is recorded in .*NIZHUAISHAOHUANX[\\/]ModuleForm\.txt, whose folder is "NIZHUAISHAOHUANX", but GetRecordSign reads ToPinYin\(moduleKey\) = "NIZHUAISHAOHUAN"/);

  // A folder named with the common reading of the key is wrong as well: the
  // game takes the first pinyin its library lists, not any transcription.
  renameSync(join(assets, "GameModules", "NIZHUAISHAOHUANX"), join(assets, "GameModules", "NIZHUANZHAOHUAN"));
  const transcribed = await validateInstallation(cwd, parent);
  assert.equal(transcribed.details.ok, false, output(transcribed));
  assert.equal(partnerRefs(transcribed)[0].target, undefined);
  assert.match(output(transcribed),
    /FAIL: .*whose folder is "NIZHUANZHAOHUAN", but GetRecordSign reads ToPinYin\(moduleKey\) = "NIZHUAISHAOHUAN"/);

  renameSync(join(assets, "GameModules", "NIZHUANZHAOHUAN"), shipped);
  const restored = await validateInstallation(cwd, parent);
  assert.equal(restored.details.ok, true, output(restored));
  assert.equal(partnerRefs(restored)[0].target, join(shipped, "ModuleForm.txt"));
});

installTest("Chinese module folders resolve without an installed pinyin DLL or local table", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  write(parent, join(config, "Game/PartnerData/4.txt"), JSON.stringify({ Data: { value: {
    PartnerId: 4, EndingKeys: [{ ModuleKey: "逆转召唤", EndingKey: "home" }],
  } } }));
  write(parent, join(config, "GameModules/NIZHUAISHAOHUAN/ModuleForm.txt"), JSON.stringify({
    Module: { value: { ModuleKey: "逆转召唤" } },
    ModuleRecord: { value: { EndingConfig: [{ Key: "home" }] } },
  }));
  write(assets, "GameModules/Station/ModuleForm.txt",
    JSON.stringify({ ModuleRecord: { value: { EndingConfig: [{ Key: "home" }] } } }));

  const good = await validateInstallation(cwd, parent);
  assert.equal(good.details.ok, true, output(good));

  assert.equal(
    good.details.references.filter(ref => ref.endingKey !== undefined)[0].target,
    "Assets/Resources/Config/GameModules/NIZHUAISHAOHUAN/ModuleForm.txt",
  );
});

function itemFixture(t, { shipped = true, keyed = true } = {}) {
  const { cwd, parent, installRoot } = installFixture(t);
  const data = (type, fields) => JSON.stringify({
    Data: {
      __type: "BaseSheetData,Assembly-CSharp",
      value: { __type: `MOD.${type},Assembly-CSharp`, ...fields },
    },
  });
  const career = join(config, "Game/Career/7717171.txt");
  const localItem = join(config, "Game/Item/ref-fixture-item.txt");
  const shippedItem = join(dirname(installRoot), "DLCUGCProject/MDJX", config, "Game/Item/218527.txt");
  // A complete installation has original items, so the search can finish.
  write(dirname(installRoot), "Game/Item/18.txt", data("ItemData", { ItemId: 18 }));
  if (shipped) write(dirname(shippedItem), "218527.txt", data("ItemData", { ItemId: 0, UniqueKey: "218527" }));
  if (keyed) write(parent, localItem, data("ItemData", { ItemId: 717171, UniqueKey: "ref-fixture-item" }));
  const validateItems = async ids => {
    write(parent, career, data("CareerData", { Id: 7717171, BaseItems: ids }));
    return validateInstallation(cwd, parent);
  };
  // Bundled targets are installed paths; local targets are project-relative paths.
  const relative = path => path.replaceAll("\\", "/").replace(project + "/", "");
  return { parent, data, localItem, shippedItem, validateItems, relative };
}

installTest("validate_mod resolves shipped and mod item IDs by the unique key the game uses", async t => {
  const { localItem, shippedItem, validateItems, relative } = itemFixture(t);
  const valid = await validateItems([878499737, -349518483]);
  assert.equal(valid.details.ok, true, output(valid));
  const [shipped, local] = valid.details.references;
  assert.equal(shipped?.id, 878499737);
  assert.equal(shipped?.target, shippedItem);
  assert.equal(local?.id, -349518483);
  assert.equal(local?.target, relative(localItem));
});

installTest("validate_mod rejects a stale item number after the unique key changes the effective ID", async t => {
  const { localItem, validateItems, relative } = itemFixture(t, { shipped: false });
  const stale = await validateItems([717171]);
  assert.equal(stale.details.ok, false, output(stale));
  assert.match(output(stale), /Career\/7717171\.txt: Data\.value\.BaseItems\[0\]: Item ID 717171 was not found/);
  const restored = await validateItems([-349518483]);
  assert.equal(restored.details.ok, true, output(restored));
  assert.equal(restored.details.references[0]?.target, relative(localItem));
});

installTest("validate_mod falls back to ItemId when the unique key is missing or empty", async t => {
  const { parent, data, validateItems, relative } = itemFixture(t, { shipped: false, keyed: false });
  const item = join(config, "Game/Item/717171.txt");
  for (const fields of [{ ItemId: 717171 }, { ItemId: 717171, UniqueKey: "" }]) {
    write(parent, item, data("ItemData", fields));
    const fallback = await validateItems([717171]);
    assert.equal(fallback.details.ok, true, output(fallback));
    assert.equal(fallback.details.references[0]?.id, 717171);
    assert.equal(fallback.details.references[0]?.target, relative(item));
  }
});

function readInstallRecord(parent) {
  return JSON.parse(readFileSync(join(parent, installRecord), "utf8"));
}

function treeSnapshot(parent) {
  return readdirSync(parent, { recursive: true }).sort().map((entry) => {
    const path = join(parent, entry);
    const stat = lstatSync(path);
    return stat.isDirectory() ? [entry] : [entry, readFileSync(path), stat.mtimeMs];
  });
}

// Make the second package file the installation copies into the installed mod
// folder fail, so an earlier copy of the same run has already landed.
async function failPackageCopy(t, targetDir, message, operation) {
  const originalCopy = fs.copyFileSync;
  let copies = 0;
  const copy = t.mock.method(fs, "copyFileSync", (from, to, mode) => {
    const inside = relative(targetDir, to);
    const placed =
      !inside.startsWith("..") &&
      !inside.split(sep).some((part) => part.startsWith(".pi-native-install-"));
    if (placed && ++copies === 2) throw new Error(message);
    return originalCopy(from, to, mode);
  });
  syncBuiltinESMExports();
  try {
    return await operation();
  } finally {
    copy.mock.restore();
    syncBuiltinESMExports();
  }
}

async function failRename(t, path, message, operation) {
  const originalRename = fs.renameSync;
  let pending = true;
  const rename = t.mock.method(fs, "renameSync", (from, to) => {
    if (pending && to === path) {
      pending = false;
      throw new Error(message);
    }
    return originalRename(from, to);
  });
  syncBuiltinESMExports();
  try {
    return await operation();
  } finally {
    rename.mock.restore();
    syncBuiltinESMExports();
  }
}

test("room search resolves nested sprite positions and ignores unrelated installed mods", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "room-search-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  write(cwd, ".gamer-agent.local.json", JSON.stringify({ managedDir: join(cwd, "Managed") }));
  const transform = (x, y) => ({
    __type: "Transform", localPosition: { x, y, z: 0 },
    localScale: { x: 1, y: 1, z: 1 }, localRotation: { x: 0, y: 0, z: 0, w: 1 },
  });
  const parent = transform(3, -2);
  parent.localRotation = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };
  parent.localScale.x = 2;
  const room = { Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "Office" } },
    Art: { value: { name: "ArtRoot", components: [transform(0, 0)], children: [
      { name: "Shelf", active: false, components: [parent], children: [
        { name: "Receiver", _ES3Ref: "23", components: [transform(1, 0),
          { __type: "UnityEngine.SpriteRenderer", enabled: true, sprite: { _ES3Ref: "27" } }] },
      ] },
    ] } } };
  const file = "GameModules/Station/Room/Office.txt";
  write(cwd, join("StreamingAssets", file), JSON.stringify(room));
  write(cwd, join("StreamingAssets/ExtraUGCProject/player/Project_Depersonal/Assets/Resources/Config", file), JSON.stringify(room));
  const runSearch = (...terms) => findRoomContent(join(cwd, "StreamingAssets"), terms);
  const report = await runSearch("receiver", "other");
  const [hit] = report.rows;
  assert.equal(report.matches, 1);
  assert.deepEqual(hit.path, ["Art", "ArtRoot", "Shelf", "Receiver"]);
  assert.equal(hit.objectRef, "23");
  assert.equal(hit.spriteRef, "27");
  assert.equal(hit.active, false);
  assert.deepEqual(hit.localPosition, { x: 1, y: 0, z: 0 });
  assert.ok(Math.abs(hit.positionInRoot.x - 3) < 1e-10);
  assert.ok(Math.abs(hit.positionInRoot.y) < 1e-10);
  assert.deepEqual(report.previews, []);
  assert.equal((await runSearch("office")).rows[0].kind, "room");
  assert.equal((await runSearch("absent")).matches, 0);
});

test("resource keys stay bare through registry edits and invalid keys block validation", async t => {
  const { cwd, parent } = fixture(t);
  const file = join(config, "InternalConfigure.txt");
  const input = '{"ResourceReferenceConfigure":{"value":{"ResourceMap":{"1013":[],"1020":[]},"Other":{"1009":99999999999999999}}}}';
  const doc = es3Document(input, true);
  const clean = doc.encode(doc.data);
  assert.equal(clean.replace(/\s/g, ""), input.replace('"1013"', "1013").replace('"1020"', "1020"));
  for (const bad of [input, clean.replace("1013:", "2147483648:"), clean.replace("1013:", '"oops":')]) {
    write(parent, file, bad);
    const result = await run("validate_mod", cwd, parent);
    assert.equal(result.details.ok, false);
    assert.match(result.details.errors[0], /InternalConfigure.*ResourceMap.*Int32/);
    assert.equal(readFileSync(join(parent, file), "utf8"), bad);
  }
  assert.throws(() => encodeRegistry({ResourceReferenceConfigure:{value:{ResourceMap:{bad:[]}}}}), /ASSET_REGISTRY_INVALID/);
  write(parent, file, clean);
  assert.equal((await run("validate_mod", cwd, parent)).details.ok, true);
});

test("a referenced local fuse PNG needs a type-1004 registration, even with a reference sidecar", async (t) => {
  const { cwd, parent } = fixture(t);
  const key = "icon_item_baoxiansi";
  const iconPath = "Resources/Texture/Item/" + key;
  const itemFile = join(config, "Game", "Item", "990001.txt");
  const registryFile = join(config, "InternalConfigure.txt");
  const entry = { Key: key, Path: iconPath, Ext: ".png" };
  const putItem = (key) => write(parent, itemFile, JSON.stringify({
    Data: { value: { ItemId: 990001, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  const putRegistry = (value) => write(parent, registryFile, encodeRegistry({ ResourceReferenceConfigure: { value } }));
  const validate = () => run("validate_mod", cwd, parent);
  putItem(key);
  const pngPath = join(project, "Assets", iconPath + ".png");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNISUn5DwAEiAIsq3frqAAAAABJRU5ErkJggg==", "base64");
  write(parent, pngPath, png);
  write(parent, join(project, "Assets", iconPath + ".txt"), "TextureResourceReference:\nReferenceType:1004\nKey:" + key);
  for (const registry of [undefined, { ItemIconResUnitDaras: [] }, { ExtraAndEffectDatas: [entry] },
    { ItemIconResUnitDaras: [entry], ResourceMap: { 1023: [entry] } }]) {
    if (registry) putRegistry(registry);
    const result = await validate();
    assert.equal(result.details.ok, false);
    assert.match(result.details.errors.join("\n"), /Game\/Item\/990001\.txt:.*icon_item_baoxiansi.*InternalConfigure\.txt/);
  }
  for (const registry of [{ ResourceMap: {}, ItemIconResUnitDaras: [entry] }, { ResourceMap: { 1004: [entry] } }]) {
    putRegistry(registry);
    const result = await validate();
    assert.equal(result.details.ok, true);
    assert.deepEqual(result.details.warnings, []);
  }
  rmSync(join(parent, pngPath));
  write(parent, join(project, "Assets/Resources/Texture/Item/parts", key + ".png"), png);
  putRegistry({});
  assert.equal((await validate()).details.ok, false);
  write(parent, registryFile, "opaque data");
  assert.match(output(await validate()), /PARTIAL:/);
  putRegistry({});
  putItem("icon_item_yinguan");
  assert.equal((await validate()).details.ok, true);
});

test("registered inventory icons accept external PNG dimensions and warn once for a shared unreadable header", async (t) => {
  const { cwd, parent } = fixture(t);
  const correct = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABkAAAAZCAYAAADE6YVjAAAANklEQVR4nO3QMQ0AMAzEwKb8gT2rRIXgIUvlI2DJlaTPsrsdeIwg7kLchbgLcRfiLsRdyD+7BurQA4lqUxHXAAAAAElFTkSuQmCC", "base64");
  const square32 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgAQAAAABbAUdZAAAADElEQVR4nGNgGNwAAACgAAGwBmIYAAAAAElFTkSuQmCC", "base64");
  const rectangle35x36 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACMAAAAkAQAAAAArp75MAAAADElEQVR4nGNgGJ4AAADYAAE5cD+gAAAAAElFTkSuQmCC", "base64");
  const selected = { Key: "fuse", Path: "Resources/Art/equipment", Ext: ".png" };
  const unused = { Key: "unused", Path: "Resources/Texture/Item/unused", Ext: ".png" };
  const selectedFile = join(project, "Assets", selected.Path + ".png");
  write(parent, join(project, "Assets", unused.Path + ".png"), Buffer.alloc(0));
  for (const [id, type, key] of [[1, 1004, "fuse"], [2, 1004, "fuse"], [3, 1021, "unused"], [4, 1004, "icon_item_yinguan"]]) {
    write(parent, join(config, "Game/Item", id + ".txt"), JSON.stringify({
      Data: { value: { ItemId: id, IconPathReference: { ReferenceType: type, Key: key } } },
    }));
  }
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [unused, selected] } } },
  }));
  for (const image of [correct, square32, rectangle35x36]) {
    write(parent, selectedFile, image);
    const result = await run("validate_mod", cwd, parent);
    assert.equal(result.details.ok, true);
    assert.deepEqual(result.details.warnings, []);
  }
  write(parent, selectedFile, correct.subarray(0, 16));
  assert.deepEqual((await run("validate_mod", cwd, parent)).details.warnings, [
    "Assets/Resources/Art/equipment.png: could not read the item icon's PNG dimensions.",
  ]);
});

test("a registered external item icon PNG must exist at the player's two load paths", async (t) => {
  const { cwd, parent } = fixture(t);
  const key = "t9_phone";
  const rowPath = "Resources/Texture/Item/" + key;
  const icon = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNISUn5DwAEiAIsq3frqAAAAABJRU5ErkJggg==", "base64");
  const primary = join(project, "Assets", rowPath + ".png");
  write(parent, join(config, "Game", "Item", "990101.txt"), JSON.stringify({
    Data: { value: { ItemId: 990101, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  const putRegistry = (rows) => write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: rows } } },
  }));
  const validate = () => run("validate_mod", cwd, parent);
  putRegistry([{ Key: key, Path: rowPath, Ext: ".png" }]);
  const missing = await validate();
  assert.equal(missing.details.ok, false);
  assert.deepEqual(missing.details.errors, [
    "Assets/Resources/Config/Game/Item/990101.txt: item icon \"t9_phone\" in Data.value.IconPathReference has no PNG file. " +
    "The effective registration is Assets/Resources/Config/InternalConfigure.txt ResourceMap[1004][0] " +
    "(Path \"Resources/Texture/Item/t9_phone\", Ext \".png\"). " +
    "The player's _LoadResByExtra branch tries Assets/Resources/Texture/Item/t9_phone.png in the project first and then " +
    "Resources/Texture/Item/t9_phone under the project's parent folder; neither file exists. " +
    "This only stops the sprite for this item icon from loading; it does not say the item or the mod fails to load. " +
    "Correct that registration row or add the PNG it names.",
  ]);
  // _LoadResByExtra's second player candidate is the package root plus Path,
  // with no Ext appended, so a file there answers the lookup.
  write(parent, rowPath, icon);
  const fallback = await validate();
  assert.equal(fallback.details.ok, true, output(fallback));
  assert.deepEqual(fallback.details.warnings, []);
  rmSync(join(parent, rowPath));
  assert.equal((await validate()).details.ok, false);
  // Restoring the project's PNG satisfies the first candidate.
  write(parent, primary, icon);
  const restored = await validate();
  assert.equal(restored.details.ok, true, output(restored));
  assert.deepEqual(restored.details.warnings, []);
});

test("the last type-1004 registration for an icon key decides which PNG must exist", async (t) => {
  const { cwd, parent } = fixture(t);
  const key = "t9_phone";
  const good = { Key: key, Path: "Resources/Texture/Item/t9_phone", Ext: ".png" };
  const bad = { Key: key, Path: "Resources/Texture/Item/t9_missing", Ext: ".png" };
  const icon = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNISUn5DwAEiAIsq3frqAAAAABJRU5ErkJggg==", "base64");
  write(parent, join(project, "Assets", good.Path + ".png"), icon);
  write(parent, join(config, "Game", "Item", "990102.txt"), JSON.stringify({
    Data: { value: { ItemId: 990102, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  const putMap = (rows) => write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: rows } } },
  }));
  const validate = () => run("validate_mod", cwd, parent);
  putMap([good]);
  assert.equal((await validate()).details.ok, true);
  // GetResourceData reads the list from the end, so the trailing bad row wins.
  putMap([good, bad]);
  const trailing = await validate();
  assert.equal(trailing.details.ok, false);
  assert.equal(trailing.details.errors.length, 1);
  assert.match(trailing.details.errors[0], /InternalConfigure\.txt ResourceMap\[1004\]\[1\] \(Path "Resources\/Texture\/Item\/t9_missing", Ext "\.png"\)/);
  assert.match(trailing.details.errors[0], /t9_missing under the project's parent folder/);
  putMap([bad, good]);
  assert.equal((await validate()).details.ok, true);
  // The legacy item icon list is the same source when ResourceMap is empty.
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ItemIconResUnitDaras: [bad] } },
  }));
  const legacy = await validate();
  assert.equal(legacy.details.ok, false);
  assert.match(legacy.details.errors[0], /InternalConfigure\.txt ItemIconResUnitDaras\[0\]/);
  // An empty Path names no file: the package root is a directory, so the icon
  // still has no PNG. A Path that leaves the package stays unverified instead.
  putMap([{ Key: key, Path: "", Ext: ".png" }]);
  const empty = await validate();
  assert.equal(empty.details.ok, false);
  assert.match(empty.details.errors[0], /\(Path "", Ext "\.png"\)/);
  putMap([{ Key: key, Path: "../t9_outside", Ext: ".png" }]);
  const outside = await validate();
  assert.match(output(outside), /PARTIAL:/);
  assert.deepEqual(outside.details.errors, []);
  assert.match(outside.details.warnings.join("\n"), /leaves the project/);
});

test("an internal or non-PNG icon registration is not read as a missing external PNG", async (t) => {
  const { cwd, parent } = fixture(t);
  const item = (id, key) => JSON.stringify({
    Data: { value: { ItemId: id, IconPathReference: { ReferenceType: 1004, Key: key } } },
  });
  write(parent, join(config, "Game", "Item", "990201.txt"), item(990201, "t9_internal"));
  write(parent, join(config, "Game", "Item", "990202.txt"), item(990202, "t9_other_ext"));
  write(parent, join(config, "Game", "Item", "990203.txt"), item(990203, "t9_unregistered"));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [
      { Key: "t9_internal", Path: "Resources/Texture/Item/t9_internal", Ext: "" },
      { Key: "t9_other_ext", Path: "Resources/Texture/Item/t9_other_ext", Ext: ".jpg" },
    ] } } },
  }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.deepEqual(result.details.errors, []);
});

test("a registered item icon Path follows the file system's own lookup", async (t) => {
  const { cwd, parent } = fixture(t);
  const key = "t9_case_icon";
  const rowPath = "Resources/Texture/Item/t9_case_icon";
  const icon = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABkAAAAZCAYAAADE6YVjAAAANklEQVR4nO3QMQ0AMAzEwKb8gT2rRIXgIUvlI2DJlaTPsrsdeIwg7kLchbgLcRfiLsRdyD+7BurQA4lqUxHXAAAAAElFTkSuQmCC", "base64");
  write(parent, join(project, "Assets", rowPath + ".png"), icon);
  write(parent, join(config, "Game", "Item", "990302.txt"), JSON.stringify({
    Data: { value: { ItemId: 990302, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  const putRegistry = (path) => write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [{ Key: key, Path: path, Ext: ".png" }] } } },
  }));
  const validate = () => run("validate_mod", cwd, parent);
  // The registration only differs from the file name in case. Open the file by
  // that spelling first: the check must agree with what this volume can load.
  const spelled = "Resources/Texture/Item/T9_CASE_ICON";
  putRegistry(spelled);
  let openable = true;
  try {
    readFileSync(join(parent, project, "Assets", spelled + ".png"));
  } catch {
    openable = false;
  }
  const result = await validate();
  assert.equal(result.details.ok, openable, output(result));
  assert.equal(result.details.errors.length, openable ? 0 : 1);
  // With the project's PNG gone, neither of the player's two candidates exists.
  rmSync(join(parent, project, "Assets", rowPath + ".png"));
  const missing = await validate();
  assert.equal(missing.details.ok, false);
  assert.match(missing.details.errors[0], /\(Path "Resources\/Texture\/Item\/T9_CASE_ICON", Ext "\.png"\)/);
  // A name that exists under no spelling is still reported as missing.
  write(parent, join(project, "Assets", rowPath + ".png"), icon);
  putRegistry("Resources/Texture/Item/t9_case_absent");
  const absent = await validate();
  assert.equal(absent.details.ok, false);
  assert.match(absent.details.errors[0], /t9_case_absent/);
  // The exact spelling passes without a reminder.
  putRegistry(rowPath);
  const restored = await validate();
  assert.equal(restored.details.ok, true, output(restored));
  assert.deepEqual(restored.details.warnings, []);
});

test("ES3 writer and reader preserve the game's escape rules for keys, values and arrays", () => {
  const plain = '"“”/\\\b\f\n\r\t「啪」\0😀';
  const encoded = String.raw`"\"\“\”\/\\\b\f\n\r\t「啪」` + '\0😀"';
  assert.equal(quoteEs3String(plain), encoded);
  const cli = spawnSync(process.execPath, [fileURLToPath(new URL("../tools/quote-es3-string.mjs", import.meta.url))],
    { input: plain, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(cli.stdout, encoded);
  assert.deepEqual(parseEs3("{" + encoded + ":[" + encoded + ',""]}'), { [plain]: [plain, ""] });
  assert.deepEqual(parseEs3(String.raw`{“key”:"\u201c\x41\0\q", "backslash":"\\n", "literal":"「」"}`),
    { key: "u201cx410q", backslash: "\\n", literal: "「」" });
  for (const open of ['"', "“", "”"]) for (const close of ['"', "“", "”"]) {
    assert.deepEqual(parseEs3('{"x":' + open + "line\nbreak" + close + "}"), { x: "line\nbreak" });
  }
});

installTest("invalid ES3 dialogue fails Mono validation and reinstall with a source location", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const dialogue = "你捏着保险丝，对准卡座按下去。机箱里“啪”地轻响一声，指示灯亮起一点橙红。";
  const field = (text) => '{\n"Room":{"value":{"RoomKey":"WaitingRoom","InputText":' + text +
    '}},\n"Design":{"value":{"name":"Root"}}}';
  const validRoom = field(quoteEs3String(dialogue));
  write(parent, room, validRoom);
  assert.equal((await run("install_mod", cwd, parent, parent)).details.ok, true);
  for (const bad of [field(JSON.stringify(dialogue)), '{\n"text":"unfinished', '{\n"text":"escape at end\\']) {
    write(parent, room, bad);
    const result = await validateInstallation(cwd, parent);
    assert.match(output(result), /FAIL: .*WaitingRoom\.txt: ES3 string at line 2, column \d+/);
    const failed = await run("install_mod", cwd, parent, parent);
    assert.equal(failed.details.reason, "INVALID_PROJECT");
    assert.equal(readFileSync(join(targetDir, room), "utf8"), validRoom);
  }
  write(parent, room, validRoom);
  const table = join(config, "Game", "Item", "910001.txt");
  write(parent, table, '{"Data":{"value":{"InputText":' + JSON.stringify(dialogue) + '}}}');
  assert.match(output(await validateInstallation(cwd, parent)), /FAIL: .*910001\.txt: ES3 string at line 1/);
  write(parent, table, '{"Data":{"value":{"InputText":' + quoteEs3String(dialogue) + '}}}');
  assert.equal((await validateInstallation(cwd, parent)).details.ok, true);
});

test("validate_mod checks an existing project without rewriting ES3 or requiring an uploader", async (t) => {
  const { cwd, parent } = fixture(t);
  const bytes = readFileSync(join(parent, room));
  assert.throws(() => JSON.parse(bytes.toString()), SyntaxError);
  const result = await run("validate_mod", cwd, "your_mods/night_train");
  assert.equal(result.details.ok, true, output(result));
  assert.match(output(result), /^PASS:/m);
  assert.doesNotMatch(output(result), /^NEXT:/m);
  assert.deepEqual(readFileSync(join(parent, room)), bytes);
});

test("validate_mod distinguishes an invalid path and a directory missing Project_Depersonal", async (t) => {
  const { cwd, parent } = fixture(t, { populate: false });
  await assert.rejects(() => run("validate_mod", cwd, ""), /INVALID_MOD_DIR:/);
  await assert.rejects(() => run("validate_mod", cwd, "missing"), /INVALID_MOD_DIR:/);
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false);
  assert.match(output(result), /^FAIL:.*Project_Depersonal/m);
  assert.match(output(result), /^NEXT:.*modDir contains Project_Depersonal/m);
  assert.deepEqual(readdirSync(parent), []);
});

installTest("room definition and ownership conflicts block installation until repaired", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const roomSource = (broken) => JSON.stringify({
    Room: { value: { RoomKey: "WaitingRoom" } },
    Design: { value: {
      name: "Root", _ES3Ref: "10", transformID: "20",
      components: [{ __type: "Transform", _ES3Ref: "20", goID: "10", parent: { _ES3Ref: "888" } }],
      children: ["Toolbox", "Radio"].map((name, i) => {
        const key = String(9007199254740992n + BigInt(i));
        const transform = String(30 + i);
        return {
          name, _ES3Ref: broken ? "9007199254740992" : key, transformID: transform,
          components: [
            { __type: "Transform", _ES3Ref: broken && i ? "39" : transform,
              goID: broken && i ? "99" : key, parent: { _ES3Ref: broken && i ? "98" : "20" } },
            { _ES3Ref: "12345" },
          ],
        };
      }),
    } },
  }).replaceAll(/"_ES3Ref":"(9\d+)"/g, '"_ES3Ref":$1')
    .replace('"name":"Root"', '"position":{"z":NaN},"ResultFuncs":{2:[]},"name":"Root"');
  write(parent, room, roomSource(false));
  // Definitions are local to one Design. Reference-only components, an external
  // root parent and adjacent Int64 identifiers must all survive validation.
  write(parent, join(dirname(room), "OtherRoom.txt"), roomSource(false));
  let result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, true, output(result));
  write(parent, room, roomSource(true));
  result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false);
  assert.match(output(result), /WaitingRoom\.txt: .*Radio.*duplicate _ES3Ref 9007199254740992.*Toolbox/);
  assert.match(output(result), /Radio.*goID = 99/);
  assert.match(output(result), /Radio.*transformID = 31, expected 39/);
  assert.match(output(result), /Radio.*parent\._ES3Ref = 98, expected 20/);
  assert.equal((await run("install_mod", cwd, parent, parent)).details.reason, "INVALID_PROJECT");
  assert.equal(existsSync(targetDir), false);
  write(parent, room, roomSource(false));
  assert.equal((await run("validate_mod", cwd, parent)).details.ok, true);
  assert.equal((await run("install_mod", cwd, parent, parent)).details.ok, true);
});

test("validate_mod checks signed Int64 limits on quoted and bare IDs throughout Design", async (t) => {
  const { cwd, parent } = fixture(t);
  // Keep raw numeric tokens intact. JSON.stringify on a Number would round the limits.
  const source = (ref, owner, transform) => `{
    "Room":{"value":{"RoomKey":"WaitingRoom"}},
    "Design":{"value":{"name":"Root","children":[{"name":"Counter","transformID":${transform},
      "components":[{"bindings":[{"_ES3Ref":${ref}}],"goID":${owner}}]}],
      "Dialogue":"The old ID was 9500000000000000001.","other":9500000000000000001}}
  }`;
  for (const [ref, owner, transform] of [
    ['"9223372036854775807"', "-9223372036854775808", "9007199254740993"],
    ["-9223372036854775808", '"9223372036854775807"', "0"],
  ]) {
    write(parent, room, source(ref, owner, transform));
    const valid = await run("validate_mod", cwd, parent);
    assert.equal(valid.details.ok, true, output(valid));
  }

  write(parent, room, source('"9500000000000000001"', "-9223372036854775809", "9223372036854775808"));
  const invalid = await run("validate_mod", cwd, parent);
  assert.equal(invalid.details.ok, false, output(invalid));
  assert.equal(invalid.details.errors.length, 3);
  for (const [field, value] of [
    ["components[0].bindings[0]._ES3Ref", "9500000000000000001"],
    ["components[0].goID", "-9223372036854775809"],
    ["transformID", "9223372036854775808"],
  ]) {
    assert.ok(invalid.details.errors.some(error => error.includes("WaitingRoom.txt:") &&
      error.includes("Design.value.children[0]." + field) && error.includes(value) && error.includes("Int64")));
  }
});

test("single-file and project validation locate a room parent's invalid decimal ID", async (t) => {
  const { cwd, parent } = fixture(t);
  const candidate = join(cwd, "candidate.txt");
  const roomPath = "GameModules/Station/Room/WaitingRoom.txt";
  const source = ref => JSON.stringify({
    Room: { value: { RoomKey: "WaitingRoom" } },
    Design: { value: {
      _ES3Ref: "10", transformID: "20",
      components: [{ __type: "Transform", _ES3Ref: "20", goID: "10" }],
      children: [{
        _ES3Ref: "30", transformID: "40",
        components: [{ __type: "Transform", _ES3Ref: "40", goID: "30", parent: { _ES3Ref: ref } }],
      }],
    } },
  });
  const cli = fileURLToPath(new URL("../tools/check-es3-file.mjs", import.meta.url));
  const check = (file, ...args) => spawnSync(process.execPath, [cli, file, ...args], { encoding: "utf8" });
  const original = readFileSync(join(parent, room), "utf8");
  const bad = source("PA_PARENT");
  writeFileSync(candidate, bad);
  const single = check(candidate, "--as", roomPath);
  write(parent, room, bad);
  const entire = await run("validate_mod", cwd, parent);
  const diagnostic = /Design\.value\.children\[0\]\.components\[0\]\.parent\._ES3Ref = "PA_PARENT" is not a signed Int64 decimal reference/;
  assert.match(output(entire), diagnostic);
  assert.equal(single.status, 1);
  assert.match(single.stdout, diagnostic);
  assert.equal(readFileSync(candidate, "utf8"), bad);

  write(parent, room, source("20"));
  const existing = check(join(parent, room));
  assert.equal(existing.status, 0, existing.stdout + existing.stderr);
  assert.match(existing.stdout, /PASS: Single-file ES3 checks passed/);
  write(parent, room, original);
  assert.equal((await run("validate_mod", cwd, parent)).details.ok, true);

  writeFileSync(candidate, '{"Design":{"value":');
  const opaque = check(candidate, "--as", roomPath);
  assert.equal(opaque.status, 2);
  assert.match(opaque.stdout, /PARTIAL: Some single-file ES3 checks could not run/);

  writeFileSync(candidate, '{"Magic":{"value":{"Id":100}}}');
  const magic = check(candidate, "--as", "Game/Magic/100.txt");
  assert.equal(magic.status, 1);
  assert.match(magic.stdout, /Game\/Magic\/100\.txt: missing required ES3 load key Data/);
});

installTest("reinstall preserves the installed room when its replacement contains an overflowing ID", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  const before = treeSnapshot(targetDir);
  write(parent, room, roomText.replace('"name": "DesignRoot"', '"name": "DesignRoot", "_ES3Ref": "9500000000000000001"'));
  const rejected = await run("install_mod", cwd, parent, parent);
  assert.equal(rejected.details.reason, "INVALID_PROJECT");
  assert.deepEqual(treeSnapshot(targetDir), before);
});

test("validate_mod checks room layers, maps, scene templates and role model references", async (t) => {
  const { cwd, parent } = fixture(t);
  const map = join(config, "GameModules", "Station", "BigMap", "Town.txt");
  const scene = join(config, "Game", "SceneTemplate", "Shop_txt");
  const model = join(config, "Game", "RoleModel", "Tailor.txt");
  const layers = ["Art", "BattleRoot", "Light", "PathFind", "BattleLight"];
  const block = (key, id) => `"${key}":{"value":{"children":[{"Sprite":{"_ES3Ref":${id}}}]}}`;
  const writeFiles = (id) => {
    write(parent, room, `{"Room":{"value":{"RoomKey":"WaitingRoom"}},"Design":{"value":{"name":"Root"}},
      ${layers.map(layer => block(layer, id)).join(",")}}`);
    write(parent, map, `{${block("BigMap", id)}}`);
    // SHIPMAP.txt contains inline ES3 enum values in its SceneTemplate block.
    write(parent, scene, `{"SceneTemplate":{"value":{"RenderDrawMode":{"__type":"UnityEngine.SpriteDrawMode,UnityEngine.CoreModule"0},"goID":${id}}}}`);
    write(parent, model, `{${block("Data", id)},${block("RoleModel", id)}}`);
  };
  writeFiles("9223372036854775808");
  const invalid = await run("validate_mod", cwd, parent);
  const failures = invalid.details.errors;
  assert.equal(failures.length, layers.length + 4, output(invalid));
  for (const layer of layers) assert.ok(failures.some(e => e.includes("WaitingRoom.txt: " + layer + ".value.children[0].Sprite._ES3Ref")));
  for (const location of ["Town.txt: BigMap.value", "Shop_txt: SceneTemplate.value.goID", "Tailor.txt: Data.value", "Tailor.txt: RoleModel.value"]) {
    assert.ok(failures.some(e => e.includes(location) && e.includes("9223372036854775808")), location);
  }
  writeFiles('"-9223372036854775808"');
  write(parent, model + ".rtmeta", "binary metadata");
  const valid = await run("validate_mod", cwd, parent);
  assert.equal(valid.details.ok, true, output(valid));
  write(parent, scene, "{");
  const partial = await run("validate_mod", cwd, parent);
  assert.match(output(partial), /^PARTIAL:/m);
  assert.ok(partial.details.warnings.some(w => w.includes("Shop_txt")));
});

test("stage and transfer-map references must resolve to rooms in the project", async (t) => {
  const { cwd, parent } = fixture(t);
  form(parent, "MissingRoom");
  let result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^FAIL:.*MissingRoom/m);
  form(parent, "../WaitingRoom");
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*\.\.\/WaitingRoom/m);

  form(parent);
  const formData = JSON.parse(readFileSync(join(parent, modulePath), "utf8"));
  formData.Module.value.TransferMap = { List: [{ MapDataKey: "MissingMap" }] };
  write(parent, modulePath, JSON.stringify(formData));
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*MissingMap/m);

  form(parent);
  renameSync(join(parent, room), join(parent, dirname(room), "Renamed.txt"));
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*WaitingRoom/m);
});

test("a map target needs a module registration, not just a room file", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  const gate = join(station, "Gate.txt");
  const second = join(station, "Second.txt");
  const register = (...keys) => write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: keys.map(DataKey => ({
        __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey,
      })) }],
    } },
  }));
  const validate = () => run("validate_mod", cwd, parent);

  // Second.txt keeps its own Room.value.RoomKey "Second" but the module form no
  // longer indexes it. The game builds its room list from the form, so this map
  // point loads no room even though the file exists.
  register("Gate");
  write(parent, second, mapRoomText("Second", []));
  write(parent, gate, mapRoomText("Gate", ["Second"]));
  const unregistered = await validate();
  assert.equal(unregistered.details.ok, false, output(unregistered));
  assert.equal(unregistered.details.errors.length, 1, output(unregistered));
  assert.match(unregistered.details.errors[0],
    /Gate\.txt: Design\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EnterRoomOpt\.RoomKey: map target room "Second" is not registered in .*ModuleForm\.txt \(Stages\[\]\.Rooms\[\]\.DataKey or TransferMap\.List\[\]\.MapDataKey\)/);

  // Two map points on the same room report both locations.
  write(parent, gate, mapRoomText("Gate", ["Second", "Second"]));
  const both = await validate();
  assert.equal(both.details.errors.length, 2, output(both));
  for (const index of [0, 1]) {
    assert.ok(both.details.errors.some(error => error.includes(`children[${index}].components[1].EnterRoomOpt.RoomKey:`)), output(both));
  }

  // Registration restored: the reference resolves again.
  register("Gate", "Second");
  const registered = await validate();
  assert.equal(registered.details.ok, true, output(registered));
  assert.deepEqual(registered.details.warnings, [], output(registered));

  // Registered, but the file name GetRoomSavePath builds is missing.
  rmSync(join(parent, second));
  const missingFile = await validate();
  assert.match(output(missingFile),
    /EnterRoomOpt\.RoomKey: map target room "Second" is registered, but .*\/Room\/Second\.txt does not exist/);

  // A stage entry can name another module. The room file lives in that module's
  // folder. This check does not read other module folders, so both the map
  // target and the room reference stay unverified instead of failing.
  write(parent, join(config, "GameModules", "Original", "Room", "Second.txt"), mapRoomText("Second", []));
  write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: [
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey: "Gate" },
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Original", DataKey: "Second" },
      ] }],
    } },
  }));
  const foreignRoom = await validate();
  assert.deepEqual(foreignRoom.details.errors, [], output(foreignRoom));
  assert.equal(foreignRoom.details.ok, false, output(foreignRoom));
  assert.match(output(foreignRoom), /PARTIAL:/);
  assert.ok(foreignRoom.details.warnings.some(warning =>
    warning.includes("map target room \"Second\" has a room file, because its registration names module \"Original\"")), output(foreignRoom));
  assert.ok(foreignRoom.details.warnings.some(warning =>
    warning.includes("could not verify room reference \"Second\" because its registration names module \"Original\"")), output(foreignRoom));

  // A local copy does not change the verdict: the registration still names
  // another module, so the reference stays unverified.
  write(parent, second, mapRoomText("Second", []));
  const foreignDuplicate = await validate();
  assert.deepEqual(foreignDuplicate.details.errors, [], output(foreignDuplicate));
  assert.equal(foreignDuplicate.details.ok, false, output(foreignDuplicate));
  assert.match(output(foreignDuplicate), /PARTIAL:/);
});

test("a map target resolves a registered room whose file keeps another RoomKey", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: [
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey: "Gate" },
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey: "Second" },
      ] }],
    } },
  }));
  // GetRoomSavePath opens Second.txt from the registered key; the file's own
  // Room.value.RoomKey appears nowhere on the map-target path.
  write(parent, join(station, "Second.txt"), mapRoomText("Admin", []));
  write(parent, join(station, "Gate.txt"), mapRoomText("Gate", ["Second"]));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.deepEqual(result.details.errors, [], output(result));
  assert.deepEqual(result.details.warnings, [], output(result));
});

installTest("a CJK map target resolves to the pinyin room file the game loads", async (t) => {
  const { cwd, parent } = installFixture(t, { populate: false });
  const station = join(config, "GameModules", "Station", "Room");
  write(parent, join(project, "Project.rtmeta"), "{}");
  write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: [
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey: "偏音" },
        { __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey: "Gate" },
      ] }],
    } },
  }));
  // ToPinYin turns the registered key into the room file name the game opens.
  write(parent, join(station, "PIANYIN.txt"), mapRoomText("偏音", []));
  write(parent, join(station, "Gate.txt"), mapRoomText("Gate", ["偏音"]));
  const result = await validateInstallation(cwd, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.deepEqual(result.details.warnings, [], output(result));
});

test("a map target is checked on shop and move nodes, which run the same room entry", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  const register = (...keys) => write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: keys.map(DataKey => ({
        __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey,
      })) }],
    } },
  }));
  const validate = () => run("validate_mod", cwd, parent);

  // EnterClick runs EnterRoomOpt whenever RoomKey is set and Run then takes the
  // direct room branch; NodeType is read only for the map caption. A ShopNode
  // (2) and a MoveNode (3) can therefore carry the same direct room target.
  write(parent, join(station, "Shop.txt"), mapRoomText("Shop", []));
  write(parent, join(station, "Move.txt"), mapRoomText("Move", []));
  write(parent, join(station, "Gate.txt"), mapRoomText("Gate", ["Shop", "Move"], [2, 3]));
  register("Gate", "Shop", "Move");
  const registered = await validate();
  assert.equal(registered.details.ok, true, output(registered));
  assert.deepEqual(registered.details.warnings, [], output(registered));

  // The room files stay in place, so only the registration can explain this.
  register("Gate");
  const unregistered = await validate();
  assert.equal(unregistered.details.ok, false, output(unregistered));
  assert.equal(unregistered.details.errors.length, 2, output(unregistered));
  assert.ok(unregistered.details.errors.every(error => !error.includes("does not exist")), output(unregistered));
  assert.match(unregistered.details.errors[0],
    /Gate\.txt: Design\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EnterRoomOpt\.RoomKey: map target room "Shop" is not registered in .*ModuleForm\.txt/);
  assert.match(unregistered.details.errors[1],
    /Gate\.txt: Design\.value\.children\[0\]\.children\[1\]\.components\[1\]\.EnterRoomOpt\.RoomKey: map target room "Move" is not registered in .*ModuleForm\.txt/);

  register("Gate", "Shop", "Move");
  const restored = await validate();
  assert.equal(restored.details.ok, true, output(restored));
  assert.deepEqual(restored.details.warnings, [], output(restored));
});

test("a room event action's direct room target follows registration and room files", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  const register = (...entries) => write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: entries.map(([DataKey, ModuleKey = "Station"]) => ({
        __type: "LevelRoomData,Assembly-CSharp", ModuleKey, DataKey,
      })) }],
    } },
  }));
  const selection = (over = {}) => ({
    IsHero: false, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 1, ...over,
  });
  // Run enters Target_Node's room first; the first key decides the reader.
  const enterRoom = (RoomKey, over = {}) => ({
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    Target_Role: { IsHero: true, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 2 },
    RoomKey,
    Target_Node: selection(),
    ...over,
  });
  const tag = (...Opts) => ({
    TipTitle: "Door", Tag: 14,
    Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts },
  });
  const validate = (tags, doors = []) => {
    write(parent, join(station, "Gate.txt"), eventRoomText("Gate", tags, doors));
    write(parent, join(station, "Office.txt"), eventRoomText("Office", []));
    return run("validate_mod", cwd, parent);
  };
  const prefix = "Gate.txt: Design.value.children[0].children[0].components[1].EventData.Tags.Tags[0].Config.Opts";

  // Reader-read fields only: the skipped fields, a nested object that decides the
  // destination and an object whose __type is not the first property are not
  // direct room targets.
  register(["Gate"], ["Office"]);
  const touch = tag(
    enterRoom("Office"),
    enterRoom("NotARoom", { Target_Node: selection({ TargetNodeKey: "SomeNode" }) }),
    { RoomKey: "Ghost", Target_Node: selection(), __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp" },
  );
  touch.Config.UnknownFutureField = [enterRoom("Ghost")];
  touch.Config.NeedItems = { Type: 7, Ids: [], Extra: enterRoom("Ghost") };
  touch.Config.Opts.push({ __type: "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp", ConfigSuc_Opt: [], UnknownFutureField: [enterRoom("Ghost")] });
  const bounded = await validate([touch]);
  assert.equal(bounded.details.ok, true, output(bounded));
  assert.deepEqual(bounded.details.errors, [], output(bounded));
  assert.deepEqual(bounded.details.warnings, [], output(bounded));

  // A direct target that is not a registered room. MapContent.GetDoor(current,
  // target) looks the target room up before it searches doors, so a door's own
  // key is not a room target on this path.
  const missing = await validate([tag(enterRoom("Missing"))]);
  assert.equal(missing.details.errors.length, 1, output(missing));
  assert.ok(missing.details.errors[0].includes(
    prefix + "[0].RoomKey: event target room \"Missing\" is not registered in "), output(missing));
  const doorKey = await validate([tag(enterRoom("SideDoor"))], ["SideDoor"]);
  assert.equal(doorKey.details.errors.length, 1, output(doorKey));
  assert.ok(doorKey.details.errors[0].includes(
    "event target room \"SideDoor\" is not registered in "), output(doorKey));
  const restored = await validate([tag(enterRoom("Office"))]);
  assert.equal(restored.details.ok, true, output(restored));

  // A nested action slot is still a room event action (the EnterFightOption
  // success callback the game runs after the fight).
  const nested = await validate([tag({ __type: "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp",
    ConfigSuc_Opt: [enterRoom("Missing2")] })]);
  assert.equal(nested.details.errors.length, 1, output(nested));
  assert.match(nested.details.errors[0], /Config\.Opts\[0\]\.ConfigSuc_Opt\[0\]\.RoomKey: event target room "Missing2"/);

  // The registered key decides the file GetRoomSavePath opens.
  register(["Gate"], ["Gone"]);
  const gone = await validate([tag(enterRoom("Gone"))]);
  assert.ok(gone.details.errors.some(error =>
    error.includes("event target room \"Gone\" is registered, but ") && error.includes("/Room/Gone.txt does not exist.")),
    output(gone));

  // A registration that names another module keeps the target unverified.
  register(["Gate"], ["Second", "Original"]);
  const foreign = await validate([tag(enterRoom("Second"))]);
  assert.deepEqual(foreign.details.errors, [], output(foreign));
  assert.equal(foreign.details.ok, false, output(foreign));
  assert.equal(foreign.details.warnings.filter(warning => warning.includes("event target room")).length, 1, output(foreign));
  assert.match(output(foreign),
    /event target room "Second" has a room file, because its registration names module "Original"; this check did not read that module's room files/);
});

test("single-use travel warns only when a stage has a route back and never blocks installation", async (t) => {
  const { cwd, parent } = installFixture(t);
  const file = key => join(dirname(room), key + ".txt");
  const register = (...stages) => write(parent, modulePath, JSON.stringify({
    Module: { value: { ModuleKey: "Station", Stages: stages.map(keys => ({
      Rooms: keys.map(DataKey => ({ DataKey, ModuleKey: "Station" })),
    })) } },
  }));
  const map = (...keys) => write(parent, file("Chart"), mapRoomText("Chart", keys).replace("TextRoomConfig", "MapRoomConfig"));
  const button = (RoomKey, extra = {}) => ({
    TipTitle: "Open chart",
    Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
      Opts: [{ __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp", RoomKey }], ...extra },
  });
  const check = async (...tags) => {
    write(parent, room, eventRoomText("WaitingRoom", tags));
    const result = await run("validate_mod", cwd, parent);
    assert.equal(result.details.ok, true, output(result));
    return result.details.warnings.filter(w => w.includes("single-use interaction"));
  };
  const stage = ["WaitingRoom", "Chart", "Pier"];
  register(stage, stage);
  map("WaitingRoom");
  write(parent, file("Pier"), eventRoomText("Pier", []));
  const once = button("Chart");
  const warnings = await check(once);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /WaitingRoom \/ EventNode \/ Open chart\nThe only detected exit.*\nPlayers can return from Chart.*\nNEXT:/);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.match(output(installed), /WARN: WaitingRoom .*Open chart/);
  assert.match((await check(once, button("Pier", { IsDouble: true })))[0], /This exit is a single-use/);
  for (const flag of ["IsDouble", "IsStageRest", "IsRoleRest", "IsCloseEnter"]) {
    assert.deepEqual(await check(button("Chart", { [flag]: true })), []);
  }
  map("Pier");
  assert.deepEqual(await check(once), []);
  write(parent, file("Pier"), eventRoomText("Pier", [button("WaitingRoom", { IsDouble: true })]));
  assert.equal((await check(button("Chart", { IsDouble: false }))).length, 1);
  register(["WaitingRoom", "Chart"], ["Chart", "Pier"]);
  assert.deepEqual(await check(once), []);
});

test("event room jumps reject a shared common node key in rooms loaded in the same stage", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  const staged = (...rooms) => rooms.map(DataKey => ({ DataKey, ModuleKey: "Station" }));
  const register = stages => write(parent, modulePath, JSON.stringify({
    Module: { value: { ModuleKey: "Station", Stages: stages.map(Rooms => ({ Rooms })) } },
  }));
  const putRoom = (key, spawn, target, { isHero = false, common = true } = {}) => {
    const tags = target ? [{
      __type: "GamePlayTag.GameTag,Assembly-CSharp",
      Config: { __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [{
        __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
        RoomKey: key === "Gate" ? "Office" : "Gate",
        Target_Node: { TargetNodeKey: target, IsHero: isHero },
        Target_Role: { IsHero: true },
      }] },
    }] : [];
    const room = JSON.parse(eventRoomText(key, tags));
    const design = room.Design.value;
    design.children[0].transformID = "10";
    design.components = [{ __type: "MapRoomDesignRoot,Assembly-CSharp", Common: { _ES3Ref: "10" } }];
    const node = {
      name: "Spawn",
      components: [{ __type: "MOD_Data_Node,Assembly-CSharp", Key: spawn, IsBornNode: true }],
    };
    if (common) design.children[0].children.push(node);
    else design.children.push(node);
    write(parent, join(station, key + ".txt"), JSON.stringify(room));
  };
  const validate = () => run("validate_mod", cwd, parent);
  register([staged("Gate", "Office"), staged("Workshop")]);
  putRoom("Gate", "GateSpawn", "OfficeSpawn");
  putRoom("Office", "OfficeSpawn", "GateSpawn");
  putRoom("Workshop", "OfficeSpawn");
  const baseline = await validate();
  assert.equal(baseline.details.ok, true, output(baseline));

  putRoom("Gate", "OfficeSpawn", "OfficeSpawn");
  const ambiguous = await validate();
  assert.equal(ambiguous.details.errors.length, 1, output(ambiguous));
  assert.match(ambiguous.details.errors[0], /Gate\.txt: .*Opts\[0\]\.Target_Node\.TargetNodeKey: event target node "OfficeSpawn"/);
  assert.match(ambiguous.details.errors[0], /Gate\.txt: .*\.Key, .*Office\.txt: .*\.Key\./);
  assert.doesNotMatch(ambiguous.details.errors[0], /Workshop\.txt/);

  putRoom("Gate", "OfficeSpawn", "OfficeSpawn", { isHero: true });
  assert.equal((await validate()).details.ok, true);
  putRoom("Gate", "OfficeSpawn", "OfficeSpawn", { common: false });
  assert.equal((await validate()).details.ok, true);
  putRoom("Gate", "GateSpawn", "OfficeSpawn");
  assert.deepEqual((await validate()).details, baseline.details);
});

test("an event tag action in a loaded scene is checked", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: ["Gate", "Office"].map(DataKey => ({
        __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey,
      })) }],
    } },
  }));
  const enterRoom = (RoomKey) => ({
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    Target_Role: { IsHero: true, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 2 },
    RoomKey,
    Target_Node: { IsHero: false, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 1 },
  });
  const tagComponent = (Key, RoomKey) => ({
    __type: "MOD_Data_Node,Assembly-CSharp", Key,
    EventData: { Tags: { Tags: [{ TipTitle: "Door", Tag: 14, Config: {
      __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [enterRoom(RoomKey)],
    } }] } },
  });
  const scene = (...components) => ({ name: "Root", children: [{
    name: "Nodes", children: [{ name: "EventNode", children: [], components }],
  }] });
  const room = (RoomKey, valueType, parts) => JSON.stringify({
    Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
      __type: valueType + ",Assembly-CSharp", ModuleKey: "Station", RoomKey,
    } },
    ...parts,
  });
  // Design is always loaded; PathFind only for ExploreRoomConfig. The component
  // left outside components[] is not a loaded component.
  write(parent, join(station, "Gate.txt"), room("Gate", "ExploreRoomConfig", {
    Design: { __type: "GameObject", value: {
      name: "DesignRoot",
      children: [{
        name: "Nodes",
        children: [{ name: "EventNode", children: [], components: [
          { __type: "Transform,UnityEngine" }, tagComponent("EventNode", "MissingDesign"),
        ] }],
        stray: tagComponent("StrayNode", "MissingStray"),
      }],
    } },
    PathFind: { __type: "GameObject", value: scene({ __type: "Transform,UnityEngine" }, tagComponent("PathNode", "MissingPath")) },
  }));
  write(parent, join(station, "Office.txt"), room("Office", "TextRoomConfig", {
    Design: { __type: "GameObject", value: { name: "DesignRoot", children: [] } },
    PathFind: { __type: "GameObject", value: scene({ __type: "Transform,UnityEngine" }, tagComponent("PathNode", "MissingIgnored")) },
  }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.equal(result.details.errors.length, 2, output(result));
  assert.match(result.details.errors[0],
    /Gate\.txt: Design\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EventData\.Tags\.Tags\[0\]\.Config\.Opts\[0\]\.RoomKey: event target room "MissingDesign" is not registered/);
  assert.match(result.details.errors[1],
    /Gate\.txt: PathFind\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EventData\.Tags\.Tags\[0\]\.Config\.Opts\[0\]\.RoomKey: event target room "MissingPath" is not registered/);
  assert.doesNotMatch(output(result), /MissingStray|MissingIgnored/);
});

test("an event trigger action in a loaded scene is checked", async (t) => {
  const { cwd, parent } = fixture(t);
  const station = join(config, "GameModules", "Station", "Room");
  write(parent, modulePath, JSON.stringify({
    Module: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "ModuleConfig,Assembly-CSharp", ModuleKey: "Station",
      Stages: [{ __type: "MOD_Pack_Stage,Assembly-CSharp", Rooms: ["Gate", "Office"].map(DataKey => ({
        __type: "LevelRoomData,Assembly-CSharp", ModuleKey: "Station", DataKey,
      })) }],
    } },
  }));
  const enterRoom = (RoomKey) => ({
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    Target_Role: { IsHero: true, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 2 },
    RoomKey,
    Target_Node: { IsHero: false, IsUseTriggerElement: false, TargetNodeKey: null, TargetNpcKey: null, ShowType: 1 },
  });
  const tagComponent = (Key, RoomKey) => ({
    __type: "MOD_Data_Node,Assembly-CSharp", Key,
    EventData: { Tags: { Tags: [{ TipTitle: "Door", Tag: 14, Config: {
      __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp", Opts: [enterRoom(RoomKey)],
    } }] } },
  });
  const triggerComponent = (Key, RoomKey) => ({
    __type: "MOD_Data_Node,Assembly-CSharp", Key,
    EventData: { Triggers: [{ __type: "GamePlayEvent.TriggerEvent,Assembly-CSharp", ConfigFuncs: [
      { __type: "GamePlayEvent.Helper.ListOption,Assembly-CSharp", ConfigBaseOpts: [enterRoom(RoomKey)] },
    ] }] },
  });
  const scene = (...components) => ({ name: "Root", children: [{
    name: "Nodes", children: [{ name: "EventNode", children: [], components }],
  }] });
  const room = (RoomKey, valueType, parts) => JSON.stringify({
    Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
      __type: valueType + ",Assembly-CSharp", ModuleKey: "Station", RoomKey,
    } },
    ...parts,
  });
  // Art is loaded when its key exists; PathFind is not loaded for a TextRoomConfig.
  write(parent, join(station, "Gate.txt"), room("Gate", "TextRoomConfig", {
    Design: { __type: "GameObject", value: scene({ __type: "Transform,UnityEngine" }, triggerComponent("TriggerNode", "MissingTrigger")) },
    Art: { __type: "GameObject", value: scene({ __type: "Transform,UnityEngine" }, tagComponent("ArtNode", "MissingArt")) },
    PathFind: { __type: "GameObject", value: scene({ __type: "Transform,UnityEngine" }, tagComponent("PathNode", "MissingPath")) },
  }));
  write(parent, join(station, "Office.txt"), room("Office", "TextRoomConfig", {
    Design: { __type: "GameObject", value: { name: "DesignRoot", children: [] } },
  }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.equal(result.details.errors.length, 2, output(result));
  assert.match(result.details.errors[0],
    /Gate\.txt: Design\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EventData\.Triggers\[0\]\.ConfigFuncs\[0\]\.ConfigBaseOpts\[0\]\.RoomKey: event target room "MissingTrigger" is not registered/);
  assert.match(result.details.errors[1],
    /Gate\.txt: Art\.value\.children\[0\]\.children\[0\]\.components\[1\]\.EventData\.Tags\.Tags\[0\]\.Config\.Opts\[0\]\.RoomKey: event target room "MissingArt" is not registered/);
  assert.doesNotMatch(output(result), /MissingPath/);
});

installTest("validate_mod groups missing default portraits without warnings or changes to installation", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const sheet = value => JSON.stringify({ Data: { value } });
  const model = (ModelName, HeadIcons) => sheet({ ModelName, HeadIcons });
  const local = join(config, "Game/RoleModel/Local.txt");
  const head = { Type: 0, IconResference: { Key: "Face" } };
  write(parent, local, model("Shared", [{ Type: 1, IconResference: { Key: "Angry" } }]));
  write(parent, join(config, "Game/RoleModel/Unused.txt"), model("Unused", []));
  write(assets, "Game/RoleModel/Vanilla.txt", model("Vanilla", []));
  write(assets, "Game/RoleModel/WithHead.txt", model("WithHead", [head]));
  write(assets, "Game/RoleModel/Inline.txt", model("Inline", [{ Type: 0, Icon: { _ES3Ref: "234" } }]));
  write(assets, "Game/RoleModel/Unreadable.txt", "invalid");
  write(assets, "InternalConfigure.txt", JSON.stringify({ ResourceReferenceConfigure: { value: {
    RoleModelUnitDatas: [{ Key: "Prefab", Path: "Resources/Prefabs/Tailor" }],
  } } }));
  for (const CharacterId of [42, 43]) write(parent, join(config, "Game/Charator", CharacterId + ".txt"),
    sheet({ CharacterId, RoleModeName: "Shared" }));
  const fillRoom = (...instances) => write(parent, room, JSON.stringify({
    Room: { value: { RoomKey: "WaitingRoom", ModuleKey: "Station" } },
    Design: { value: { children: instances.map(data => ({ components: [
      { __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 42, ...data },
    ] })) } },
  }));
  const check = () => validateInstallation(cwd, parent);
  fillRoom({ OverrideModelName: "WithHead" }, { ModelRes: { Key: "Prefab" } }, { Model: { _ES3Ref: "81723" } },
    { OverrideModelName: "Inline" }, { OverrideModelName: "Unreadable" });
  const before = await check();
  assert.equal(before.details.ok, true, output(before));
  assert.equal(before.details.notes, undefined);
  assert.doesNotMatch(output(before), /default portrait/);

  fillRoom({}, { RoleConfigId: 43 }, { OverrideModelName: "Vanilla" }, { OverrideModelName: "Vanilla" });
  const result = await check();
  const note = "NPC models Shared, Vanilla have no default portrait.";
  assert.equal(result.details.ok, true, output(result));
  assert.deepEqual(result.details.notes, [note]);
  assert.deepEqual(result.details.warnings, before.details.warnings);
  assert.deepEqual(output(result).split("\n").filter(line => line.startsWith("NOTE:")), ["NOTE: " + note]);
  assert.match(output(result), /PASS: Static project checks passed/);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.doesNotMatch(output(installed), /default portrait/);

  write(parent, local, model("Shared", [head]));
  write(assets, "Game/RoleModel/Vanilla.txt", model("Vanilla", [head]));
  assert.equal((await check()).details.notes, undefined);
});

installTest("ordinary NPC model lookup accepts a room source, a shared character model or a registered fallback", async t => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const sheet = value => JSON.stringify({ Data: { value } });
  const npc = data => ({ __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 42, ...data });
  const check = async (profile, ...instances) => {
    write(parent, join(config, "Game/Charator/42.txt"), sheet({ CharacterId: 42, ...profile }));
    write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom", ModuleKey: "Station" } },
      Design: { value: { name: "Root", children: instances.map(data => ({ components: [npc(data)] })) } } }));
    return validateInstallation(cwd, parent);
  };
  const model = ModelName => sheet({ ModelName, HeadIcons: [] });
  write(assets, "Game/RoleModel/Vanilla.txt", model("Vanilla"));
  write(assets, "InternalConfigure.txt", JSON.stringify({ ResourceReferenceConfigure: { value: {
    RoleModelUnitDatas: [{ Key: "Prefab", Path: "Resources/Prefabs/Tailor" }],
  } } }));
  write(assets, join("DLCUGCProject/MDJX", config, "Game/RoleModel/Bundled.txt"), model("Bundled"));
  write(installRoot, join("3098816861", config, "Game/RoleModel/Workshop.txt"), model("Workshop"));
  write(parent, join(config, "Game/RoleModel/Shared.txt"), model("Shared"));
  write(parent, join(config, "Game/Charator/43.txt"), sheet({ CharacterId: 43, RoleModeName: "Shared" }));
  const valid = async (...args) => {
    const result = await check(...args);
    assert.equal(result.details.ok, true, output(result));
    assert.doesNotMatch(output(result), /NPC_MODEL_/);
  };
  await valid({ RoleModeName: "Shared" }, {}, { RoleConfigId: 43 });
  await valid({ ModelPathReference: { Key: "Vanilla", ReferenceType: 10002 } }, {});
  await valid({ RoleModeName: "Bundled" }, { OverrideModelName: "Missing" });
  assert.match(output(await check({ RoleModeName: "Workshop" }, {})), /FAIL: NPC_MODEL_MISSING: .*Workshop/);
  await valid({}, { OverrideModelName: "Vanilla" }, { ModelRes: { Key: "Prefab", ReferenceType: 10002 } },
    { Model: { _ES3Ref: "81723" } }, { IsPartner: true }, { IsHeroNpc: true }, { RoleConfigId: 0, OverrideModelName: "Shared" });
  await valid({ RoleModeName: "Missing", ModelPathReference: { ReferenceType: 10002, Key: "Prefab" } }, {});
  const none = await check({}, { OverrideModelName: "Shared" }, {});
  assert.equal(none.details.ok, false);
  assert.equal(none.details.errors.length, 1);
  assert.match(output(none), /NPC_MODEL_MISSING: .*children\[1\].*RoleConfigId 42/);
  const broken = await check({ RoleModeName: "Missing" }, { Model: { _ES3Ref: "0" } });
  assert.match(output(broken), /FAIL: NPC_MODEL_MISSING: .*Missing/);
  await valid({}, { RoleConfigId: 0 });
  const superseded = await check({}, { ModelRes: { Key: "Prefab" }, OverrideModelName: "Missing" });
  assert.match(output(superseded), /FAIL: NPC_MODEL_MISSING: .*Missing/);
  write(assets, "InternalConfigure.txt", "{}");
  const noRegistry = await check({}, { ModelRes: { Key: "Unknown" } });
  assert.equal(noRegistry.details.ok, true, output(noRegistry));
  assert.match(output(noRegistry), /WARN: NPC_MODEL_UNVERIFIED/);
  await valid({ RoleModeName: "Shared" }, {});
  rmSync(join(assets, "Game/RoleModel"), { recursive: true });
  const incomplete = await check({ RoleModeName: "Unknown" }, {});
  assert.equal(incomplete.details.ok, true, output(incomplete));
  assert.match(output(incomplete), /WARN: NPC_MODEL_UNVERIFIED/);
  rmSync(join(cwd, ".gamer-agent.local.json"));
  const offline = await check({ RoleModeName: "Unknown" }, {});
  assert.equal(offline.details.ok, true, output(offline));
  assert.match(output(offline), /WARN: NPC_MODEL_UNVERIFIED/);
});

test("a room's ordinary NPCs reach the character factory on one branch only", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, join(config, "Game/Charator/20726.txt"), JSON.stringify({ Data: { value: { CharacterId: 20726 } } }));
  const npc = (fields) => ({ __type: "MOD_Data_Npc,Assembly-CSharp", ...fields });
  const holder = (name, fields) => ({ name, children: [], components: [{ __type: "Transform,UnityEngine" }, npc(fields)] });
  const validate = (npcId) => {
    const design = { name: "DesignRoot", children: [
      holder("Nina", { Model: { _ES3Ref: "81723" }, RoleKey: "Nina", RoleConfigId: npcId }),
      // CreateInitNpc sends a partner to PartnerFactory and transfers a hero's
      // teammate record, and LoadConfigData returns before any lookup when the id is 0.
      holder("Partner", { RoleKey: "Partner", RoleConfigId: 9001, IsPartner: true }),
      holder("Hero", { RoleKey: "Hero", RoleConfigId: 9002, IsHeroNpc: true }),
      holder("NoConfig", { RoleKey: "NoConfig", RoleConfigId: 0 }),
      // An object of the NPC's shape outside components[] is not a loaded component.
      { name: "Nested", children: [], components: [{ __type: "Transform,UnityEngine" }],
        stray: npc({ RoleKey: "Stray", RoleConfigId: 9003 }) },
    ] };
    write(parent, room, JSON.stringify({
      Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
        __type: "TextRoomConfig,Assembly-CSharp", ModuleKey: "Station", RoomKey: "WaitingRoom" } },
      Design: { __type: "GameObject", value: design },
      // GenMap reads NPC components from the Design tree only.
      Art: { __type: "GameObject", value: { name: "ArtRoot",
        children: [holder("ArtNpc", { RoleKey: "ArtNpc", RoleConfigId: 9004 })] } },
    }));
    return run("validate_mod", cwd, parent);
  };
  const valid = await validate(20726);
  assert.equal(valid.details.ok, true, output(valid));
  const refs = valid.details.references.filter((ref) => ref.table === "Charator");
  assert.deepEqual(refs.map((ref) => [ref.id, basename(ref.target)]), [[20726, "20726.txt"]]);
  assert.equal(refs[0].source, room.slice(project.length + 1).replaceAll("\\", "/") +
    ": Design.value.children[0].components[1].RoleConfigId");
  // Character filenames use the same BuildIn-before-UGC order as the battle editor.
  write(parent, join(config,"Game/Charator/458487001.txt"),JSON.stringify({Data:{value:{CharacterId:458487001}}}));
  const dlc = await validate(458487001);
  assert.match(dlc.details.references.find(r=>r.table==="Charator").target,/^snapshot:27670744-cfg611-code621\/DLCUGCProject\/MDJX\//);
  assert.equal(dlc.details.usesMDJX,true);
  // Without a recorded game directory the installed game is unchecked, so a
  // missing record stays unverified instead of being reported as absent.
  const missing = await validate(2147483176);
  assert.equal(missing.details.ok, false, output(missing));
  assert.deepEqual(missing.details.errors, [], output(missing));
  assert.equal(missing.details.warnings.filter((warning) => warning.includes("character config 2147483176")).length, 1, output(missing));
  assert.match(output(missing),
    /could not verify character config 2147483176 because the installed game's Game\/Charator records could not be read/);
});

installTest("character configs resolve against the installed game and the project", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = (value) => JSON.stringify({ Data: { value } });
  // The installed game's folder answers first, so "1" is Yog-Sothoth from the
  // original Game/Charator; the project supplies 20726.
  write(assets, "Game/Charator/1.txt", data({ CharacterId: 1 }));
  write(parent, join(config, "Game/Charator/20726.txt"), data({ CharacterId: 20726 }));
  const npc = (fields) => ({ __type: "MOD_Data_Npc,Assembly-CSharp", ...fields });
  const holder = (name, fields) => ({ name, children: [], components: [{ __type: "Transform,UnityEngine" }, npc(fields)] });
  const validate = (firstId) => {
    write(parent, room, JSON.stringify({
      Room: { __type: "BaseRoomConfig,Assembly-CSharp", value: {
        __type: "TextRoomConfig,Assembly-CSharp", ModuleKey: "Station", RoomKey: "WaitingRoom" } },
      Design: { __type: "GameObject", value: { name: "DesignRoot", children: [
        holder("Nina", { Model: { _ES3Ref: "81723" }, RoleKey: "Nina", RoleConfigId: firstId }),
        holder("Yog", { Model: { _ES3Ref: "81723" }, RoleKey: "Yog", RoleConfigId: 1 }),
      ] } },
    }));
    return validateInstallation(cwd, parent);
  };
  const valid = await validate(20726);
  assert.equal(valid.details.ok, true, output(valid));
  const refs = valid.details.references.filter((ref) => ref.table === "Charator");
  assert.deepEqual(refs.map((ref) => basename(ref.target)), ["20726.txt", "1.txt"]);
  assert.equal(refs[1].target, join(assets, "Game", "Charator", "1.txt"));
  const sameFile = "Game/Charator/20727.txt";
  const dlcPath = join("DLCUGCProject/MDJX",config,sameFile);
  write(assets,dlcPath,data({CharacterId:20727}));
  write(parent,join(config,sameFile),data({CharacterId:20727}));
  assert.equal((await validate(20727)).details.references.find(r=>r.id===20727).target,join(assets,dlcPath));
  assert.match(output(await validate(20727)),/NOTE: This mod references MDJX/);
  // A missing record is named with its file, field path and id once both sources
  // are readable.
  const missing = await validate(2147483176);
  assert.equal(missing.details.ok, false, output(missing));
  assert.equal(missing.details.errors.length, 1, output(missing));
  assert.match(missing.details.errors[0],
    /Design\.value\.children\[0\]\.components\[1\]\.RoleConfigId: character config 2147483176 has no Game\/Charator\/2147483176\.txt/);
  assert.match(missing.details.errors[0], /CharaFactory\.Find\(2147483176\) returns null/);
  // A same-named file whose load key cannot be read leaves the id unverified.
  write(parent, join(config, "Game/Charator/2.txt"), JSON.stringify({ value: {} }));
  const unreadable = await validate(2);
  assert.match(output(unreadable), /Game\/Charator\/2\.txt: missing required ES3 load key Data/);
  assert.match(output(unreadable),
    /could not verify character config 2 because Assets\/Resources\/Config\/Game\/Charator\/2\.txt could not be read as a character record/);
  assert.deepEqual(unreadable.details.errors.filter((error) => error.includes("character config")), [], output(unreadable));
  // A record filed under another name answers the editor's CharacterId list only.
  write(parent, join(config, "Game/Charator/nina.txt"), data({ CharacterId: 7 }));
  const renamed = await validate(7);
  const mismatch = renamed.details.errors.filter((error) => error.includes("character config 7"));
  assert.equal(mismatch.length, 1, output(renamed));
  assert.match(mismatch[0], /nina\.txt has Data\.value\.CharacterId 7/);
  // A same-named record in the installed game and the project: InternalFileLoad
  // takes the first match, and BuildIn is registered first.
  write(assets, "Game/Charator/5.txt", data({ CharacterId: 5 }));
  write(parent, join(config, "Game/Charator/5.txt"), data({ CharacterId: 5 }));
  const both = await validate(5);
  const bothRef = both.details.references.find((ref) => ref.table === "Charator" && ref.id === 5);
  assert.equal(bothRef.target, join(assets, "Game", "Charator", "5.txt"), output(both));
  // The first matching file still decides when it cannot be read: the project's
  // readable copy does not hide the installed game's answer.
  write(assets, "Game/Charator/6.txt", JSON.stringify({ value: {} }));
  write(parent, join(config, "Game/Charator/6.txt"), data({ CharacterId: 6 }));
  const brokenBase = await validate(6);
  assert.deepEqual(brokenBase.details.errors.filter((error) => error.includes("character config 6")), [], output(brokenBase));
  assert.match(output(brokenBase),
    /could not verify character config 6 because .*Game[\\/]Charator[\\/]6\.txt could not be read as a character record/);
  // A project file that exists but does not parse stays unverified; only a
  // missing file is reported as absent.
  write(parent, join(config, "Game/Charator/9.txt"), "{ this is not ES3");
  const brokenProject = await validate(9);
  assert.match(output(brokenProject), /9\.txt/);
  assert.deepEqual(brokenProject.details.errors.filter((error) => error.includes("character config 9")), [], output(brokenProject));
  assert.match(output(brokenProject),
    /could not verify character config 9 because .*9\.txt could not be read as a character record/);
  rmSync(join(parent, config, "Game/Charator/9.txt"));
  rmSync(join(parent, config, "Game/Charator/5.txt"));
  rmSync(join(parent, config, "Game/Charator/6.txt"));
  rmSync(join(assets, "Game/Charator/5.txt"));
  rmSync(join(assets, "Game/Charator/6.txt"));
  rmSync(join(parent, config, "Game/Charator/2.txt"));
  rmSync(join(parent, config, "Game/Charator/nina.txt"));
  const restored = await validate(20726);
  assert.equal(restored.details.ok, true, output(restored));
});

test("a character's monster skill list reads the enemy skill table by record id", async (t) => {
  const { cwd, parent } = fixture(t);
  const data = (value) => JSON.stringify({ Data: { value } });
  const character = (id, ids) => write(parent, join(config, "Game/Charator", id + ".txt"),
    data({ CharacterId: id, ...(ids ? { MonsterSkillList: { Type: 9, Ids: ids } } : {}) }));
  character(9001, [7701, 7702, 7703]);
  // Only the enemy table answers MonsterSkillList; a same-id record in the
  // player's BattleSkill table is a different collection.
  write(parent, join(config, "Game/MonsterBattleSkill/7701.txt"),
    data({ __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 7701, IsCover: false }));
  write(parent, join(config, "Game/BattleSkill/7702.txt"),
    data({ __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 7702, IsCover: false }));
  // A list with no entries and a record without the field are legal.
  character(9002, []);
  character(9003);
  // Without a recorded game directory no installed source was read, so the two
  // unresolved ids stay unverified instead of being reported as absent.
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.deepEqual(result.details.errors, [], output(result));
  const refs = result.details.references.filter((ref) => ref.table === "MonsterBattleSkill");
  assert.deepEqual(refs.map((ref) => [ref.id, ref.source, basename(ref.target ?? "")]), [
    [7701, "Assets/Resources/Config/Game/Charator/9001.txt: Data.value.MonsterSkillList.Ids[0]", "7701.txt"],
    [7702, "Assets/Resources/Config/Game/Charator/9001.txt: Data.value.MonsterSkillList.Ids[1]", ""],
    [7703, "Assets/Resources/Config/Game/Charator/9001.txt: Data.value.MonsterSkillList.Ids[2]", ""],
  ]);
  assert.match(output(result), /PARTIAL:/);
  for (const id of [7702, 7703]) {
    assert.equal(result.details.warnings.filter((warning) =>
      warning.includes("could not verify monster battle skill " + id)).length, 1, output(result));
  }
  assert.match(output(result),
    /could not verify monster battle skill 7702 because the installed game's Game\/MonsterBattleSkill records could not be read/);
});

installTest("monster skill lists resolve against the project and the installed game", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t);
  const assets = dirname(installRoot);
  const data = (value) => JSON.stringify({ Data: { value } });
  const skill = (id, cover = false) =>
    data({ __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: id, IsCover: cover });
  const character = (id, ids) => write(parent, join(config, "Game/Charator", id + ".txt"),
    data({ CharacterId: id, MonsterSkillList: { Type: 9, Ids: ids } }));
  const enemy = (parent, directory, id, cover = false) =>
    write(parent, join(directory, "Game/MonsterBattleSkill", id + ".txt"), skill(id, cover));
  const validate = () => validateInstallation(cwd, parent);
  const monsterRefs = (result) => result.details.references.filter((ref) => ref.table === "MonsterBattleSkill");

  enemy(parent, config, 7701);
  character(9001, [7701]);
  const project = await validate();
  assert.equal(project.details.ok, true, output(project));
  assert.deepEqual(monsterRefs(project).map((ref) => ref.target),
    ["Assets/Resources/Config/Game/MonsterBattleSkill/7701.txt"], output(project));

  // The player's BattleSkill table cannot answer this list even with the same id.
  write(parent, join(config, "Game/BattleSkill/7702.txt"), skill(7702));
  character(9001, [7701, 7702]);
  const playerOnly = await validate();
  assert.equal(playerOnly.details.ok, false, output(playerOnly));
  assert.equal(playerOnly.details.errors.filter((error) => error.includes("monster battle skill 7702")).length, 1, output(playerOnly));
  assert.match(playerOnly.details.errors[0], /Data\.value\.MonsterSkillList\.Ids\[1\]: monster battle skill 7702 has no Game\/MonsterBattleSkill record/);
  assert.match(playerOnly.details.errors[0], /ResManager\.MonsterBattleSkillData\.Find returns null/);

  // The installed game's record answers the same id.
  enemy(assets, "", 7702);
  const installed = await validate();
  assert.equal(installed.details.ok, true, output(installed));
  assert.deepEqual(monsterRefs(installed).map((ref) => basename(ref.target)), ["7701.txt", "7702.txt"]);
  assert.equal(monsterRefs(installed)[1].target, join(assets, "Game", "MonsterBattleSkill", "7702.txt"));

  // A project record is UGC, which BaseFactory.All reads before BuildIn, so the
  // project's cover record decides and the role loader drops the skill.
  enemy(parent, config, 7702, true);
  const cover = await validate();
  assert.equal(cover.details.ok, false, output(cover));
  const coverError = cover.details.errors.filter((error) => error.includes("monster battle skill 7702"));
  assert.equal(coverError.length, 1, output(cover));
  assert.match(coverError[0], /resolves to Assets\/Resources\/Config\/Game\/MonsterBattleSkill\/7702\.txt, whose Data\.value\.IsCover is true/);
  assert.match(coverError[0], /RoleData\.LoadConfigData skips this MonsterSkillList entry/);
  rmSync(join(parent, config, "Game/MonsterBattleSkill/7702.txt"));
  assert.equal((await validate()).details.ok, true);

  // A project record that does not parse may hold the wanted id, so the entry
  // stays unverified rather than being reported as absent.
  write(parent, join(config, "Game/Charator/9002.txt"),
    data({ CharacterId: 9002, MonsterSkillList: { Type: 9, Ids: [7706] } }));
  write(parent, join(config, "Game/MonsterBattleSkill/7706.txt"), "{ this is not ES3");
  const broken = await validate();
  assert.equal(broken.details.ok, false, output(broken));
  assert.deepEqual(broken.details.errors.filter((error) => error.includes("monster battle skill 7706")), [], output(broken));
  assert.match(output(broken),
    /could not verify monster battle skill 7706 because Assets\/Resources\/Config\/Game\/MonsterBattleSkill\/7706\.txt could not be read as a battle skill record/);
  rmSync(join(parent, config, "Game/MonsterBattleSkill/7706.txt"));
  rmSync(join(parent, config, "Game/Charator/9002.txt"));
  assert.equal((await validate()).details.ok, true);

  // A record in the installed game that does not parse leaves the id unverified
  // in the same way; the two unchecked sources keep their own messages.
  write(assets, "Game/MonsterBattleSkill/broken.txt", "{ this is not ES3");
  character(9003, [7707]);
  const brokenBase = await validate();
  assert.equal(brokenBase.details.ok, false, output(brokenBase));
  assert.deepEqual(brokenBase.details.errors.filter((error) => error.includes("monster battle skill 7707")), [], output(brokenBase));
  assert.match(output(brokenBase),
    /could not verify monster battle skill 7707 because .*Game[\\/]MonsterBattleSkill[\\/]broken\.txt could not be read as a battle skill record/);
  rmSync(join(assets, "Game/MonsterBattleSkill/broken.txt"));
  rmSync(join(parent, config, "Game/Charator/9003.txt"));
  assert.equal((await validate()).details.ok, true);
});

// ES3JSONReader.Read_int calls int.Parse(GetValueString()), so the game reads an
// Int32 from the raw token: a quoted number, a fraction and a value outside the
// Int32 range throw while the record is read, and the field has no readable id.
// The check runs on that token before the lookup, never on the parsed number.
test("a character's monster skill ids are read as Int32 spellings before the lookup", async (t) => {
  const { cwd, parent } = fixture(t);
  const skill = (id) => write(parent, join(config, "Game/MonsterBattleSkill", id + ".txt"),
    JSON.stringify({ Data: { value: { __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: id, IsCover: false } } }));
  const character = (ids) => write(parent, join(config, "Game/Charator/9001.txt"),
    `{"Data":{"value":{"CharacterId":9001,"MonsterSkillList":{"Type":9,"Ids":[${ids}]}}}}`);
  const validate = () => run("validate_mod", cwd, parent);
  const refs = (result) => result.details.references.filter((ref) => ref.table === "MonsterBattleSkill");
  const placement = (result) => refs(result).map((ref) => [ref.id, basename(ref.target ?? "")]);
  const int32Errors = (result) => result.details.errors.filter((error) => /cannot be read as an Int32/.test(error));
  skill(7701);
  skill(7702);
  character("7701,7702");
  const bare = await validate();
  assert.deepEqual(placement(bare), [[7701, "7701.txt"], [7702, "7702.txt"]], output(bare));
  assert.deepEqual(int32Errors(bare), [], output(bare));
  // A fraction: the JSON parser reads 7702, the game's Int32 reader throws.
  character("7701,7702.0");
  const decimal = await validate();
  assert.equal(decimal.details.ok, false, output(decimal));
  assert.deepEqual(placement(decimal), [[7701, "7701.txt"]], output(decimal));
  const decimalErrors = int32Errors(decimal);
  assert.equal(decimalErrors.length, 1, output(decimal));
  assert.match(decimalErrors[0], /Game\/Charator\/9001\.txt: Data\.value\.MonsterSkillList\.Ids\[1\]: the value "7702\.0" cannot be read as an Int32/);
  assert.match(decimalErrors[0], /int\.Parse/);
  assert.match(output(decimal), /FAIL: .*Ids\[1\]: the value "7702\.0"/);
  // The unreadable entry is not misdiagnosed as a missing skill record.
  assert.deepEqual(decimal.details.errors.filter((error) => /monster battle skill 7702 has no/.test(error)), [], output(decimal));
  // A quoted number: int.Parse receives the quotation marks.
  character('7701,"7702"');
  const quoted = await validate();
  assert.equal(quoted.details.ok, false, output(quoted));
  assert.deepEqual(placement(quoted), [[7701, "7701.txt"]], output(quoted));
  const quotedErrors = int32Errors(quoted);
  assert.equal(quotedErrors.length, 1, output(quoted));
  assert.match(quotedErrors[0], /Ids\[1\]: the value "\\"7702\\"" cannot be read as an Int32 because it is quoted/);
  assert.deepEqual(quoted.details.errors.filter((error) => /monster battle skill 7702 has no/.test(error)), [], output(quoted));
  // The original token restores every diagnostic and reference.
  character("7701,7702");
  const restored = await validate();
  assert.deepEqual(int32Errors(restored), [], output(restored));
  assert.deepEqual(restored.details.errors, [], output(restored));
  assert.deepEqual(placement(restored), placement(bare));
});

test("a career's starting item ids are read as Int32 spellings before the item lookup", async (t) => {
  const { cwd, parent } = fixture(t);
  const item = (id) => write(parent, join(config, "Game/Item", id + ".txt"),
    JSON.stringify({ Data: { value: { __type: "MOD.ItemData,Assembly-CSharp", ItemId: id } } }));
  const career = (items) => write(parent, join(config, "Game/Career/720001.txt"),
    `{"Data":{"value":{"Id":720001,"BaseItems":[${items}]}}}`);
  const validate = () => run("validate_mod", cwd, parent);
  const refs = (result) => result.details.references.filter((ref) => ref.table === "Item");
  const placement = (result) => refs(result).map((ref) => [ref.id, basename(ref.target ?? "")]);
  const int32Errors = (result) => result.details.errors.filter((error) => /cannot be read as an Int32/.test(error));
  item(720893);
  item(720928);
  career("720893,720928");
  const bare = await validate();
  assert.deepEqual(placement(bare), [[720893, "720893.txt"], [720928, "720928.txt"]], output(bare));
  assert.deepEqual(int32Errors(bare), [], output(bare));
  career("720893,720928.0");
  const decimal = await validate();
  assert.equal(decimal.details.ok, false, output(decimal));
  assert.deepEqual(placement(decimal), [[720893, "720893.txt"]], output(decimal));
  const errors = int32Errors(decimal);
  assert.equal(errors.length, 1, output(decimal));
  assert.match(errors[0], /Game\/Career\/720001\.txt: Data\.value\.BaseItems\[1\]: the value "720928\.0" cannot be read as an Int32/);
  assert.match(errors[0], /HallWorld\.GenerateCareerItemsList/);
  assert.deepEqual(decimal.details.errors.filter((error) => /Item ID 720928/.test(error)), [], output(decimal));
  // A quoted id is unreadable in the same way.
  career('720893,"720928"');
  const quoted = await validate();
  assert.deepEqual(placement(quoted), [[720893, "720893.txt"]], output(quoted));
  assert.equal(int32Errors(quoted).length, 1, output(quoted));
  assert.match(int32Errors(quoted)[0], /BaseItems\[1\]: the value "\\"720928\\"" cannot be read as an Int32 because it is quoted/);
  // The original token restores the reference and removes the diagnostic.
  career("720893,720928");
  const restored = await validate();
  assert.deepEqual(restored.details.errors, [], output(restored));
  assert.deepEqual(placement(restored), placement(bare));
});

test("a room NPC's RoleConfigId is read as an Int32 spelling before the character lookup", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, join(config, "Game/Charator/20726.txt"), JSON.stringify({ Data: { value: { CharacterId: 20726 } } }));
  const roomWith = (rawId, extra = "") => `{
  "Room": {"__type": "BaseRoomConfig,Assembly-CSharp", "value": {"__type": "TextRoomConfig,Assembly-CSharp", "ModuleKey": "Station", "RoomKey": "WaitingRoom"}},
  "Design": {"__type": "GameObject", "value": {"name": "DesignRoot", "children": [
    {"name": "Nina", "children": [], "components": [
      {"__type": "Transform,UnityEngine"},
      {"__type": "MOD_Data_Npc,Assembly-CSharp", "RoleKey": "Nina", "Model": {"_ES3Ref": "81723"}, "RoleConfigId": ${rawId}${extra}}
    ]}
  ]}}
}`;
  const validate = async (rawId, extra) => {
    write(parent, room, roomWith(rawId, extra));
    return run("validate_mod", cwd, parent);
  };
  const characterRefs = (result) => result.details.references.filter((ref) => ref.table === "Charator");
  const int32Errors = (result) => result.details.errors.filter((error) => /cannot be read as an Int32/.test(error));
  const valid = await validate("20726");
  assert.equal(valid.details.ok, true, output(valid));
  assert.deepEqual(characterRefs(valid).map((ref) => [ref.id, basename(ref.target ?? "")]), [[20726, "20726.txt"]], output(valid));
  // Every NPC component is read as a whole, so a quoted id breaks the load even
  // when the field would otherwise be skipped.
  const quoted = await validate('"20726"');
  assert.equal(quoted.details.ok, false, output(quoted));
  assert.deepEqual(characterRefs(quoted), [], output(quoted));
  const quotedErrors = int32Errors(quoted);
  assert.equal(quotedErrors.length, 1, output(quoted));
  assert.match(quotedErrors[0], /\.components\[1\]\.RoleConfigId: the value "\\"20726\\"" cannot be read as an Int32 because it is quoted/);
  assert.match(quotedErrors[0], /MOD_Data_Npc\.CreateComponent/);
  assert.deepEqual(quoted.details.errors.filter((error) => /character config/.test(error)), [], output(quoted));
  const decimal = await validate("20726.0");
  assert.equal(decimal.details.ok, false, output(decimal));
  assert.deepEqual(characterRefs(decimal), [], output(decimal));
  assert.equal(int32Errors(decimal).length, 1, output(decimal));
  assert.match(int32Errors(decimal)[0], /\.components\[1\]\.RoleConfigId: the value "20726\.0"/);
  // A partner component's id is looked up in PartnerFactory, not CharaFactory,
  // but its RoleConfigId is still read, so an unreadable token is reported.
  const partnerBad = await validate('"20726"', ', "IsPartner": true');
  assert.equal(int32Errors(partnerBad).length, 1, output(partnerBad));
  assert.deepEqual(characterRefs(partnerBad), [], output(partnerBad));
  const partnerOk = await validate("20726", ', "IsPartner": true');
  assert.deepEqual(int32Errors(partnerOk), [], output(partnerOk));
  assert.deepEqual(characterRefs(partnerOk), [], output(partnerOk));
  // A readable id whose record is missing still goes through the character check.
  const missing = await validate("2147483176");
  assert.deepEqual(int32Errors(missing), [], output(missing));
  assert.equal(missing.details.warnings.filter((warning) =>
    warning.includes("could not verify character config 2147483176")).length, 1, output(missing));
  // The original token restores the reference.
  const restored = await validate("20726");
  assert.equal(restored.details.ok, true, output(restored));
  assert.deepEqual(characterRefs(restored).map((ref) => ref.id), [20726], output(restored));
});

installTest("the Int32 reader's spelling and range limits gate the reference fields", async (t) => {
  const { cwd, parent } = installFixture(t);
  const character = (ids) => write(parent, join(config, "Game/Charator/9001.txt"),
    `{"Data":{"value":{"CharacterId":9001,"MonsterSkillList":{"Type":9,"Ids":[${ids}]}}}}`);
  const validate = () => validateInstallation(cwd, parent);
  const refs = (result) => result.details.references.filter((ref) => ref.table === "MonsterBattleSkill");
  const int32Errors = (result) => result.details.errors.filter((error) => /cannot be read as an Int32/.test(error));
  // A negative integer and both Int32 ends are readable; the installed game has
  // no record for any of them, and the existing lookup reports that separately.
  character("-7,2147483647,-2147483648");
  const legal = await validate();
  assert.deepEqual(int32Errors(legal), [], output(legal));
  assert.deepEqual(refs(legal).map((ref) => ref.id), [-7, 2147483647, -2147483648], output(legal));
  assert.deepEqual(refs(legal).map((ref) => ref.target), [undefined, undefined, undefined], output(legal));
  for (const id of [-7, 2147483647, -2147483648]) {
    assert.equal(legal.details.errors.filter((error) => error.includes("monster battle skill " + id + " has no")).length, 1, output(legal));
  }
  // Each unreadable token is reported on its own entry, with its own reason.
  const unreadable = [
    ["2147483648", /outside the Int32 range/, /OverflowException/],
    ["-2147483649", /outside the Int32 range/, /OverflowException/],
    ["1.5", /not a decimal integer/, /FormatException/],
    ['"1"', /it is quoted/, /FormatException/],
    ["null", /not a decimal integer/, /FormatException/],
  ];
  for (const [token, reason, exception] of unreadable) {
    character("1," + token);
    const result = await validate();
    const errors = int32Errors(result);
    assert.equal(errors.length, 1, output(result));
    assert.match(errors[0], /Data\.value\.MonsterSkillList\.Ids\[1\]: /);
    assert.match(errors[0], reason);
    assert.match(errors[0], exception);
    assert.deepEqual(refs(result).map((ref) => ref.id), [1], output(result));
    // The id the token would have produced is never looked up.
    assert.deepEqual(result.details.errors.filter((error) => /monster battle skill 1 has no/.test(error)).length, 1, output(result));
  }
  // The reader skips unknown members and reads these two fields as text, so they
  // add no Int32 diagnostic.
  rmSync(join(parent, config, "Game/Charator/9001.txt"));
  write(parent, join(config, "Game/Charator/9002.txt"),
    '{"Data":{"value":{"CharacterId":9002,"RoleModeName":"20512","UnknownFutureField":{"Ids":["1.5"]}}}}');
  const strings = await validate();
  assert.deepEqual(int32Errors(strings), [], output(strings));
});

test("a room with a readable ES3 object requires Room and Design payloads", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, room, '{"Room":{"value":{"RoomKey":"WaitingRoom"}}}');
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^FAIL:.*Design/m);
});

test("corpus audit distinguishes direct, nested and external endings and scopes candidate sources by module", (t) => {
  const { parent } = fixture(t);
  const clear = { __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", EndingKey: "Exit" };
  const grant = { __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp", Id: 7, Target_Role: null };
  const tag = { Tag: 0, Config: { NeedItems: { Ids: [7, 8] }, Opts: [
    clear, { __type: "GamePlayEvent.FightOption,Assembly-CSharp", ConfigFail_Opt: [clear] },
  ] } };
  const scene = { Room: { value: {} }, Design: { value: {
    name: "Door", components: [{ EventData: { Tags: { Tags: [tag] } }, OnExit: [clear] }],
  } } };
  write(parent, room, JSON.stringify(scene));
  write(parent, modulePath, JSON.stringify({ events: [grant] }));
  write(parent, join(config, "GameModules", "Another", "ModuleForm.txt"), JSON.stringify({ events: [{ ...grant, Id: 8 }] }));
  const scan = () => spawnSync(process.execPath, [
    fileURLToPath(new URL("../tools/audit-module-endings.mjs", import.meta.url)),
    join(parent, config, "GameModules"), "--details",
  ], { encoding: "utf8" });
  const first = scan();
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const result = JSON.parse(first.stdout);
  const group = result.byModule.Station;
  assert.deepEqual(group.endings.map((e) => e.placement), ["direct", "nested", "outsideInteraction"]);
  assert.equal(result.totals.rawClearMarkers, 3);
  assert.equal(group.endings[1].enclosingEvents[0].type, "GamePlayEvent.FightOption");
  assert.deepEqual(group.interactions[0].lookups.map((entry) => entry.candidateSourceIndices), [[0], []]);
  write(parent, room, "broken ES3");
  const second = scan();
  assert.equal(second.status, 1);
  assert.match(JSON.parse(second.stdout).issues[0].file, /WaitingRoom/);
});

test("world checks follow RecordCheck.IsReach for every State when no record exists", async () => {
  const { worldLookup } = await import("../tools/module-audit-sources.ts");
  const lookup = (State, Value, UseNoExitCheck) => worldLookup({
    Type: 1, State, Value, UseNoExitCheck, WorldKey: "door", UseCustomWorldKey: true, CustomWorldKey: "",
  });
  for (const [state, expected] of [
    [0, [false, false, false]], [1, [true, true, true]], [2, [false, true, false]],
    [3, [true, true, true]], [4, [true, false, false]], [5, [true, true, false]],
    [6, [false, false, true]], [7, [false, true, true]],
  ]) {
    assert.deepEqual([-1, 0, 1].map((value) => lookup(state, value, true).acceptsMissing), expected);
    assert.equal(lookup(state, 0, false).acceptsMissing, state === 1 || state === 3);
  }
  assert.equal(lookup(0, 0, false).key, "door");
  assert.equal(lookup(99, 0, false).comparison, undefined);
});

test("source audit traces player acquisitions, active item effects and module-local prerequisites", (t) => {
  const { parent } = fixture(t);
  const itemDir = join(config, "Game", "Item");
  const give = (id) => ({ __type: "MOD.Item_AddItemOption,Assembly-CSharp", Items: [id] });
  function item(id, cfg) {
    write(parent, join(itemDir, id + ".txt"), JSON.stringify({ Data: { value: {
      ItemId: id, ConfigData: [{ TargetSelect: 1, ...cfg }],
    } } }));
  }
  item(1, { ConfigResultFuncs: { SuccessOpts: [give(2), { ...give(12), IsRemove: true }] }, ResultFuncs: { 2: [give(11)] } });
  item(2, { ResultFuncs: { 2: [give(3), give(1)] } });
  item(13, { ResultFuncs: { 2: [give(14)] } });
  const npc = { TargetNpcKey: "Guard" }, hero = { IsHero: true };
  const form = { __type: "ModuleConfig", Shop: [
    { ShopKey: "Vendor", ShopItemData: [{ ItemId: 4, Count: 1 }, { ItemId: 10, Count: 0 }] },
    { ShopKey: "Closed", ShopItemData: [{ ItemId: 9, Count: 1 }] },
  ] };
  write(parent, modulePath, JSON.stringify({ Module: { value: form } }));
  const node = { name: "Desk", components: [
    { __type: "MOD_Data_Npc", RoleKey: "Guard", Items: [8], Relation: { IsUseKeyShop: true, ShoppingKey: "Vendor" } },
    { Tag: 0, Config: { __type: "GamePlayTag.StorageConfig", DefaultStorage: { Items: [1] },
      NeedItems: { Ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14] }, TagChecks: [
        { __type: "RecordCheck", Type: 1, State: 1, WorldKey: "Missing" },
        { __type: "RecordCheck", Type: 1, State: 0, WorldKey: "Missing" },
        { __type: "RecordCheck", Type: 1, State: 99, WorldKey: "Missing" },
      ] } },
    { __type: "GamePlayEvent.ModuleGamePlay.RuleModuleIntegrationOption", ItemIds: [5], Target_Role: hero },
    { __type: "GamePlayEvent.Drop.RoleGiveItemOption", Self_Role: npc, Target_Role: hero, ItemList: { Ids: [6] } },
    { __type: "GamePlayEvent.Drop.AddItemOption", Id: 7, Target_Role: npc },
  ] };
  write(parent, room, JSON.stringify({ Design: { value: node }, Room: { value: {} } }));
  const result = spawnSync(process.execPath, [
    fileURLToPath(new URL("../tools/audit-module-endings.mjs", import.meta.url)), join(parent, config, "GameModules"), "--details",
  ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  const { sources, interactions } = report.byModule.Station;
  const [absent, exists, unknown, ...items] = interactions[0].lookups;
  assert.deepEqual([absent, exists, unknown].map((l) => l.resolution), ["passesWhenAbsent", "noCandidateSource", "unknownWorldCheck"]);
  assert.deepEqual(items.slice(0, 6).map((l) => sources[l.candidateSourceIndices[0]].via),
    ["storage", "itemUse", "itemUse", "shop", "integrationReward", "transfer"]);
  const output = sources[items[2].candidateSourceIndices[0]];
  assert.equal(sources[sources[output.inputSourceIndex].inputSourceIndex].via, "storage");
  assert.equal(sources[items[3].candidateSourceIndices[0]].entrances[0].node, "Desk");
  assert.ok(items.slice(6).every((l) => l.resolution === "noCandidateSource"));
  assert.deepEqual(items.slice(6, 8).map((l) => l.npcHoldings[0].via), ["npcGrant", "npcInventory"]);
});

test("NPC backpack purchases require sellable stock and a supported path to that seller's trade action", (t) => {
  const { parent } = fixture(t);
  const item = 30020;
  for (const [id, attrs] of [[item, []], [21, [2]], [22, [3]], [23, [6]], [24, []]]) {
    write(parent, join(config, "Game", "Item", id + ".txt"), JSON.stringify({
      Data: { value: { ItemId: id, Price: 10, ItemAttrValue: attrs } },
    }));
  }
  const merchant = (role, origin, items = [item]) => ({
    __type: "MOD_Data_Npc", RoleKey: role, Items: items,
    Relation: { OriginState: origin, RecordData: { Relations: [{ Id: 3, State: 1 }, { Id: 4, State: 1 }] } },
    EventData: { RelationEvent: { CommonSkillOverrideNodes: [] } },
  });
  const dialogue = (target) => ({
    RelationId: 3, Opts: [{ __type: "GamePlayEvent.TimeLine.NpcEachDialogOption", Dialogs: [{
      Data: { Localization_DesKey: { InputText: "Agreed" } }, Opts: [{
        __type: "GamePlayEvent.NPC.SetRoleRelationStateOption", Target_Role: { TargetNpcKey: target }, TargetState: 0,
      }],
    }] }],
  });
  const vendor = merchant("Vendor", 3, [item, item, 21, 22, 23, 25]);
  vendor.EventData.RelationEvent.CommonSkillOverrideNodes.push(dialogue("Vendor"));
  const other = merchant("Wrong target", 3);
  other.EventData.RelationEvent.CommonSkillOverrideNodes.push(dialogue("Vendor"));
  const horn = merchant("Horn", 0, []);
  horn.Relation.RecordData.Relations[1].State = 2;
  const keyShop = merchant("Catalog shop", 0);
  keyShop.Relation.IsUseKeyShop = true;
  const replaced = merchant("Overridden trade", 0);
  replaced.EventData.RelationEvent.CommonSkillOverrideNodes.push({ RelationId: 4, Opts: [] });
  const noAppease = merchant("No appeasement", 2);
  noAppease.Relation.RecordData.Relations[0].State = 2;
  const grant = { __type: "GamePlayEvent.Drop.AddItemOption", Id: item, Target_Role: { TargetNpcKey: "Horn" } };
  const scene = { Room: { value: {} }, Design: { value: { components: [
    vendor, other, horn, grant, keyShop, replaced, noAppease,
    merchant("Friendly", -1, [24]), merchant("Skill check", 2, [24]),
    { Tag: 0, Config: { NeedItems: { Ids: [item, 21, 22, 23, 24, 25] } } },
  ] } } };
  write(parent, room, JSON.stringify(scene));
  const result = spawnSync(process.execPath, [
    fileURLToPath(new URL("../tools/audit-module-endings.mjs", import.meta.url)), join(parent, config, "GameModules"), "--details",
  ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const { sources, interactions } = JSON.parse(result.stdout).byModule.Station;
  const lookup = (key) => interactions[0].lookups.find((entry) => entry.key === key).candidateSourceIndices.map((i) => sources[i]);
  assert.deepEqual(lookup(item).map((s) => s.seller), ["Vendor"]);
  const [purchase] = lookup(item);
  assert.equal(purchase.via, "npcInventoryTrade");
  assert.equal(purchase.basePrice, 10);
  assert.deepEqual(purchase.steps.map((s) => s.action), ["appease", "trade"]);
  assert.equal(purchase.steps[0].dialogue, "Agreed");
  assert.match(purchase.steps[0].path, /Dialogs\[0\]\.Opts\[0\]$/);
  for (const id of [21, 22, 23, 25]) assert.deepEqual(lookup(id), []);
  assert.deepEqual(lookup(24).map((s) => s.steps.map((step) => step.via ?? step.action)), [
    ["trade"], ["successfulCheck", "trade"],
  ]);
});

test("opaque ES3 syntax yields PARTIAL during validation", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, room, "unrecognized ES3 test bytes");
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^PARTIAL:/m);
  assert.match(output(result), /^NEXT:.*test the installed mod in game/m);
  assert.doesNotMatch(output(result), /^FAIL:.*WaitingRoom/m);
});

installTest("install_mod copies opaque ES3 bytes and reports PARTIAL", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const bytes = Buffer.concat([Buffer.from("unrecognized ES3 test bytes"), Buffer.from([0, 255])]);
  write(parent, room, bytes);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, false);
  assert.equal(installed.details.reason, "UNCHECKED_PROJECT", output(installed));
  assert.equal(installed.details.modName, "night_train");
  assert.equal(installed.details.targetDir, targetDir);
  assert.match(output(installed), /^PARTIAL:.*install/im);
  assert.doesNotMatch(output(installed), /built-in editor/i);
  assert.ok(output(installed).includes(targetDir), output(installed));
  assert.deepEqual(readFileSync(join(targetDir, room)), bytes);
  assert.deepEqual(readFileSync(join(parent, room)), bytes);
});

installTest("a table-only project can be installed without a playable module", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t, { populate: false });
  const table = join(config, "Game", "Charator", "801234.txt");
  const data = '{"Data":{"value":{"CharacterId":801234}}}';
  write(parent, table, data);
  const validated = await run("validate_mod", cwd, parent);
  assert.equal(validated.details.ok, true, output(validated));
  assert.match(output(validated), /^WARN: No playable module/m);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.equal(installed.details.targetDir, targetDir);
  assert.equal(readFileSync(join(targetDir, table), "utf8"), data);
});

installTest("install_mod records the verified install root for old workspaces", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const stateFile = ".gamer-agent.local.json";
  const readState = () => JSON.parse(readFileSync(join(cwd, stateFile), "utf8"));
  const { gameDir } = readState();
  const runtime = { saved: true };
  write(cwd, stateFile, JSON.stringify({ gameDir, runtime }));
  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  assert.equal(readState().modInstallDir, installRoot);
  assert.deepEqual(readState().runtime, runtime);
  assert.equal(readFileSync(join(targetDir, room), "utf8"), roomText);

  const staleInstallRoot = join(cwd, "stale-install-root");
  write(cwd, stateFile, JSON.stringify({ ...readState(), modInstallDir: staleInstallRoot }));
  write(parent, room, roomText.replace("下一班", "末班"));
  const originalRename = fs.renameSync;
  const stateWrite = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === join(cwd, stateFile)) throw new Error("fixture state write failure");
    return originalRename(from, to);
  });
  syncBuiltinESMExports();
  let failed;
  try {
    failed = await run("install_mod", cwd, parent, parent);
  } finally {
    stateWrite.mock.restore();
    syncBuiltinESMExports();
  }
  assert.match(output(failed), /^FAIL:.*fixture state write failure/m);
  assert.equal(readState().modInstallDir, staleInstallRoot);
  assert.equal(readFileSync(join(targetDir, room), "utf8"), roomText);

  const retry = await run("install_mod", cwd, parent, parent);
  assert.equal(retry.details.ok, true, output(retry));
  assert.equal(readState().modInstallDir, installRoot);
  assert.deepEqual(readState().runtime, runtime);
  assert.equal(existsSync(staleInstallRoot), false);
  assert.match(readFileSync(join(targetDir, room), "utf8"), /末班/);
});

installTest("install_mod copies only the project and replaces it on reinstall", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const sourceFiles = [
    "Uploader",
    "private-notes.txt",
    join(".preview", "mod_page.html"),
    join(project, "Uploader"),
    join(project, "Assets", ".preview", "image.png"),
    join(project, "Assets", "private", "notes.txt"),
    join(project, "Assets", ".env"),
    join(project, "Assets", "id_ed25519"),
    join(project, "Uploader.json"),
    join(project, "Assets", "FileId"),
  ];
  for (const path of sourceFiles) write(parent, path, "author data or FileId");
  const futureRootEntry = join(project, "future-layout.db");
  const futureAssetsEntry = join(project, "Assets", "private_hall.rtscene");
  const hiddenAssetsEntry = join(project, "Assets", ".shader-settings");
  for (const path of [futureRootEntry, futureAssetsEntry, hiddenAssetsEntry]) {
    write(parent, path, Buffer.from([0, 4, 25]));
  }
  const previousRoom = join(".delivery", "project-previous", room);
  write(parent, previousRoom, "previous copy");
  const neighbor = join("another_mod", project, "neighbor.txt");
  write(installRoot, neighbor, "another installed mod");
  const originalTree = readdirSync(parent, { recursive: true }).sort();
  const originalFiles = originalTree
    .filter((path) => lstatSync(join(parent, path)).isFile())
    .map((path) => [path, readFileSync(join(parent, path)), lstatSync(join(parent, path)).mtimeMs]);
  const projectTree = () => readdirSync(join(parent, project), { recursive: true }).sort();

  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  assert.equal(first.details.modName, "night_train");
  assert.match(output(first), /^PASS:.*install/im);
  assert.doesNotMatch(output(first), /built-in editor/i);
  assert.ok(output(first).includes(targetDir), output(first));
  assert.doesNotMatch(output(first), /^NEXT:/m);
  assert.equal(first.details.targetDir, targetDir);
  write(targetDir, "local-notes.txt", "keep beside the project");
  assert.deepEqual(readdirSync(targetDir).sort(), [project, "local-notes.txt"].sort());
  assert.deepEqual(readdirSync(join(targetDir, project), { recursive: true }).sort(), projectTree());
  const recordedSourceTree = [...originalTree, installRecord].sort();
  assert.deepEqual(readdirSync(parent, { recursive: true }).sort(), recordedSourceTree);
  const record = readInstallRecord(parent);
  assert.equal(record.name, "night_train");
  assert.equal(record.installedDir, "night_train");
  assert.equal(record.installRoot, installRoot);
  for (const [path, bytes, mtime] of originalFiles) {
    if (path.startsWith(project + sep)) {
      assert.deepEqual(readFileSync(join(targetDir, path)), bytes, path);
    }
    assert.deepEqual(readFileSync(join(parent, path)), bytes, path);
    assert.equal(lstatSync(join(parent, path)).mtimeMs, mtime, path);
  }
  assert.ok(lstatSync(join(targetDir, project, "Values")).isDirectory());
  assert.equal((await run("validate_mod", cwd, targetDir)).details.ok, true);

  const outside = join(cwd, "outside");
  const oldLink = join(targetDir, project, "Assets", "old_link");
  write(outside, "sentinel.txt", "outside the installed project");
  symlinkSync(outside, oldLink, process.platform === "win32" ? "junction" : "dir");
  write(parent, room, roomText.replace("下一班", "第一班"));
  rmSync(join(parent, futureAssetsEntry));
  const second = await run("install_mod", cwd, "your_mods/night_train", parent);
  assert.equal(second.details.ok, true, output(second));
  assert.equal(second.details.targetDir, targetDir);
  assert.match(readFileSync(join(targetDir, room), "utf8"), /第一班/);
  assert.equal(existsSync(join(targetDir, futureAssetsEntry)), false);
  assert.equal(existsSync(oldLink), false);
  assert.deepEqual(readdirSync(outside), ["sentinel.txt"]);
  assert.equal(readFileSync(join(outside, "sentinel.txt"), "utf8"), "outside the installed project");

  write(parent, room, roomText.replace("下一班", "末班"));
  const third = await run("install_mod", cwd, parent, parent);
  assert.equal(third.details.ok, true, output(third));
  assert.equal(third.details.targetDir, targetDir);
  assert.match(readFileSync(join(targetDir, room), "utf8"), /末班/);
  assert.deepEqual(readdirSync(join(targetDir, project), { recursive: true }).sort(), projectTree());

  const installedForm = readFileSync(join(targetDir, modulePath));
  form(parent, "MissingRoom");
  write(parent, room, roomText);
  const failure = await run("install_mod", cwd, parent, parent);
  assert.equal(failure.details.ok, false);
  assert.equal(failure.details.reason, "INVALID_PROJECT");
  assert.equal(failure.details.targetDir, undefined);
  assert.match(output(failure), /^FAIL:.*MissingRoom/m);
  assert.match(output(failure), /^NEXT:.*validate_mod/m);
  assert.deepEqual(readdirSync(join(targetDir, project), { recursive: true }).sort(), projectTree());
  assert.deepEqual(readFileSync(join(targetDir, modulePath)), installedForm);
  assert.match(readFileSync(join(targetDir, room), "utf8"), /末班/);
  assert.deepEqual(readdirSync(targetDir).sort(), [project, "local-notes.txt"].sort());
  assert.equal(readFileSync(join(targetDir, "local-notes.txt"), "utf8"), "keep beside the project");
  assert.deepEqual(readdirSync(installRoot).sort(), ["another_mod", "night_train"]);
  assert.equal(readFileSync(join(installRoot, neighbor), "utf8"), "another installed mod");
  assert.deepEqual(readdirSync(parent, { recursive: true }).sort(), recordedSourceTree.filter((path) => path !== futureAssetsEntry));
  assert.equal(readFileSync(join(parent, previousRoom), "utf8"), "previous copy");
});

installTest("first install preserves a different project in the same-name game folder", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  write(targetDir, "local-notes.txt", "installed by another mod");
  cpSync(join(parent, project), join(targetDir, project), { recursive: true });
  write(targetDir, room, roomText.replace("下一班", "别的"));
  write(targetDir, join(project, "Assets", "other.bin"), Buffer.from([255, 1, 0]));
  const priorInstall = treeSnapshot(targetDir);


  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.equal(result.details.targetDir, targetDir + "_pimod");
  assert.ok(output(result).includes(targetDir + "_pimod"));
  assert.deepEqual(treeSnapshot(targetDir), priorInstall);
  assert.equal(readInstallRecord(parent).installedDir, "night_train_pimod");
  assert.deepEqual(readdirSync(installRoot).sort(), ["night_train", "night_train_pimod"]);
});

installTest("install_mod never adopts an identical manual copy", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const authorMetadata = { name: "night_train", description: "manual project" };
  write(parent, installRecord, JSON.stringify(authorMetadata));
  write(targetDir, "local-notes.txt", "keep beside the project");
  cpSync(join(parent, project), join(targetDir, project), { recursive: true });
  utimesSync(join(targetDir, room), 100, 100);
  const priorInstall = treeSnapshot(targetDir);
  const sourceProject = treeSnapshot(join(parent, project));

  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  assert.equal(first.details.targetDir, targetDir + "_pimod");
  assert.deepEqual(treeSnapshot(targetDir), priorInstall);
  assert.deepEqual(treeSnapshot(join(parent, project)), sourceProject);
  assert.deepEqual(readInstallRecord(parent), {
    ...authorMetadata,
    installedDir: "night_train_pimod",
    installRoot,
  });

  const revised = roomText.replace("下一班", "末班");
  write(parent, room, revised);
  const update = await run("install_mod", cwd, parent, parent);
  assert.equal(update.details.ok, true, output(update));
  assert.equal(update.details.targetDir, targetDir + "_pimod");
  assert.equal(readFileSync(join(targetDir + "_pimod", room), "utf8"), revised);
  assert.deepEqual(treeSnapshot(targetDir), priorInstall);
});

installTest("install_mod ships a package-root fallback icon the player loads", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const key = "t9fb_icon";
  const rowPath = "Resources/Texture/Item/" + key;
  const icon = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABkAAAAZCAYAAADE6YVjAAAANklEQVR4nO3QMQ0AMAzEwKb8gT2rRIXgIUvlI2DJlaTPsrsdeIwg7kLchbgLcRfiLsRdyD+7BurQA4lqUxHXAAAAAElFTkSuQmCC", "base64");
  write(parent, join(config, "Game", "Item", "990301.txt"), JSON.stringify({
    Data: { value: { ItemId: 990301, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [{ Key: key, Path: rowPath, Ext: ".png" }] } } },
  }));
  // Only the package-root copy exists, and the player's second candidate is the
  // package root plus Path with no Ext appended.
  write(parent, rowPath, icon);
  // A file at the same package root that no registration names does not ship.
  write(parent, "Resources/Texture/Item/t9fb_unused", "not shipped");
  const validate = () => run("validate_mod", cwd, parent);
  const first = await validate();
  assert.equal(first.details.ok, true, output(first));
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.equal(installed.details.targetDir, targetDir);
  assert.deepEqual(readFileSync(join(targetDir, rowPath)), icon);
  assert.equal(existsSync(join(targetDir, "Resources", "Texture", "Item", "t9fb_unused")), false);
  assert.equal(existsSync(join(targetDir, project, "Assets", rowPath + ".png")), false);
  // Moving the icon out of the source package makes both paths report it.
  rmSync(join(parent, rowPath));
  const missing = await validate();
  assert.equal(missing.details.ok, false);
  assert.match(missing.details.errors[0], /item icon "t9fb_icon" in Data\.value\.IconPathReference has no PNG file/);
  const refused = await run("install_mod", cwd, parent, parent);
  assert.equal(refused.details.ok, false);
  assert.equal(refused.details.reason, "INVALID_PROJECT");
  assert.match(output(refused), /has no PNG file/);
  // Restoring the icon restores both the check and the installed copy.
  write(parent, rowPath, icon);
  const restored = await validate();
  assert.equal(restored.details.ok, true, output(restored));
  const again = await run("install_mod", cwd, parent, parent);
  assert.equal(again.details.ok, true, output(again));
  assert.deepEqual(readFileSync(join(targetDir, rowPath)), icon);
});

installTest("one install directory file with two spellings is placed once", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const lower = "Resources/Texture/Item/t9cs_icon";
  const upper = "Resources/Texture/Item/T9CS_ICON";
  const first = Buffer.from("icon version one");
  const next = Buffer.from("icon version two");
  write(parent, join(config, "Game", "Item", "990321.txt"), JSON.stringify({
    Data: { value: { ItemId: 990321, IconPathReference: { ReferenceType: 1004, Key: "t9cs_lower" } } },
  }));
  write(parent, join(config, "Game", "Item", "990322.txt"), JSON.stringify({
    Data: { value: { ItemId: 990322, IconPathReference: { ReferenceType: 1004, Key: "t9cs_upper" } } },
  }));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [
      { Key: "t9cs_lower", Path: lower, Ext: ".png" },
      { Key: "t9cs_upper", Path: upper, Ext: ".png" },
    ] } } },
  }));
  // One source file holds the icon; the second registration only differs in case.
  write(parent, lower, first);
  // The install directory decides whether the two spellings name one file.
  if (!existsSync(join(parent, upper))) {
    t.skip("case-sensitive volume");
    return;
  }
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.deepEqual(readdirSync(join(targetDir, "Resources", "Texture", "Item")), ["t9cs_icon"]);
  assert.deepEqual(readFileSync(join(targetDir, lower)), first);
  // Updating keeps the source spelling and writes the new bytes once.
  write(parent, lower, next);
  const updated = await run("install_mod", cwd, parent, parent);
  assert.equal(updated.details.ok, true, output(updated));
  assert.deepEqual(readdirSync(join(targetDir, "Resources", "Texture", "Item")), ["t9cs_icon"]);
  assert.deepEqual(readFileSync(join(targetDir, lower)), next);
});

installTest("a parent directory spelling that names one install directory places one file", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const lower = "Resources/Texture/Item/t9pd_icon";
  const upper = "Resources/Texture/ITEM/t9pd_icon";
  const icon = Buffer.from("parent case icon");
  write(parent, join(config, "Game", "Item", "990341.txt"), JSON.stringify({
    Data: { value: { ItemId: 990341, IconPathReference: { ReferenceType: 1004, Key: "t9pd_lower" } } },
  }));
  write(parent, join(config, "Game", "Item", "990342.txt"), JSON.stringify({
    Data: { value: { ItemId: 990342, IconPathReference: { ReferenceType: 1004, Key: "t9pd_upper" } } },
  }));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [
      { Key: "t9pd_lower", Path: lower, Ext: ".png" },
      { Key: "t9pd_upper", Path: upper, Ext: ".png" },
    ] } } },
  }));
  write(parent, lower, icon);
  if (!existsSync(join(parent, upper))) {
    t.skip("case-sensitive volume");
    return;
  }
  // One copy into the install directory succeeds; a second one would fail.
  const installed = await failPackageCopy(t, targetDir, "fixture parent case copy", () =>
    run("install_mod", cwd, parent, parent),
  );
  assert.equal(installed.details.ok, true, output(installed));
  assert.deepEqual(readdirSync(join(targetDir, "Resources", "Texture", "Item")), ["t9pd_icon"]);
  assert.deepEqual(readFileSync(join(targetDir, lower)), icon);
});

installTest("a failed package icon copy restores the icons installed before the update", async (t) => {
  const { cwd, parent, targetDir } = installFixture(t);
  const icons = [
    { key: "t9rc_icon_a", id: 990311, row: "Resources/Texture/Item/t9rc_icon_a",
      old: Buffer.from("installed icon a"), next: Buffer.from("updated icon a") },
    { key: "t9rc_icon_b", id: 990312, row: "Resources/Texture/Item/t9rc_icon_b",
      old: Buffer.from("installed icon b"), next: Buffer.from("updated icon b") },
  ];
  for (const { key, id, row, old } of icons) {
    write(parent, join(config, "Game", "Item", id + ".txt"), JSON.stringify({
      Data: { value: { ItemId: id, IconPathReference: { ReferenceType: 1004, Key: key } } },
    }));
    // Only the package-root copy exists, so each icon ships beside the project.
    write(parent, row, old);
  }
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004:
      icons.map(({ key, row }) => ({ Key: key, Path: row, Ext: ".png" })) } } },
  }));
  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  assert.equal(first.details.targetDir, targetDir);
  for (const { row, old } of icons) assert.deepEqual(readFileSync(join(targetDir, row)), old);
  const priorInstall = treeSnapshot(targetDir);
  const record = readFileSync(join(parent, installRecord));

  // The update replaces the project and both icons; the second icon's copy fails.
  const revised = roomText.replace("下一班", "末班");
  write(parent, room, revised);
  for (const { row, next } of icons) write(parent, row, next);
  const failed = await failPackageCopy(t, targetDir, "fixture package copy failure", () =>
    run("install_mod", cwd, parent, parent),
  );
  assert.equal(failed.details.ok, false, output(failed));
  assert.equal(failed.details.reason, "COPY_FAILED", output(failed));
  assert.equal(failed.details.targetDir, undefined);
  assert.match(output(failed), /^FAIL:.*fixture package copy failure/m);
  // The installed project, icons and ownership stay as the failed update found them.
  assert.deepEqual(treeSnapshot(targetDir), priorInstall);
  assert.deepEqual(readFileSync(join(parent, installRecord)), record);
  assert.deepEqual(readdirSync(targetDir).sort(), [project, "Resources"].sort());

  // Without the fault the same update writes the new project and both icons.
  const updated = await run("install_mod", cwd, parent, parent);
  assert.equal(updated.details.ok, true, output(updated));
  assert.equal(updated.details.targetDir, targetDir);
  assert.equal(readFileSync(join(targetDir, room), "utf8"), revised);
  for (const { row, next } of icons) assert.deepEqual(readFileSync(join(targetDir, row)), next);
});

installTest("install_mod keeps the player's own package icon in an occupied folder", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const key = "t9ad_icon";
  const rowPath = "Resources/Texture/Item/" + key;
  const icon = Buffer.from("icon the author ships");
  const playerIcon = Buffer.from("icon the player replaced");
  write(parent, join(config, "Game", "Item", "990321.txt"), JSON.stringify({
    Data: { value: { ItemId: 990321, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [{ Key: key, Path: rowPath, Ext: ".png" }] } } },
  }));
  write(parent, rowPath, icon);
  // The player installed this project by hand and replaced the icon beside it.
  const authorMetadata = { name: "night_train", description: "manual project" };
  write(parent, installRecord, JSON.stringify(authorMetadata));
  write(targetDir, "local-notes.txt", "keep beside the project");
  cpSync(join(parent, project), join(targetDir, project), { recursive: true });
  write(targetDir, rowPath, playerIcon);
  const priorInstall = treeSnapshot(targetDir);
  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.deepEqual(treeSnapshot(targetDir), priorInstall);
  assert.deepEqual(readFileSync(join(targetDir + "_pimod", rowPath)), icon);
  assert.deepEqual(readInstallRecord(parent), { ...authorMetadata, installedDir: "night_train_pimod", installRoot });
});

installTest("switching games selects a free directory under the new root", async (t) => {
  const { cwd, parent, gameDir, targetDir } = installFixture(t);
  const newGameDir = join(cwd, "new-library", "steamapps", "common", "Depersonalization");
  cpSync(gameDir, newGameDir, { recursive: true });
  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  const oldInstall = treeSnapshot(targetDir);

  const newTarget = join(newGameDir, relative(gameDir, targetDir));
  write(newTarget, "local-notes.txt", "installed by another mod");
  cpSync(join(parent, project), join(newTarget, project), { recursive: true });
  write(newTarget, room, roomText.replace("下一班", "别的"));
  const unrelatedInstall = treeSnapshot(newTarget);
  write(cwd, ".gamer-agent.local.json", JSON.stringify({ gameDir: newGameDir }));

  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.equal(result.details.targetDir, newTarget + "_pimod");
  assert.deepEqual(treeSnapshot(newTarget), unrelatedInstall);
  assert.deepEqual(treeSnapshot(targetDir), oldInstall);
  assert.equal(readInstallRecord(parent).installRoot, dirname(newTarget));
});

installTest("a failed project promotion restores the previous installed project", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  const oldMetadata = readFileSync(join(targetDir, project, "Project.rtmeta"));
  write(targetDir, "local-notes.txt", "keep beside the project");
  write(installRoot, join("another_mod", "neighbor.txt"), "another installed mod");
  write(parent, room, roomText.replace("下一班", "末班"));
  write(parent, join(project, "Project.rtmeta"), Buffer.from([1, 2, 3]));

  const record = readFileSync(join(parent, installRecord));
  const failed = await failRename(t, join(targetDir, project), "fixture promotion failure", () =>
    run("install_mod", cwd, parent, parent),
  );

  assert.equal(failed.details.ok, false, output(failed));
  assert.equal(failed.details.reason, "COPY_FAILED", output(failed));
  assert.equal(failed.details.targetDir, undefined);
  assert.match(output(failed), /^FAIL:.*fixture promotion failure/m);
  assert.equal(readFileSync(join(targetDir, room), "utf8"), roomText);
  assert.deepEqual(readFileSync(join(targetDir, project, "Project.rtmeta")), oldMetadata);
  assert.equal(readFileSync(join(targetDir, "local-notes.txt"), "utf8"), "keep beside the project");
  assert.equal(readFileSync(join(installRoot, "another_mod", "neighbor.txt"), "utf8"), "another installed mod");
  assert.deepEqual(readdirSync(targetDir).sort(), [project, "local-notes.txt"].sort());
  assert.deepEqual(readdirSync(dirname(installRoot)).sort(), ["ExtraUGCProject", "Game"]);
  assert.deepEqual(readFileSync(join(parent, installRecord)), record);
});

installTest("a failed ownership record write rolls back a first install", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  write(installRoot, join("another_mod", "neighbor.txt"), "another installed mod");
  const original = treeSnapshot(parent);
  const failed = await failRename(t, join(parent, installRecord), "fixture ownership record failure", () =>
    run("install_mod", cwd, parent, parent),
  );

  assert.equal(failed.details.ok, false, output(failed));
  assert.equal(failed.details.targetDir, undefined);
  assert.match(output(failed), /^FAIL:.*fixture ownership record failure/m);
  assert.deepEqual(treeSnapshot(parent), original);
  assert.equal(existsSync(targetDir), false);
  assert.deepEqual(readdirSync(installRoot), ["another_mod"]);
  assert.equal(readFileSync(join(installRoot, "another_mod", "neighbor.txt"), "utf8"), "another installed mod");
});

test("install_mod requires a real Project_Depersonal directory in the bound parent", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t, { populate: false });
  const missing = await run("install_mod", cwd, parent, parent);
  assert.equal(missing.details.reason, "INVALID_PROJECT", output(missing));
  assert.match(output(missing), /^FAIL:.*Project_Depersonal/m);
  assert.deepEqual(readdirSync(parent), []);

  write(parent, project, "ordinary file");
  const file = await run("install_mod", cwd, parent, parent);
  assert.equal(file.details.reason, "INVALID_PROJECT", output(file));
  assert.match(output(file), /^FAIL:.*Project_Depersonal/m);
  assert.equal(file.details.targetDir, undefined);
  assert.deepEqual(readdirSync(parent), [project]);
  assert.equal(readFileSync(join(parent, project), "utf8"), "ordinary file");
  assert.equal(existsSync(installRoot), false);
});

test("installation requires the exact workspace session binding and refuses path traversal", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t);
  const external = join(cwd, "unbound");
  mkdirSync(external);
  await assert.rejects(() => run("install_mod", cwd, parent), /MOD_DIRECTORY_REQUIRED:/);
  await assert.rejects(() => run("install_mod", cwd, external, external), /INVALID_MOD_DIR:/);
  await assert.rejects(() => run("install_mod", cwd, parent, resolve(cwd, "other")), /MOD_WRITE_DENIED:/);
  await assert.rejects(
    () => run("install_mod", cwd, "your_mods/night_train/../../unbound", parent),
    /INVALID_MOD_DIR:/,
  );
  await assert.rejects(() => run("install_mod", cwd, "", parent), /INVALID_MOD_DIR:/);
  await assert.rejects(() => run("install_mod", cwd, parent, parent, true), /HELPER_READ_ONLY:/);
  assert.equal(existsSync(installRoot), false);
  assert.equal(existsSync(join(parent, ".delivery")), false);
  assert.deepEqual(readdirSync(external), []);
});

installTest("concurrent calls install the same project without leaving staging copies", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const results = await Promise.all([run("install_mod", cwd, parent, parent), run("install_mod", cwd, parent, parent)]);
  for (const result of results) {
    assert.equal(result.details.ok, true, output(result));
    assert.equal(result.details.targetDir, targetDir);
  }
  assert.equal(readFileSync(join(targetDir, room), "utf8"), roomText);
  assert.deepEqual(readdirSync(installRoot), ["night_train"]);
  assert.deepEqual(readdirSync(targetDir), [project]);
  assert.deepEqual(readdirSync(parent).sort(), [installRecord, project].sort());
});

installTest("installation refuses a linked source or project asset and leaves an old delivery link alone", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const outside = join(cwd, "outside");
  mkdirSync(outside);
  write(outside, "sentinel.txt", "outside project");
  const alias = join(cwd, "your_mods", "alias");
  const assetLink = join(parent, project, "Assets", ".preview");
  const deliveryLink = join(parent, ".delivery");
  const dirLink = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(parent, alias, dirLink);
  await assert.rejects(() => run("install_mod", cwd, alias, alias), /INVALID_MOD_DIR:/);
  symlinkSync(outside, assetLink, dirLink);
  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, false);
  assert.match(output(result), /^FAIL:.*link.*Assets\/\.preview/im);
  assert.equal(existsSync(installRoot), false);
  rmSync(assetLink);
  assert.equal(existsSync(join(parent, ".delivery")), false);
  symlinkSync(outside, deliveryLink, dirLink);
  const installed = await run("install_mod", cwd, parent, parent);
  assert.equal(installed.details.ok, true, output(installed));
  assert.equal(installed.details.targetDir, targetDir);
  assert.deepEqual(readdirSync(targetDir), [project]);
  assert.equal(lstatSync(deliveryLink).isSymbolicLink(), true);
  assert.deepEqual(readdirSync(outside), ["sentinel.txt"]);
  assert.equal(readFileSync(join(outside, "sentinel.txt"), "utf8"), "outside project");
});

test("a linked your_mods parent cannot redirect project lookup to a different tree", async (t) => {
  const { cwd, parent, installRoot } = installFixture(t);
  const current = dirname(parent);
  const moved = join(cwd, "other_tree");
  renameSync(current, moved);
  symlinkSync(moved, current, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(() => run("install_mod", cwd, parent, parent), /INVALID_MOD_DIR:/);
  assert.equal(existsSync(join(moved, "night_train", ".delivery")), false);
  assert.equal(existsSync(installRoot), false);
});

installTest("installation refuses a linked destination and leaves its target intact", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  const outside = join(cwd, "outside");
  write(outside, "sentinel.txt", "outside project");
  mkdirSync(installRoot, { recursive: true });
  symlinkSync(outside, targetDir, process.platform === "win32" ? "junction" : "dir");

  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.targetDir, targetDir + "_pimod", output(first));
  write(parent, installRecord, JSON.stringify({ installRoot, installedDir: "night_train" }));
  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.equal(result.details.reason, "TARGET_INVALID", output(result));
  assert.match(output(result), /^FAIL:.*(?:link|real directory)/im);
  assert.equal(lstatSync(targetDir).isSymbolicLink(), true);
  assert.deepEqual(readdirSync(outside), ["sentinel.txt"]);
  assert.equal(readFileSync(join(outside, "sentinel.txt"), "utf8"), "outside project");
});

installTest("recorded installation keeps the selected suffix across edits, deletion and name reuse", async t => {
  const { cwd, parent, targetDir, installRoot } = installFixture(t);
  const install = () => run("install_mod", cwd, parent, parent);
  mkdirSync(targetDir, { recursive: true });
  write(installRoot, "night_train_pimod", "occupied file");
  write(targetDir + "_pimod1", "notes.txt", "other project");
  const chosen = targetDir + "_pimod2";
  assert.equal((await install()).details.targetDir, chosen);
  assert.deepEqual(readdirSync(targetDir), []);
  assert.equal(readInstallRecord(parent).installedDir, basename(chosen));
  rmSync(targetDir, { recursive: true });
  write(chosen, room, "manual edit");
  assert.equal((await install()).details.targetDir, chosen);
  assert.equal(readFileSync(join(chosen, room), "utf8"), roomText);
  rmSync(chosen, { recursive: true });
  assert.equal((await install()).details.targetDir, chosen);
  assert.equal(existsSync(targetDir), false);
  assert.equal(readFileSync(targetDir + "_pimod", "utf8"), "occupied file");
  assert.equal(readFileSync(join(targetDir + "_pimod1", "notes.txt"), "utf8"), "other project");
});

installTest("untrusted install names cannot redirect an update to another folder", async t => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t);
  write(installRoot, join("other", room), "another project");
  write(targetDir, room, "manual");
  for (const installedDir of ["other", "../other", "night_train_pimod/../other", "3149119351", targetDir]) {
    write(parent, installRecord, JSON.stringify({ installRoot, installedDir, description: "keep" }));
    const result = await run("install_mod", cwd, parent, parent);
    assert.equal(result.details.ok, true, output(result));
    assert.ok(result.details.targetDir.startsWith(targetDir + "_pimod"));
    assert.equal(readInstallRecord(parent).description, "keep");
    assert.equal(readFileSync(join(installRoot, "other", room), "utf8"), "another project");
    assert.equal(readFileSync(join(targetDir, room), "utf8"), "manual");
  }
});

installTest("a racing directory creation reserves the original candidate for its creator", async t => {
  const { cwd, parent, targetDir } = installFixture(t);
  const original = fs.mkdirSync;
  let raced = false;
  const mock = t.mock.method(fs, "mkdirSync", (path, options) => {
    if (!raced && path === targetDir) {
      raced = true;
      original(path);
      writeFileSync(join(path, "other.txt"), "occupied");
    }
    return original(path, options);
  });
  syncBuiltinESMExports();
  try {
    const result = await run("install_mod", cwd, parent, parent);
    assert.equal(result.details.targetDir, targetDir + "_pimod", output(result));
    assert.deepEqual(readdirSync(targetDir), ["other.txt"]);
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});

installTest("a single validation reads the staged room once even with a package icon", async t => {
  const { cwd, parent, targetDir } = installFixture(t);
  const key = "test_icon", path = "Resources/Texture/Item/" + key;
  write(parent, join(config, "Game/Item/990321.txt"), JSON.stringify({
    Data: { value: { ItemId: 990321, IconPathReference: { ReferenceType: 1004, Key: key } } },
  }));
  write(parent, join(config, "InternalConfigure.txt"), encodeRegistry({
    ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [{ Key: key, Path: path, Ext: ".png" }] } } },
  }));
  write(parent, path, "icon");
  const original = fs.promises.readFile;
  const reads = [];
  const mock = t.mock.method(fs.promises, "readFile", (file, ...args) => {
    if (typeof file === "string" && file.endsWith(sep + room)) reads.push(file);
    return original(file, ...args);
  });
  syncBuiltinESMExports();
  try {
    const result = await run("install_mod", cwd, parent, parent);
    assert.equal(result.details.ok, true, output(result));
    assert.equal(reads.length, 1, reads.join("\n"));
    assert.ok(!reads[0].startsWith(parent + sep));
    assert.equal(readFileSync(join(targetDir, path), "utf8"), "icon");
    const outside = join(cwd, "personal-icon");
    writeFileSync(outside, "player data");
    rmSync(join(targetDir, path));
    try {
      symlinkSync(outside, join(targetDir, path), "file");
    } catch (error) {
      if (error.code === "EPERM") return;
      throw error;
    }
    const blocked = await run("install_mod", cwd, parent, parent);
    assert.equal(blocked.details.ok, false, output(blocked));
    assert.equal(readFileSync(outside, "utf8"), "player data");
    assert.ok(lstatSync(join(targetDir, path)).isSymbolicLink());
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});

installTest("a numeric mod folder cannot replace a bundled project", async (t) => {
  const { cwd, parent, installRoot, targetDir } = installFixture(t, { modName: "3149119351" });
  const bundled = "bundled room";
  write(targetDir, room, bundled);

  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.targetDir, targetDir + "_pimod", output(result));
  assert.equal(readFileSync(join(targetDir, room), "utf8"), bundled);
  assert.deepEqual(readdirSync(installRoot).sort(), ["3149119351", "3149119351_pimod"]);
});

const streamingAssets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
function auditInteractions(root) {
  const script = fileURLToPath(new URL("../tools/audit-module-endings.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  return JSON.parse(run.stdout).unresolved;
}

test("world-gate evidence separates a misspelled action gate from calls to the same title", (t) => {
  const { parent } = fixture(t, { populate: false });
  const root = join(parent, config, "GameModules");
  const gate = { __type: "RecordCheck", Type: 1, WorldKey: "powre" };
  const save = { __type: "GamePlayEvent.Record.SaveRecordOption", RecordType: 1, WorldKey: "power" };
  const tag = (title, checks, opts) => ({ Tag: 14, TipTitle: title, Config: {
    __type: "GamePlayTag.TouchTriggerConfig", Localization_ButtonName: { InputText: title },
    TagChecks: checks, Opts: opts,
  } });
  const call = (target, title = "open") => ({ __type: "GamePlayEvent.Event.ActiveTagRunOption", Key: title, Target_Role: target });
  const to = { TargetNodeKey: "gate" };
  const parser = (opts, editor = []) => ({ __type: "GamePlayEvent.TextParserOption", OptLines: opts, List: [{ Opts: editor }] });
  const scene = (key, tags) => ({ Room: { value: { RoomKey: key } }, Design: { value: {
    name: "same name", components: [{ __type: "MOD_Data_Node", Key: key, EventData: { Tags: { Tags: tags } } }],
  } } });
  const put = (name, key, tags) => write(root, join(name, "Room", key + ".txt"), JSON.stringify(scene(key, tags)));
  const action = tag("open", [gate], [save]);
  const second = structuredClone(action);
  second.Config.UseNormalLocOnLocked = true;
  put("Station", "gate", [action, second, tag("automatic", [], [parser([call(null)])])]);
  put("Station", "switch", [tag("open", [], [call(to), call(to, "Open"), call({ ...to, IsHero: true }),
    call({ ...to, IsUseTriggerElement: true }), parser([], [call(to)])])]);
  put("Other", "gate", [tag("other", [], [call(to)])]);
  const gates = auditInteractions(root);
  assert.equal(gates.length, 2);
  assert.ok(gates.every(g => g.key === "powre" && g.resolution === "noCandidateSource" && g.interaction.use === "action"));
  const [first, duplicate] = gates.map(g => g.interaction);
  assert.deepEqual(first.directCalls.map(c => c.room), ["gate", "switch"]);
  assert.equal(first.normalEntryWhenRecordAbsent, "hidden");
  assert.deepEqual(duplicate.directCalls, []);
  assert.equal(duplicate.normalEntryWhenRecordAbsent, "dependsOnOtherChecks");
  action.Config.TagChecks[0].WorldKey = "power";
  put("Station", "gate", [action]);
  assert.deepEqual(auditInteractions(root), []);
});

test("original clock shop and winery gates respond to changed clues, transfers and script calls",
  { skip: !streamingAssets && "set DEPERSONALIZATION_STREAMING_ASSETS to a verified installation" }, (t) => {
    const { parent } = fixture(t, { populate: false });
    const root = join(parent, config, "GameModules");
    const module = "KASENDELADEHEISEJIANIANHUA";
    const paths = ["ModuleForm", "Room/KASENDELAJIUJIE", "Room/JIUANWAIJING", "Room/TONGDAO_QUWANGDEXIAJITANA"];
    const [form, street, winery, passage] = paths.map(p => {
      const data = readFileSync(join(streamingAssets, "GameModules", module, p + ".txt"), "utf8");
      write(root, join(module, p + ".txt"), data);
      return parseEs3(data);
    });
    const save = (i, data) => {
      const text = JSON.stringify(data).replace(/"(?:[^"\\]|\\[\s\S])*"/g, token => quoteEs3String(JSON.parse(token)));
      write(root, join(module, paths[i] + ".txt"), text);
    };
    const clock = street.Design.value.children[0].children[7].children[0].components[1].EventData.Tags.Tags;
    const freight = winery.Design.value.children[0].children[5].components[1].EventData.Tags.Tags;
    const back = passage.Design.value.children[0].children[0].components[1].EventData.Tags.Tags[0];
    const clues = ["奇特的装置", "哈里森的委托完成"];
    function scan() {
      const results = auditInteractions(root);
      const selected = [clock[2], clock[3], back].map((tag, i) => {
        const file = module + "/" + paths[i === 2 ? 3 : 1] + ".txt";
        const result = results.find(r => r.file === file && r.key === tag.Config.TagChecks[0].CustomWorldKey &&
          r.path.endsWith("Tags[" + [2, 3, 0][i] + "].Config"));
        assert.equal(result?.resolution, "noCandidateSource");
        return result.interaction;
      });
      return selected;
    }
    const [a, b, door] = scan();
    assert.deepEqual([a, b].map(h => [h.use, h.consumers[0].clue, h.consumers[0].button]),
      clues.map(c => ["clueHint", c, "查看店铺"]));
    assert.deepEqual(a.consumers[0].checks[0].Checks.map(branch => branch.map(c => c.ClueKey)), clues.map(c => [c]));
    assert.equal(door.use, "roomTransfer");
    assert.equal(door.outgoing[0].targetNodeRoom, "酒厂外景");
    assert.equal(door.incoming.length, 3);
    assert.ok(door.incoming.every(edge => edge.fromNodeKey === "酒厂外_货运室的门" && edge.targetNodeRoom === "通道_去往地下祭坛A"));
    assert.deepEqual(door.directCalls, []);

    // Remove registration for the first hint and invert the check on the second.
    form.ModuleRecord.value.ChaptClueConfigs = form.ModuleRecord.value.ChaptClueConfigs.filter(c => c.ClueKey !== clues[0]);
    clock[1].Config.TagChecks[0].Checks[1][0].Type = 1;
    save(0, form);
    save(1, street);
    // Leave the fallback room intact but change the node in one executable branch.
    const lines = freight[1].Config.Opts[0].OptLines;
    lines[1].Target_Node.TargetNodeKey = "other landing";
    lines.push({ __type: "GamePlayEvent.Event.ActiveTagRunOption,Assembly-CSharp", Key: back.TipTitle,
      Target_Role: { TargetNodeKey: "祭坛通道A_回到酒厂" } });
    save(2, winery);
    const [unregistered, inverted, called] = scan();
    assert.equal(unregistered.use, "unclassified");
    assert.equal(inverted.use, "unclassified");
    assert.equal(called.incoming.length, 2);
    assert.deepEqual(called.directCalls.map(c => c.room), ["酒厂外景"]);

    // An arrival point can still exist after the return action is deleted.
    back.Config.Opts = [];
    save(3, passage);
    const landingOnly = scan()[2];
    assert.equal(landingOnly.use, "unclassified");
    assert.equal(landingOnly.outgoing, undefined);
    assert.equal(landingOnly.incoming.length, 2);

    // A sibling behind the same gate, or an editor-only action, cannot supply evidence.
    clock[1].Config.TagChecks[0].Checks[1][0].Type = 0;
    clock[1].Config.TagChecks[0].Checks[1].push(clock[3].Config.TagChecks[0]);
    save(1, street);
    assert.equal(scan()[1].use, "unclassified");
    clock[1].Config.TagChecks[0].Checks[1].pop();
    clock[1].Config.Opts[0].OptLines = [];
    save(1, street);
    assert.equal(scan()[1].use, "unclassified");
  });
test("read-only validation accepts non-strict ES3 room data", async t => {
  const { cwd, parent } = fixture(t);
  assert.throws(() => JSON.parse(roomText), SyntaxError);
  assert.equal(parseEs3(roomText).Room.value.RoomKey, "WaitingRoom");
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, true, output(result));
  assert.equal(readFileSync(join(parent, room), "utf8"), roomText);
});

function sampleParent(candidates) {
  // Only an absent sample may fall back. Broken projects must reach validate_mod.
  return candidates.find(path => lstatSync(path, { throwIfNoEntry: false }));
}

test("bundled editor projects take precedence even when incomplete", t => {
  const { cwd, parent } = fixture(t);
  const local = join(cwd, "local");
  assert.equal(sampleParent([local]), undefined);
  assert.equal(sampleParent([local, parent]), parent);
  mkdirSync(local);
  assert.equal(sampleParent([local, parent]), local);
});

for (const sample of ["ExtraUGCProject/3149119351", "ExtraUGCProject/3098816861", "DLCUGCProject/MDJX"]) {
  test(`bundled editor projects pass read-only validation: ${sample}`, {
    skip: !streamingAssets && "set DEPERSONALIZATION_STREAMING_ASSETS to a verified installation",
  }, async t => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const { gameDir } = liveGame(streamingAssets);
    const candidates = [join(streamingAssets, sample)];
    const workshop = workshopPath(gameDir, appIdFor(readModRepoConfig(cwd)));
    if (workshop && sample.startsWith("ExtraUGCProject/")) candidates.push(join(workshop, basename(sample)));
    const parent = sampleParent(candidates);
    if (!parent) return t.skip("Sample not installed at " + candidates.join(" or "));
    t.diagnostic(parent);
    const result = await validateInstallation(cwd, parent);
    assert.equal(result.details.ok, true, `${parent}\n${output(result)}`);
    if (sample === "ExtraUGCProject/3149119351") {
      const realRoom = join(parent, config, "GameModules", "GUIJIANMIZONG", "Room", "CHUANSUOJICANGNEI.txt");
      assert.ok(parseEs3(readFileSync(realRoom, "utf8")));
    }
  });
}

// Every slot the action table registers is checked, not just the ones a real
// project happens to use. This sweep builds one typed row per slot-owning type,
// puts one wrong element in every slot field, and reads the table itself: a field
// that stops being checked, a slot with no reader name, or a new field added
// without a test fails here.
test("every registered ordinary action slot is checked at its own field", async (t) => {
  const { cwd, parent } = fixture(t);
  const { eventActionFields, actionSlotReaders, readerSchemas } =
    await import("../.pi/lib/native-element-types.ts");
  const check = { __type: "RecordCheck,Assembly-CSharp", Type: 1 };
  const design = { name: "Root" };
  const expected = [];
  let index = 0;
  for (const [type, fields] of eventActionFields) {
    const slots = fields.filter((entry) => entry[3] === 1);
    if (slots.length === 0) continue;
    const row = { __type: type + ",Assembly-CSharp" };
    for (const [field, , list] of slots) row[field] = list ? [check] : check;
    const key = "Case" + index++;
    design[key] = row;
    for (const [field, , list] of slots) {
      expected.push({
        path: "Design.value." + key + "." + field + (list ? "[0]" : ""),
        reader: actionSlotReaders.get(type) ?? readerSchemas.get(type).method,
      });
    }
  }
  // 94 slots over 63 types: the count is fixed by the build, so a new entry must
  // arrive with its reader and its place here.
  assert.equal(expected.length, 94);
  write(parent, room, JSON.stringify({ Room: { value: { RoomKey: "WaitingRoom" } }, Design: { value: design } }));
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  const typeErrors = result.details.errors.filter((error) =>
    error.includes("is a BaseBranchCheck type, not the expected GamePlayEvent.BaseOption"));
  assert.equal(typeErrors.length, expected.length, output(result));
  for (const { path, reader } of expected) {
    const hit = typeErrors.find((error) => error.includes(": " + path + ": "));
    assert.ok(hit, path + " is not reported: " + output(result));
    assert.ok(hit.includes("(" + reader + ")"), path + " names " + reader + ": " + hit);
  }
});
