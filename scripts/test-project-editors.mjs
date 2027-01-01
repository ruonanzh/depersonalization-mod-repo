import test from "node:test";
import assert from "node:assert/strict";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { projectSheets } from "../.pi/lib/project-fields.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
const wrap = (type, value) => ({ __type: type + ",Assembly-CSharp", value });
const loc = (InputText) => ({ InputText, TarKey: "" });
const voice = { ModuleName: "序章", DubbingForm: [{ Content: "你好" }] };
test("travel permissions distinguish the module feature from leaving a room", () => {
  const mod = profileBook("module").field("IsTransferMapOn"),
    room = profileBook("room").field("IsActiveTransferMap");
  assert.equal(mod.name, "启用地图快速旅行功能");
  assert.match(mod.help, /传送地点/);
  assert.equal(room.name, "允许从这里快速旅行");
  assert.match(room.help, /从这里|从这个房间/);
  assert.match(room.help, /剧情/);
});
test("the module previews the transfer registry and the map room owns its editing controls", () => {
  const module = profileBook("module"), room = profileBook("room");
  assert.equal(module.field("TransferMap").readOnly, true);
  assert.equal(module.fields.some(f => f.short.startsWith("TransferMap.") && !f.readOnly), false);
  assert.equal(module.field("IsTransferMapOn").control, "toggle");
  assert.equal(module.field("Map.BigMapKey").control, "reference");
  assert.equal(room.field("IsRoot").control, "toggle");
  assert.equal(room.field("ParentKey").control, "reference");
  assert.equal(room.field("Nodes[].NodeReference.Key").control, "reference");
});
test("scene references use the display name or the exact registered key, including Mod and DLC", () => {
  const book = profileBook("room");
  const catalog = book.candidates(
    {
      base: {
        values: {
          music: [["A Peaceful Time", ""]],
          sceneBattle: [["古宅_亚弗戈蒙", ""]],
        },
      },
      MDJX: { values: { music: [["梦的解析master", ""]] } },
    },
    {
      sceneBattle: [
        ["custom", "新大厅"],
        ["room_2", ""],
      ],
    },
  );
  assert.deepEqual(
    catalog.options("music").map((r) => r[1]),
    ["梦的解析master", "A Peaceful Time"],
  );
  assert.deepEqual(
    catalog.options("sceneBattle").map((r) => r[1]),
    ["新大厅", "room_2", "古宅_亚弗戈蒙"],
  );
});
test("module type, rule stages and new effect resources have controls", () => {
  const m = profileBook("module"),
    fx = profileBook("magic");
  assert.equal(m.field("Type")?.control, "enum");
  assert.equal(
    m.field("MeshMap.RuleModuleStageTriggers[].TriggerActionCost")?.control,
    "integer",
  );
  assert.equal(fx.types.spellFx?.resource, 10001);
  assert.equal(
    profileBook("mythical_item").field("ProjectionIcon")?.readOnly,
    true,
  );
});
test("module shops expose stock and preserve their events", () => {
  const book = profileBook("module");
  assert.equal(book.field("Shop[].ShopItemData[].ItemId")?.lookup, "item");
  const raw = JSON.stringify({
    Module: wrap("ModuleConfig", {
      ModuleKey: "abc",
      Shop: [
        {
          ShopKey: "s",
          OpenOpt: [{ unknown: 9 }],
          ShopItemData: [{ ItemId: 2, Count: 1, Price: 4 }],
        },
      ],
    }),
  });
  const m = projectDefinition("module").open(raw);
  m.data.Data.value.Shop[0].ShopItemData[0].Count = 3;
  assert.equal(m.encode(), raw.replace('"Count":1', '"Count":3'));
});
test("magic shows and combat response rules have typed controls", () => {
  assert.equal(
    profileBook("magic").field("EffectShow.Duration")?.control,
    "decimal",
  );
  const magic = profileBook("magic");
  assert.ok(magic.field("EffectShow.EffectShows[].FxPath"));
  assert.equal(
    magic.newEntry("EffectShow.EffectShows", "MOD.PlaySoundData", {
      character: { __type: "MOD.MagicData,Project.Scripts.Runtime" },
    }).__type,
    "MOD.PlaySoundData,Project.Scripts.Runtime",
  );
  for (const kind of ["battle_skill", "monster_battle_skill"])
    assert.ok(profileBook(kind).field("AttackEffectType"));
});
test("scene references use the shared lookup and keep distinct sources", () => {
  const b = profileBook("room");
  assert.equal(b.types.person?.page, "Charator");
  assert.equal(b.types.item?.page, "Item");
  assert.equal(b.types.sceneImage?.resource, 1021);
  assert.equal(b.types.sceneTemplate?.page, "SceneTemplate");
  const index = b.candidates(
    {
      base: { values: { person: [[42, "base"]] } },
      MDJX: { values: { person: [[42, "dlc"]] } },
    },
    { person: [[42, "mine"]] },
  );
  assert.equal(index.options("person").length, 1);
  assert.deepEqual(
    index.matches("person", 42).map((x) => x.source),
    ["base", "MDJX", "Mod"],
  );
});
const fixtures = [
  [
    "speaker",
    { Data: wrap("SpeakerConfigData", { RoleName: "A" }) },
    "RoleName",
    "B",
  ],
  [
    "extra_anim",
    { Data: wrap("CustomSpriteConfigData", { AnimSpeed: 3 }) },
    "AnimSpeed",
    2,
  ],
  [
    "registry",
    {
      ResourceReferenceConfigure: wrap("ResourceReferenceConfigure", {
        ResourceMap: { 1001: [{ Key: "A" }] },
      }),
    },
    "ResourceMap.1001.0.Key",
    "B",
  ],
  [
    "voice",
    { Data: wrap("VoiceDubbingForm", voice) },
    "DubbingForm.0.Content",
    "新台词",
  ],
  [
    "voice_list",
    {
      VoiceDubbingForm: wrap(
        "System.Collections.Generic.List`1[[VoiceDubbingForm,Assembly-CSharp]]",
        [voice],
      ),
    },
    "Modules.0.DubbingForm.0.Content",
    "新台词",
  ],
  [
    "module",
    {
      Module: wrap("ModuleConfig", {
        IntroduceConfig: { Localization_Name: loc("A") },
      }),
      ModuleRecord: { value: { other: 3 } },
    },
    "IntroduceConfig.Localization_Name.InputText",
    "B",
  ],
  [
    "test",
    { Data: wrap("RTE_TestConfig", { BornRoom: { Branch: 1 } }) },
    "BornRoom.Branch",
    2,
  ],
  ...["Text", "Map", "TransferMap"].map((t) => [
    "room",
    {
      Room: wrap("BaseRoomConfig", {
        __type:
          t + (t === "TransferMap" ? "" : "Room") + "Config,Assembly-CSharp",
        RoomKey: "A",
        Localization_RoomName: loc("A"),
      }),
      Design: {
        value: {
          children: [
            {
              components: [
                t === "Text"
                  ? {
                      __type:
                        "GamePlayEvent.ShowNarratorOption,Assembly-CSharp",
                      Localization_Des: loc("A"),
                    }
                  : {
                      __type: "MOD_Data_" + t + "Node,Assembly-CSharp",
                      UseCustomPoint: true,
                      TarUIPos: { x: 3 },
                    },
              ],
            },
          ],
        },
      },
    },
    t === "Text" ? "Lines.0.slot.InputText" : "Nodes.0.TarUIPos.x",
    t === "Text" ? "B" : 7,
  ]),
];
for (const [id, root, path, value] of fixtures)
  test(id + " / " + (root.Room?.value.__type || path), () => {
    const d = projectDefinition(id),
      source = JSON.stringify({ ...root, hidden: 123 }).replace(
        "123",
        "9007199254740993",
      ),
      model = d.open(source);
    assert.equal(model.encode(), source);
    const keys = path.split("."),
      last = keys.pop(),
      row = keys.reduce((x, k) => x[k], model.data.Data.value);
    row[last] = value;
    const next = model.encode();
    assert.ok(next.includes("9007199254740993"));
    assert.ok(next.includes(JSON.stringify(value)));
    const fields = profileBook(id);
    assert.ok(
      fields.field("Data.value." + path.replace(/\.(0)\./g, "[$1]."))?.control,
    );
    assert.equal(
      d.textChanges(d.open(source).data, d.open(next).data).length,
      last === "InputText" ? 1 : 0,
    );
    if (typeof value === "number") {
      row[last] = "bad";
      assert.throws(() => model.encode());
    }
  });
for (const type of ["MeshRoomConfig", "VisualRoomConfig"])
  test(type + " opens in the room editor and edits only the selected native data", () => {
    const source = JSON.stringify({
      Room: wrap("BaseRoomConfig", { __type: type + ",Project.Scripts.Runtime", RoomKey: "Park", ModuleKey: "Test",
        Position: { x: 3, y: 4 }, CameraSize: 2.74 }),
      Design: { value: { children: [{ components: [{ __type: "MOD_Data_Node,Assembly-CSharp",
        _ES3Ref: "9200239640033445655", EventData: { Triggers: [{ Type: 3, ConfigFuncs: [] }] } }] }] } },
    });
    const editor = projectDefinition("room");
    const model = editor.open(source);
    assert.equal(model.encode(), source);
    const after = JSON.parse(source);
    if (type === "MeshRoomConfig")
      after.Room.value.Position.x = model.scene.Room.value.Position.x = -6;
    else
      after.Room.value.CameraSize = model.scene.Room.value.CameraSize = 3;
    const encoded = model.encode();
    assert.deepEqual(JSON.parse(encoded), after);
    assert.equal(editor.open(encoded, true).encode(), encoded);
  });
test("wrong types never get a map form", () => {
  assert.throws(() =>
    projectDefinition("room").open(
      JSON.stringify({
        Room: { value: { __type: "UnknownRoomConfig,Assembly-CSharp" } },
      }),
    ),
  );
  assert.ok(projectSheets.room.paths.includes("GameModules/*/Room/*.txt"));
  const source = JSON.stringify({
    Room: {
      value: { __type: "BattleRoomConfig,Assembly-CSharp", RoomKey: "B" },
    },
  });
  const d = projectDefinition("room");
  assert.equal(d.open(source).scene.Room.value.RoomKey, "B");
  assert.equal(d.open(source, true).encode(), source);
  assert.throws(() => d.open("{}", true));
});

test("Transfer edits a paired switch and enter action, never a targeted spawn or a conditional route", () => {
  const enter = {
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    Target_Role: { IsHero: true },
    RoomKey: "A",
  };
  const sw = {
    __type: "GamePlayEvent.Transfer.SwitchRoomIndexOption,Assembly-CSharp",
    RoomKey: "A",
    Index: 2,
  };
  const node = {
    __type: "MOD_Data_TransferMapNode,Assembly-CSharp",
    EnterRoomOpt: { ...enter },
    OptionsDatas: [{ EType: 3, Checks: [], Options: [sw, enter] }],
    ExtraDesList: [{ Des: loc("提示") }],
  };
  const data = {
    Room: { value: { __type: "TransferMapConfig,Assembly-CSharp" } },
    Design: {
      value: {
        components: [
          { __type: "Transform", localPosition: { x: 1, y: 2 } },
          node,
        ],
      },
    },
  };
  const def = projectDefinition("room"),
    open = () => def.open(JSON.stringify(data)),
    doc = open(),
    view = doc.data.Data.value.Nodes[0];
  view.EnterRoomOpt.RoomKey = "B";
  assert.equal(doc.encode().match(/"RoomKey":"B"/g)?.length, 3);
  view.Position.x = 9;
  view.ExtraDesList[0].Des.InputText = "新";
  assert.equal(
    JSON.parse(doc.encode()).Design.value.components[0].localPosition.x,
    9,
  );
  assert.equal(def.textChanges(open().data, doc.data).length, 1);
  enter.Target_Node = { TargetNodeKey: "入口" };
  assert.equal(open().data.Data.value.Nodes[0].EnterRoomOpt, undefined);
  delete enter.Target_Node;
  node.OptionsDatas[0].Checks = [{}];
  assert.equal(open().data.Data.value.Nodes[0].EnterRoomOpt, undefined);
});
test("registry uses legacy lists only without active map, and empty categories can be added", () => {
  const def = projectDefinition("registry"),
    legacy = [{ Key: "旧" }];
  for (const map of [{}, { 1001: [] }]) {
    const src = JSON.stringify({
      ResourceReferenceConfigure: wrap("ResourceReferenceConfigure", {
        ResourceMap: map,
        HeadIconResUnitDatas: legacy,
      }),
    });
    const doc = def.open(src),
      v = doc.data.Data.value;
    if (map[1001]) {
      assert.equal(v.HeadIconResUnitDatas, undefined);
      v.ResourceMap[1023] = [{ Key: "帧" }];
      assert.match(doc.encode(), /帧/);
    } else {
      v.HeadIconResUnitDatas[0].Key = "新";
      assert.match(doc.encode(), /新/);
    }
  }
});

test("append a numeric category using the original ES3 dictionary notation", () => {
  const d = projectDefinition("registry");
  const src = JSON.stringify({
    ResourceReferenceConfigure: wrap("ResourceReferenceConfigure", {
      ResourceMap: { 1001: [] },
    }),
  }).replace('"1001"', "1001");
  const doc = d.open(src);
  doc.data.Data.value.ResourceMap[1023] = [];
  assert.match(doc.encode(), / 1023: /);
  assert.deepEqual(d.open(doc.encode()).data.Data.value.ResourceMap[1023], []);
});

test("MDJX transfer with an event-only destination keeps the unused direct target empty", () => {
  const entry = {
    __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    Target_Role: { IsHero: true },
    RoomKey: "A",
    Target_Node: { TargetNodeKey: "门口" },
  };
  const node = {
    __type: "MOD_Data_TransferMapNode,Assembly-CSharp",
    EnterRoomOpt: { RoomKey: null },
    OptionsDatas: [{ EType: 3, Checks: [], Options: [entry] }],
  };
  const doc = projectDefinition("room").open(
    JSON.stringify({
      Room: { value: { __type: "TransferMapConfig,Assembly-CSharp" } },
      Design: { value: { components: [node] } },
    }),
  );
  const n = doc.data.Data.value.Nodes[0];
  n.EnterRoomOpt.RoomKey = "B";
  n.EnterRoomOpt.TargetNodeKey = "车站";
  const saved = JSON.parse(doc.encode()).Design.value.components[0];
  assert.equal(saved.EnterRoomOpt.RoomKey, null);
  assert.equal(saved.OptionsDatas[0].Options[0].RoomKey, "B");
  assert.equal(
    saved.OptionsDatas[0].Options[0].Target_Node.TargetNodeKey,
    "车站",
  );
});
