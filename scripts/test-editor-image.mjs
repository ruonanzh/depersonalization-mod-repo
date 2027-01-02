import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ModIndex } from "../.pi/lib/mod-index.ts";
import { createRequire } from "node:module";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(
  join(
    process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"),
    "package.json",
  ),
);
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const extension = await jiti.import(
  join(root, ".pi/extensions/dp-apply-fields.ts"),
);
let preview, readImage, pictureAction, sceneAnimation;
extension.default({
  registerCommand(name, options) {
    if (name === "dp-apply-fields") {
      readImage = options.editorActions.get_image;
      pictureAction = options.editorActions.preview_picture;
      sceneAnimation = options.editorActions.scene_animation;
    }
    if (name === "dp-apply-fields")
      preview = (req) =>
        options.editorActions.get_image
          .run({ ...req, params: req.reference })
          .then((result) =>
            result?.data ? Buffer.from(result.data, "base64") : undefined,
          );
  },
});
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-image-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modRoot = join(cwd, "your_mods", "test");
  mkdirSync(modRoot, { recursive: true });
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  return {
    cwd,
    modRoot,
    read: (type, key) =>
      preview({ cwd, modRoot, reference: JSON.stringify({ type, key }) }),
  };
}
test("mod previews respect skill icon switches and distinguish identical IDs across tables", () => {
  const index = new ModIndex();
  const ref = (Key, ReferenceType = 1006) => ({ Key, ReferenceType });
  const icon = (table, row) => {
    index.record(table, "7.txt", { Id: 7, ...row });
    return index.rows.at(-1).icon?.key;
  };
  icon("BattleSkill", { ActionType: 1 });
  assert.equal(index.rows.at(-1).actionIcon, 1);
  const skill = {
    UseCustomIcon: true,
    BattleSkillIconReference: ref("custom"),
    CustomSkillElementIconReference: ref("element"),
  };
  assert.equal(icon("BattleSkill", skill), "custom");
  assert.equal(
    icon("BattleSkill", { ...skill, UseCustomIcon: false }),
    undefined,
  );
  assert.equal(
    icon("MonsterBattleSkill", {
      ...skill,
      MonsterSkillIconReference: ref("enemy"),
    }),
    "enemy",
  );
  assert.equal(
    icon("MonsterBattleSkill", {
      ...skill,
      MonsterSkillIconReference: ref(""),
    }),
    undefined,
  );
  assert.equal(
    icon("MonsterBattleSkill", { ...skill, MonsterSkillIconReference: null }),
    "custom",
  );
  assert.equal(
    icon("Magic", { SpritePathReference: ref("spell", 1008) }),
    "spell",
  );
  assert.equal(
    icon("RoleModel", {
      HeadIcons: [{ Type: 0, IconResference: ref("portrait", 1001) }],
      AnimationList: [
        { Key: "idle", SpriteDatas: [{ AnimSprite: ref("idle", 1018) }] },
      ],
    }),
    "idle",
  );
  assert.equal(
    icon("RoleModel", {
      HeadIcons: [{ Type: 0, IconResference: ref("portrait", 1001) }],
    }),
    "portrait",
  );
});
test("static pictures are limited to their own record and use concrete nested indices", () => {
  const code =
    readFileSync(join(root, "editors/shared/art.js"), "utf8") + "\nsheetArt";
  const rules = {
    field: () => ({ control: "reference" }),
    target: () => ({ kind: "test" }),
    types: { test: { resource: 1006 } },
  };
  function check(id, path, data = {}, owner = {}, key = "shared") {
    const ctx = {
      sheetDefinition: { id },
      doc: { Data: { value: data } },
      project: { matches: () => [] },
      canApply: false,
      writable: true,
      esc: String,
      gameTypeName: (t) => t?.split(",")[0],
    };
    return runInNewContext(code, ctx).slot(path, rules, owner, key);
  }
  for (const [id, paths] of Object.entries({
    buff: ["IconPathReference"],
    mythical_item: ["IconReference", "ProjectionIconReference"],
    explore_skill: ["Sprite"],
    battle_skill: [
      "BattleSkillIconReference",
      "CustomSkillElementIconReference",
    ],
    monster_battle_skill: [
      "BattleSkillIconReference",
      "CustomSkillElementIconReference",
      "MonsterSkillIconReference",
    ],
    common_shop: ["RoleImgReference"],
  }))
    for (const p of paths)
      assert.ok(
        check(id, p + ".Key").includes('data-art-toggle="' + p + '.Key"'),
        id + p,
      );
  const make = () => ({ SpriteReference: { Key: "shared" } });
  const last = make(),
    v = {
      Config: { All: [{ Segments: [make()] }, { Segments: [make(), last] }] },
    };
  assert.ok(
    check(
      "text_module",
      "Config.All[].Segments[].SpriteReference.Key",
      v,
      last.SpriteReference,
    ).includes(
      'data-art-toggle="Config.All[1].Segments[1].SpriteReference.Key"',
    ),
  );
  const dialog = { SpriteReference: null };
  v.Config.All[1].InterludeOptions = [
    { Opts: [{ SucOpt: [{ Localization_Dialog: dialog }] }] },
  ];
  assert.ok(
    check(
      "text_module",
      "Config.All[].InterludeOptions[].Opts[].SucOpt[].Localization_Dialog.SpriteReference",
      v,
      dialog,
      null,
    ).includes(
      'data-art-toggle="Config.All[1].InterludeOptions[0].Opts[0].SucOpt[0].Localization_Dialog.SpriteReference.Key"',
    ),
  );
  for (const [id, path] of [
    ["room", "ResTrigger.DefaultRoomCover.Key"],
    ["role_model", "AnimationList[].SpriteDatas[].AnimSprite.Key"],
    ["extra_anim", "AnimationList[].ExtraAnims[].AnimSprite.Key"],
    ["battle_skill", "MonsterSkillIconReference.Key"],
    ["test", "Charators[].CharacterIconReference.Key"],
    ["registry", "ResourceMap.1004[].Key"],
  ])
    assert.doesNotMatch(
      check(id, path, { __type: "ExploreRoomConfig" }),
      /data-art-toggle/,
    );
});
test("picture actions identify fields and repeated rows, not the shared resource key", () => {
  const data = {
    Shop: ["A", "B"].map((ShopKey) => ({
      ShopKey,
      RoleImgReference: { Key: "same", ReferenceType: 1019 },
    })),
  };
  const ctx = {
    sheetDefinition: { id: "module" },
    doc: { Data: { value: data } },
    project: { matches: () => [] },
    canApply: false,
    writable: true,
    esc: String,
  };
  const art = runInNewContext(
    readFileSync(join(root, "editors/shared/art.js"), "utf8") + "\nsheetArt",
    ctx,
  );
  const rules = {
    field: () => ({ control: "reference" }),
    target: () => ({ kind: "shop" }),
    types: { shop: { resource: 1019 } },
  };
  const slot = (row) =>
    art.slot(
      "Shop[].RoleImgReference.Key",
      rules,
      row.RoleImgReference,
      "same",
    );
  const second = data.Shop[1];
  assert.ok(
    slot(second).includes('data-art-toggle="Shop[1].RoleImgReference.Key"'),
  );
  data.Shop.shift();
  assert.ok(
    slot(second).includes('data-art-toggle="Shop[0].RoleImgReference.Key"'),
  );
  assert.doesNotMatch(
    slot({ RoleImgReference: { Key: "same" } }),
    /data-art-toggle/,
  );
  assert.match(art.missing("Module", data, rules), /ModuleCoverReference/);
  ctx.writable = false;
  assert.doesNotMatch(slot(second), /data-art-toggle/);
});
test("only resolvable previews occupy space and local skills work offline", () => {
  const ctx = {
    sheetDefinition: { id: "character" },
    canApply: false,
    project: { matches: () => [] },
    projectRows: () => [],
    esc: String,
    index: { matches: () => [{ source: "base" }] },
  };
  const art = runInNewContext(
    readFileSync(join(root, "editors/shared/art.js"), "utf8") + "\nsheetArt",
    ctx,
  );
  const rules = {
    types: { skill: { page: "MonsterBattleSkill" } },
    field: () => ({ control: "reference" }),
    target: () => ({ kind: "skill" }),
  };
  const slot = () => art.slot("MonsterSkillList.Ids[]", rules, {}, 1);
  assert.equal(slot(), "");
  ctx.canApply = true;
  assert.match(slot(), /MonsterBattleSkill/);
  ctx.index.matches = () => [{ source: "Mod" }];
  ctx.projectRows = () => [{ icon: { key: "strike", type: 1006 } }];
  ctx.project.matches = () => [
    { extension: ".png", path: "Resources/Texture/Skill/strike" },
  ];
  ctx.canApply = false;
  assert.match(slot(), /Skill\/strike.png/);
  ctx.project.matches = () => [{ extension: ".png", path: "../strike" }];
  assert.equal(slot(), "");
  ctx.projectRows = () => [{ actionIcon: 2 }];
  ctx.canApply = true;
  assert.match(slot(), /"action":2/);
});
test("preview accepts image references only and stays optional without an installation", async (t) => {
  const { read, modRoot } = fixture(t);
  assert.equal(await read(1004, "icon_item_xiongzhen"), undefined);
  assert.equal(await read(1004, "../file.png"), undefined);
  assert.equal(await read(10002, "model"), undefined);
  assert.deepEqual(readdirSync(modRoot), []);
});
test("an animation queues its first frame, batches unseen game frames and reuses local and repeated images", async () => {
  const calls = [], local = [];
  const image = data => ({ mime: "image/png", encoding: "base64", data });
  const context = {
    sheetDefinition: { id: "role_model" }, project: {},
    query: async (action, refs) => {
      assert.equal(action, "get_image");
      calls.push(refs);
      const preview = r => image(JSON.parse(r).key);
      return Array.isArray(refs) ? refs.map(preview) : preview(refs);
    },
    request: async (_, { path }) => { local.push(path); return image(path); },
    Image: class { async decode() {} },
  };
  const load = runInNewContext(
    ["art", "clip-frames"].map(n => readFileSync(join(root, "editors/shared", n + ".js"), "utf8")).join("\n") +
      "\nloadFrames", context);
  const keys = ["one", "two", "local.png", "three", "two"];
  const ref = key => JSON.stringify({ type: 1018, key });
  async function run() {
    const thumbs = keys.map(key => ({
      dataset: key.endsWith(".png") ? { image: key } : { preview: ref(key) },
      isConnected: true, getAttribute() {}, replaceChildren(img) { this.img = img; },
      querySelector() { return this.img; },
    }));
    const images = await Promise.all(load(thumbs, keys.map(() => ({}))));
    assert.deepEqual(images.map(img => img.src.split(",")[1]), keys);
  }
  await run();
  await run();
  assert.deepEqual(structuredClone(calls), [ref("one"), [ref("two"), ref("three")]]);
  assert.deepEqual(local, ["local.png"]);
});

test("frame previews preserve pixels, pivots and missing slots across keys and atlas names", {
  skip: !process.env.DP_PREVIEW_GAME_DIR,
}, async t => {
  const { cwd, modRoot } = fixture(t);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir: process.env.DP_PREVIEW_GAME_DIR }));
  const animation = "Effect/FX/2D_PFX/FX/Electric/04/Sprites/04";
  const refs = [
    { type: 1018, key: "antiquecollector_Idle_1_300" },
    { animation, sprite: "04 1" }, { animation, sprite: "missing" }, { animation, sprite: "04 0" },
    { type: 1023, key: "ZHUIBULUSHANG_ZHUIBULUSHANG_追捕路上1" }, { animation: "../outside" },
  ].map(r => JSON.stringify(r));
  const get = params => readImage.run({ cwd, modRoot, params });
  const expected = await Promise.all(refs.map(get));
  assert.deepEqual(expected.map(Boolean), [true, true, false, true, true, false]);
  assert.notEqual(expected[1].data, expected[3].data);
  const actual = await get(refs);
  assert.equal(actual?.length, refs.length);
  assert.deepEqual(actual, expected);
});
test("scene animation reads one shipped configuration by effect name and stays optional offline", async t => {
  const { cwd, modRoot } = fixture(t);
  assert.equal(sceneAnimation?.mode, "read");
  const load = name => sceneAnimation.run({ cwd, modRoot, params: { name } });
  assert.equal(await load("Electric_01"), null);
  const gameDir = join(cwd, "Depersonalization.app");
  const mac = process.platform === "darwin";
  const data = join(gameDir, mac ? "Contents/Resources/Data" : "Depersonalization-Release_Data");
  const assets = join(data, "StreamingAssets");
  const dlc = join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config");
  for (const config of [assets, dlc]) mkdirSync(join(config, "Game/ExtraAnim"), { recursive: true });
  writeFileSync(join(gameDir, mac ? "Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  const put = (config, file, name) => {
    const value = { EffectName: name, AnimSpeed: 3, AnimationList: [
      { AnimName: "闪光", ExtraAnims: [{ ShowCount: 0.83, SpriteName: "01 0" }] },
    ] };
    writeFileSync(join(config, "Game/ExtraAnim", file), JSON.stringify({ Data: { value } }));
    return value;
  };
  const electric = put(assets, "Electric_01.txt", "Electric_01");
  const street = put(dlc, "JIEDAOSHANGUANG.txt", "街道闪光");
  assert.deepEqual(await load("Electric_01"), electric);
  assert.deepEqual(await load("街道闪光"), street);
  assert.equal(await load("JIEDAOSHANGUANG"), null);
  put(assets, "Electric_01.txt", "不同动画");
  assert.equal(await load("Electric_01"), null);
  assert.deepEqual(readdirSync(modRoot), []);
});
test(
  "the room texture worker returns base and MDJX icons without writing the mod",
  { skip: !process.env.DP_PREVIEW_GAME_DIR },
  async (t) => {
    const { read, cwd, modRoot } = fixture(t);
    writeFileSync(
      join(cwd, ".gamer-agent.local.json"),
      JSON.stringify({ gameDir: process.env.DP_PREVIEW_GAME_DIR }),
    );
    const details = async (ref) =>
      (await readImage.run({ cwd, modRoot, params: JSON.stringify(ref) }))
        ?.geometry;
    const actor = await details({ type: 1018, key: "luoli_idle" });
    assert.equal(actor?.rectWidth, 48);
    assert.equal(actor.ppu, 64);
    assert.ok(actor.offsetX > 0 && actor.width < actor.rectWidth);
    const lightning = await details({
      animation: "Effect/FX/2D_PFX/FX/Electric/01/Sprites/01",
      sprite: "01 0",
    });
    assert.equal(lightning.rectHeight, 169);
    assert.ok(lightning.offsetY > 0);
    const atlas = (name, path = "Effect/FX/2D_PFX/FX/Electric/01/Sprites/01") =>
      preview({
        cwd,
        modRoot,
        reference: JSON.stringify({ animation: path, sprite: name }),
      });
    const first = await atlas("01 0"),
      second = await atlas("01 1");
    assert.ok(first?.length && second?.length);
    assert.notDeepEqual(first, second);
    assert.equal(await atlas("missing"), undefined);
    assert.equal(await atlas("01 0", "../outside"), undefined);
    for (const interlude of [
      "UI/Textures/Icon/Interlude/YYSW/yysw_fengmian",
      "UI/Textures/Icon/Interlude/YYSW/yysw_senlin",
      "UI/Textures/Icon/Closeup/closeUp_newspaper_2",
      "UI/Textures/Icon/Interlude/../outside",
    ]) {
      const bytes = await preview({
        cwd,
        modRoot,
        reference: JSON.stringify({ interlude }),
      });
      assert.equal(
        bytes?.subarray(0, 8).toString("hex"),
        interlude.includes("..") ? undefined : "89504e470d0a1a0a",
        interlude,
      );
    }
    const linked = await preview({
      cwd,
      modRoot,
      reference: JSON.stringify({ source: "base", table: "Item", id: 100 }),
    });
    assert.deepEqual(linked, await read(1006, "icon_battleSkill_ouda"));
    const fromTable = (table, id, source = "base") =>
      preview({
        cwd,
        modRoot,
        reference: JSON.stringify({ source, table, id }),
      });
    for (const [table, id, source] of [
      ["Charator", 3],
      ["Prefab", "Model_Custom_000"],
      ["BattleSkill", 57],
      ["MonsterBattleSkill", 1],
      ["Magic", 1],
      ["RoleModel", "Model_NPC_014"],
      ["RoleModel", "死去的外卖员", "MDJX"],
      ["GlobalSkills", 101],
      ["ExploreInitiativeSkill", 1],
      ["MythicalItem", 42],
      ["GlobalRoleAttrs", 1],
      ["Buff", 2],
      ["BattleSkill", 458489002, "MDJX"],
      ["MonsterBattleSkill", 9008, "MDJX"],
    ]) {
      const bytes = await fromTable(table, id, source);
      assert.equal(
        bytes?.subarray(0, 8).toString("hex"),
        "89504e470d0a1a0a",
        table + " " + id,
      );
    }
    assert.equal(
      (await fromTable("BattleSkill", 2))?.subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
    );
    assert.equal(await fromTable("RoleModel", "../escape"), undefined);
    assert.equal(await fromTable("Magic", 999999999), undefined);
    for (const [type, key] of [
      [1002, "CG_amyEnd"],
      [1003, "closeUp_221B"],
      [1012, "avgMapPanel_nodeIcon_0"],
      [1013, "tms_amusementPark_guangchang"],
      [1020, "mapPanel_map_1"],
      [1019, "yaodian_role_1"],
      [1004, "icon_item_xiongzhen"],
      [1006, "icon_battleSkill_ouda"],
      [1004, "“洋菩萨”雕像"],
      [1001, "t-1-正常"],
      [1007, "侦察"], // MDJX JPEG
    ]) {
      const png = await read(type, key);
      assert.equal(
        png?.subarray(0, 8).toString("hex"),
        "89504e470d0a1a0a",
        key,
      );
    }
    assert.deepEqual(readdirSync(modRoot), []);
  },
);

test("static PNG preview fits aspect, preserves small art and pads with transparent pixels", async () => {
  assert.equal(pictureAction?.mode, "read");
  const previewPicture = pictureAction.run;
  const { readRgbaPng, writeRgbaPng } =
    await import("../.pi/lib/mod-asset-image.ts");
  const bytes = writeRgbaPng({
    width: 12,
    height: 6,
    rgba: Buffer.alloc(12 * 6 * 4, 255),
  });
  const image = bytes.toString("base64");
  for (const pixelate of [false, true]) {
    const result = await previewPicture({
      params: { image, width: 5, height: 5, pixelate },
    });
    const { width, height, rgba } = readRgbaPng(Buffer.from(result, "base64"));
    assert.deepEqual([width, height], [5, 5]);
    assert.equal(rgba[3], 0);
    assert.equal(rgba[5 * 4 + 3], 255);
    assert.equal(rgba.at(-1), 0);
  }
  const stripes = Buffer.alloc(8 * 8 * 4, 255);
  for (let i = 0; i < 64; i++) stripes[i * 4] = i * 3;
  const striped = writeRgbaPng({ width: 8, height: 8, rgba: stripes }).toString(
    "base64",
  );
  assert.equal(
    await previewPicture({
      params: { image: striped, width: 8, height: 8, pixelate: false },
    }),
    striped,
  );
  const pixels = await previewPicture({
    params: { image: striped, width: 8, height: 8, pixelate: true },
  });
  const processed = readRgbaPng(Buffer.from(pixels, "base64"));
  assert.notDeepEqual(processed.rgba, stripes);
  assert.equal(processed.rgba[0], processed.rgba[4]);
  const padded = await previewPicture({
    params: { image, width: 20, height: 20, pixelate: false },
  });
  const { rgba } = readRgbaPng(Buffer.from(padded, "base64"));
  assert.equal(rgba.filter((_, i) => i % 4 === 3 && rgba[i]).length, 72);
  await assert.rejects(
    previewPicture({
      params: { image, width: 1e9, height: 1e9, pixelate: true },
    }),
  );
});
