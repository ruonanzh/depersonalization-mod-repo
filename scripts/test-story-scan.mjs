import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, copyFileSync, existsSync } from "node:fs";
import { encodePng } from "../.pi/vendor/unity-preview/dist/reader.cjs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { configRoot } from "../.pi/lib/mod-index.ts";
import { taskUses } from "../.pi/lib/task-uses.ts";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url);
const extension = await jiti.import(join(root, ".pi/extensions/dp-apply-fields.ts"));
let actions;
extension.default({
  registerCommand(name, options) {
    actions = options.editorActions;
  },
});

test("A generated command is indexed only at its playable TextParser step", () => {
  const op = {
    __type: "GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp",
    taskList: [{ ChainKey: "梦", NodeKey: "线索", TaskDataType: 0 }],
  };
  const step = {
    __type: "GamePlayEvent.OptionsToCommandLine,Assembly-CSharp",
    Options: { ConfigBaseOpts: [op] },
    TextParser: { OptLines: [op] },
  };
  assert.deepEqual(
    taskUses({ Opts: [step] }).map((v) => v.path),
    ["Opts[0].TextParser.OptLines[0]"],
  );
});

test("area map candidates include the module's incoming interactions, without story payloads or cached copies", async t => {
  const modRoot = mkdtempSync(join(tmpdir(), "dp-map-links-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  function put(module, key, type, components = []) {
    const file = join(modRoot, configRoot, "GameModules", module, "Room", key + ".txt");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({
      Room: { value: { RoomKey: key, ModuleKey: module, __type: type + ",Assembly-CSharp" } },
      Design: { value: { children: [{ components }] } },
    }));
    return file;
  }
  const filePath = put("A", "城区", "MapRoomConfig");
  const enter = { __type: "GamePlayEvent.Transfer.EnterRoomOption,Project.Scripts.Runtime", RoomKey: "城区" };
  const door = { Key: "门", EventData: { Tags: { Tags: [{ Config: {
    Localization_ButtonName: { InputText: "离开学校" },
    Opts: [{ SuccessOpts: [enter], FailOpts: [{ __type: "GamePlayEvent.OptionsToCommandLine,Assembly-CSharp",
      Options: [{ ...enter, RoomKey: "旧城" }], TextParser: { OptLines: [enter] } }] }],
  } }] } } };
  put("A", "校门", "ExploreRoomConfig", [door]);
  put("B", "校门", "ExploreRoomConfig", [door]);
  const load = async filePath => (await actions.get_candidates.run({ modRoot, filePath })).rows;
  const linked = (await load(filePath)).filter(r => r.travel);
  assert.deepEqual(linked.map(r => r.module), ["A"]);
  assert.deepEqual(linked[0].travel, [{ key: "城区", title: "离开学校" }]);
  assert.ok((await load(join(modRoot, configRoot, "Game/Item/1.txt"))).every(r => !r.travel));
});

test("Task links open transfer hints on the room node and keep independent module checks", () => {
  const Checks = [{ __type: "GamePlayEvent.TaskChainCheck,Assembly-CSharp", TaskChainKey: "线索" }];
  const ExtraDesList = [{ Checks }];
  const room = {
    Room: { value: { __type: "TransferMapConfig,Assembly-CSharp", RoomKey: "适用性地图" } },
    Design: { value: { components: [{ __type: "MOD_Data_TransferMapNode,Assembly-CSharp", Key: "诊所", ExtraDesList }] } },
  };
  const module = { Module: { value: {
    TransferMap: { List: [{ MapDataKey: "适用性地图", NodeList: [{ NodeKey: "诊所", ExtraDesList }] }] },
    MeshMap: { ActionCostTriggerEvents: [{ Checks }] },
  } } };
  assert.deepEqual([...taskUses(room), ...taskUses(module)].map(u => u.path), [
    "Design.value.components[0].ExtraDesList[0].Checks[0]",
    "Module.value.MeshMap.ActionCostTriggerEvents[0].Checks[0]",
  ]);
});

test("Flow, task and animation links agree on the scene owner even when Trans_Nodes precedes it", async t => {
  const modRoot = mkdtempSync(join(tmpdir(), "dp-story-links-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const module = join(modRoot, configRoot, "GameModules", "M");
  mkdirSync(join(module, "Room"), { recursive: true });
  const owner = { _ES3Ref: "837430509658369550", name: "灯", components: [
    { __type: "MOD_Data_Node,Project.Scripts.Runtime", _ES3Ref: "3337710943528191765", goID: "837430509658369550",
      EventData: { Triggers: [{ Type: 3, ConfigFuncs: [
        { __type: "GamePlayEvent.Record.SaveTaskChainOption,Project.Scripts.Runtime", taskList: [{ ChainKey: "点灯" }] },
        { __type: "GamePlayEvent.TimeLine.ShowFXToNodeOption", UseFrameEffect: true, EffectName: "火焰" },
      ] }] } },
  ] };
  const source = { components: [{ __type: "MOD_Data_Node", Trans_Nodes: [owner] }] };
  writeFileSync(join(module, "Room", "Hall.txt"), JSON.stringify({
    Room: { value: { RoomKey: "大厅", ModuleKey: "M" } },
    Design: { value: { children: [source, owner] } },
  }));
  const { events } = await actions.get_story_flow.run({ modRoot });
  const path = "Design.value.children[1].components[0].EventData.Triggers[0].ConfigFuncs[0]";
  assert.deepEqual(events.flatMap(e => e.uses.map(u => u.path)), [path]);
  const { uses } = await actions.get_candidates.run({ modRoot, filePath: join(module, "ModuleForm.txt") });
  assert.deepEqual(uses.map(u => u.path), [path]);
  const { rows } = await actions.get_candidates.run({ modRoot, filePath: join(modRoot, configRoot, "Game/ExtraAnim/Fire.txt") });
  assert.deepEqual(rows.find(r => r.table === "Room").extraUses.map(u => u.name), ["火焰"]);
});

test("The read action indexes the tailor shop without a game directory or a session", async () => {
  const action = actions.get_story_flow;
  assert.equal(action?.mode, "read");
  const result = await action.run({ modRoot: join(root, "reference/old_tailor_shop") });
  assert.deepEqual(result.unreadable, []);
  const [room] = result.rooms;
  assert.equal(room.room, "TailorShop");
  assert.equal(room.start, true);
  const interactions = result.events.filter((e) => e.row.group === "Tags.Tags");
  assert.equal(interactions.length, 5);
  assert.equal(interactions.find((e) => e.title === "把银顶针还给她").owner, "老太太");
  const basket = interactions.find((e) => e.title === "翻找针线篮");
  assert.equal(basket.file, configRoot + "GameModules/OldTailorShop/Room/TailorShop.txt");
  assert.match(basket.row.root, /\.EventData\.Tags\.Tags\[0\]\.Config$/);
  assert.equal(basket.row.r.Opts[0].Dialogs.length, 3);
});

test("Scan preserves the owning module, branch, distinct task paths and non-room events", async (t) => {
  const modRoot = mkdtempSync(join(tmpdir(), "dp-story-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  function put(rel, data) {
    const file = join(modRoot, configRoot, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  }
  const op = {
    __type: "GamePlayEvent.Record.SaveTaskChainOption, Assembly-CSharp",
    taskList: [{ ChainKey: "寻找", NodeKey: "线索", TaskDataType: 0 }],
  };
  const chain = { ChainKey: "寻找", Nodes: [{ NodeKey: "线索" }] };
  for (const [dir, module] of [
    ["A", "旧梦"],
    ["B", "新梦"],
  ]) {
    put("GameModules/" + dir + "/ModuleForm.txt", {
      Module: { value: { ModuleKey: module, IntroduceConfig: { BeforeStartConfig: { ConfigOpts: [op] } } } },
      ModuleRecord: { value: { TaskChainConfigs: [chain] } },
    });
    put("GameModules/" + dir + "/Room/corridor_txt", {
      Room: {
        value: { __type: "MeshRoomConfig", RoomKey: "走廊", ModuleKey: module, ArtBranchConfig: [{ BranchId: 0 }, { BranchId: 2 }] },
      },
      Design: {
        value: {
          components: [{ __type: "MapRoomDesignRoot", BranchDatas: [{ Index: 2, Node: { _ES3Ref: "32" } }] }],
          children: [
            {
              components: [
                { __type: "UnityEngine.Transform, UnityEngine.CoreModule", _ES3Ref: "32" },
                { __type: "MOD_Data_Door, Assembly-CSharp", SelfKey: "入口", TargetKey: "出口" },
                {
                  __type: "MOD_Data_Node, Assembly-CSharp",
                  EventData: {
                    Search: { SearchTags: [{ Localization_ButtonName: { InputText: "搜柜子" }, Opts: [op, op] }] },
                    Triggers: [{ Type: 3, ConfigFuncs: [op] }],
                  },
                },
              ],
            },
          ],
        },
      },
    });
  }
  put("Game/Buff/100.txt", {
    Data: {
      value: {
        Name: { InputText: "察觉" },
        Events: [{ Funcs: [{ __type: "MOD.Buff_ConvertToGameOption, Assembly-CSharp", Opts: [op] }] }],
      },
    },
  });
  put("GameModules/A/Room/bad.txt", "{");
  const result = await actions.get_story_flow.run({ modRoot });
  assert.equal(result.unreadable.length, 1);
  assert.deepEqual(
    result.rooms.map((r) => r.module),
    ["旧梦", "新梦"],
  );
  assert.equal(result.rooms[0].doors[0].TargetKey, "出口");
  assert.deepEqual(result.rooms[0].branches, [0, 2]);
  assert.equal(result.chains[1].path, "ModuleRecord.value.TaskChainConfigs[0]");
  assert.equal(result.chains[1].module, "新梦");
  const matches = result.events.filter((e) => e.module === "新梦");
  assert.equal(matches.find((e) => e.row.steps === "ConfigOpts").uses.length, 1);
  assert.equal(matches.find((e) => e.row.group === "Triggers").uses.length, 1);
  const search = matches.find((e) => e.title === "搜柜子");
  assert.equal(search.branch, 2);
  assert.deepEqual(
    search.uses.map((use) => use.path),
    [0, 1].map((i) => search.row.root + ".Opts[" + i + "]"),
  );
  assert.equal(result.events.find((e) => e.file.endsWith("/100.txt")).uses[0].path, "Data.value.Events[0].Funcs[0].Opts[0]");
});

test("On-demand preview reads the room's own picture without creating a Mod Page or a preview file", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "dp-story-preview-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  const modRoot = join(cwd, "your_mods", "sample");
  const file = configRoot + "GameModules/M/Room/Book.txt";
  const png = Buffer.from(encodePng({ width: 1, height: 1, data: Uint8Array.of(192, 55, 30, 255) }));
  for (const [path, data] of [
    [
      file,
      {
        Room: {
          value: {
            __type: "TextRoomConfig,Assembly-CSharp",
            RoomKey: "书房",
            ModuleKey: "M",
            ResTrigger: { DefaultRoomCover: { Key: "book", ReferenceType: 1013 } },
          },
        },
      },
    ],
    [
      configRoot + "InternalConfigure.txt",
      {
        ResourceReferenceConfigure: {
          value: {
            ResourceMap: {
              1013: [{ Key: "book", Path: "Resources/Texture/book", Ext: ".png" }],
            },
          },
        },
      },
    ],
    ["Project_Depersonal/Assets/Resources/Texture/book.png", png],
  ]) {
    mkdirSync(dirname(join(modRoot, path)), { recursive: true });
    writeFileSync(join(modRoot, path), Buffer.isBuffer(data) ? data : JSON.stringify(data));
  }
  const action = actions.get_story_picture;
  assert.equal(action?.mode, "read");
  const read = (file) => action.run({ cwd, modRoot, params: { file, branch: 0 } });
  assert.equal(await read("../another/" + file), null);
  assert.equal(await read(configRoot + "InternalConfigure.txt"), null);
  assert.deepEqual(await read(file), { mime: "image/png", data: png.toString("base64") });
  const gate = configRoot + "GameModules/M/Room/Gate.txt";
  const sprite = active => ({name:"Gate",active,components:[
    {__type:"Transform",localPosition:{x:0,y:0,z:0},localRotation:{x:0,y:0,z:0,w:1},localScale:{x:1,y:1,z:1}},
    {__type:"UnityEngine.SpriteRenderer",size:{x:1,y:1}},
    {Config:{SpriteTexture:{Key:"gate",ReferenceType:1021}}},
  ]});
  writeFileSync(join(modRoot,configRoot,"InternalConfigure.txt"),JSON.stringify({
    ResourceReferenceConfigure:{value:{ResourceMap:{1021:[{Key:"gate",Path:"Resources/Texture/book",Ext:".png"}]}}},
  }));
  const room = {
    Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"Gate",ModuleKey:"M"}},
    Design:{value:{name:"Design",active:false}},
    Art:{value:{name:"Art",active:false,children:[sprite(false),sprite(true)]}},
  };
  const preview = () => { writeFileSync(join(modRoot,gate),JSON.stringify(room)); return read(gate); };
  assert.ok((await preview())?.data);
  room.Art.value.children.pop();
  assert.equal(await preview(),null);
  room.Design.value.active = true;
  room.Art.value.children.push(sprite(true));
  assert.equal(await preview(),null);
  assert.equal(existsSync(join(modRoot, ".preview")), false);
});
