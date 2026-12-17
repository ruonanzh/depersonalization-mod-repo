import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../tools/list-character-art.mjs", import.meta.url));
const resources = fileURLToPath(new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/", import.meta.url));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64");

test("role page renders the configured idle animation and independent generation targets", async t => {
  const { write, record, registry } = fixture(t);
  const { writeRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
  for (const key of ["a","b"]) write("Texture/Idle/" + key + ".png", writeRgbaPng({width:2,height:2,rgba:Buffer.alloc(16,key==="a"?255:120)}));
  registry({1018:["a","b"].map(Key => ({ Key, Path:"Resources/Texture/Idle/"+Key, Ext:".png" }))});
  record("RoleModel","M","RoleModelData",{ModelName:"M",AnimSpeed:2,AnimationList:["idle","move","walk","attack","death"].map(Key => ({Key, SpriteDatas:(Key==="death"?["a"]:["a","b"]).map((Key,i)=>({AnimSprite:{ReferenceType:1018,Key}, ShowCount:i+2}))}))});
  const npc = record("Charator",10,"MOD.CharacterData",{CharacterId:10,RoleModeName:"M"});
  const { roleModelPage } = await import("../tools/role-model-page.mjs");
  const {html} = await roleModelPage(npc);
  assert.ok(html.includes('data-asset-prompt-for="roleModel.M.idleFrame"'));
  assert.doesNotMatch(html, /data-idle-size=/);
  assert.ok(html.includes('data-asset-prompt-for="roleModel.M.idle"'));
  assert.ok(html.includes('name="frameCount.roleModel.M.idle"'));
  assert.ok(html.includes('class="rm-frame rm-motion"><img alt="当前行走动画"'));
  assert.ok(html.includes('alt="当前通用移动动画"'));
  for (const label of ["行走", "奔跑"]) {
    assert.ok(html.includes(`<h2>${label}动画</h2>\n      <p>未配置${label}动画且未另行指定动作时，会使用通用移动动画。</p>`));
  }
  assert.ok(html.includes('class="rm-frame rm-model"'));
  assert.ok(html.includes('[data-approved-starting-frame] .rm-frame'));
  assert.doesNotMatch(html, /rm-motion">暂无动画预览/);
  assert.ok(html.includes('name="frameCount.roleModel.M.run" value="36"'));
  assert.ok(html.includes('name="frameDuration.roleModel.M.run" value="0.1"'));
  for (const k of ["attack","shoot","throw","brawl","magic","death"]) {
    assert.ok(html.includes(`data-asset-prompt-for="roleModel.M.${k}"`));
    assert.ok(!html.includes(`name="frameCount.roleModel.M.${k}"`));
    assert.ok(!html.includes(`name="frameDuration.roleModel.M.${k}"`));
  }
  assert.match(html,/alt="当前近战攻击动作"/);
  assert.match(html,/alt="当前倒地动作"/);
  assert.equal(html.match(/起始帧设计/g).length,1);
  assert.doesNotMatch(html, /data-first-frame-path/);
  const { updateIdlePage } = await import("../tools/role-idle-feedback.ts");
  const stage = (old,path) => updateIdlePage(old,{path,link:"review.html",thumbnail:png.toString("base64"),colors:[[1,2,3]]});
  const updated = updateIdlePage(stage(stage(html,"old.png"),"new.png"), {html});
  assert.equal(updated.match(/data-first-frame-path="new.png"/g).length,1);
  assert.equal(updated.match(/data-palette-path="new.gpl"/g).length,1);
  assert.doesNotMatch(updated,/old.png/);
  const apng=Buffer.from(html.match(/data:image\/png;base64,([^"]+)/g).find(x=>Buffer.from(x.split(",")[1],"base64").includes("acTL")).split(",")[1],"base64");
  assert.equal(apng.readUInt32BE(apng.indexOf("acTL")+4),2);
  for (const kind of ["idle", "move", "walk"]) {
    assert.ok(html.includes(`name="frameCount.roleModel.M.${kind}" value="18"`));
    assert.ok(html.includes(`name="frameDuration.roleModel.M.${kind}" value="0.1"`));
  }
  assert.match(html,/0\.25 秒/);
});

function read(file, ...args) {
  return JSON.parse(execFileSync(process.execPath, [cli, file, ...args], { encoding: "utf8" }));
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "dp-character-art-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "Project_Depersonal/Assets/Resources");
  function write(path, data) {
    const filename = join(root, path);
    mkdirSync(dirname(filename), { recursive: true });
    writeFileSync(filename, Buffer.isBuffer(data) ? data : JSON.stringify(data));
    return filename;
  }
  function record(table, id, type, data) {
    return write(`Config/Game/${table}/${id}.txt`, { Data: { value: { __type: `${type},Assembly-CSharp`, ...data } } });
  }
  function registry(ResourceMap) {
    write("Config/InternalConfigure.txt", { ResourceReferenceConfigure: { value: { ResourceMap } } });
  }
  return { write, record, registry };
}

test("reads the partner portrait and first idle frame from the current project", t => {
  const { write, record, registry } = fixture(t);
  const portrait = write("Texture/HeadIcon/partner.png", png);
  const alternate = write("Texture/HeadIcon/alternate.png", png);
  const idle = write("Texture/Charator/standing.png", png);
  registry({ 1001: [{ Key: "custommodel001_head", Path: "Resources/Texture/HeadIcon/partner", Ext: ".png" },
    { Key: "alternate", Path: "Resources/Texture/HeadIcon/alternate", Ext: ".png" }],
    1018: [{ Key: "standing", Path: "Resources/Texture/Charator/standing", Ext: ".png" }] });
  const partner = record("PartnerData", 937101, "PartnerData", { PartnerId: 937101, CharacterName: { InputText: "周汀" },
    HeadCoverIcon: { ReferenceType: 1001, Key: "custommodel001_head" }, RoleModeName: "Model_Custom_000",
    ModelPathReference: { ReferenceType: 10002, Key: "not-the-named-model" } });
  record("RoleModel", "Model_Custom_000", "RoleModelData", { ModelName: "Model_Custom_000",
    AnimationList: [{ Key: "walk", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "wrong" } }] },
      { Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "standing" } }] }] });

  const actual = read(partner, "--portrait", "alternate", "--portrait", "alternate", "--portrait", "missing");
  assert.deepEqual([actual.kind, actual.id, actual.name], ["partner", 937101, "周汀"]);
  assert.deepEqual([actual.portrait.key, actual.portrait.field, actual.portrait.source, actual.portrait.status, actual.portrait.previewFile],
    ["custommodel001_head", "HeadCoverIcon", "project", "available", portrait]);
  assert.deepEqual(actual.portraitOptions.map(({ key, previewFile }) => [key, previewFile]),
    [["custommodel001_head", portrait], ["alternate", alternate]]);
  assert.deepEqual([actual.model.key, actual.model.field, actual.model.source, actual.model.status, actual.model.idleFrame, actual.model.previewFile],
    ["Model_Custom_000", "RoleModeName", "project", "available", "standing", idle]);
});

test("unassigned NPCs list registered head icons without borrowing other resource types", t => {
  const { write, record, registry } = fixture(t);
  const image = write("Texture/HeadIcon/keeper.png", png);
  registry({ 1001: [{ Key: "head", Path: "Resources/Texture/HeadIcon/keeper", Ext: ".png" }],
    1004: [{ Key: "item", Path: "Resources/Texture/HeadIcon/keeper", Ext: ".png" }] });
  for (const ReferenceType of [0, 1001]) {
    const file = record("Charator", 3, "MOD.CharacterData", { CharacterId: 3, CharacterIconReference: { ReferenceType, Key: null } });
    const result = read(file, "--portrait", "head", "--portrait", "item", "--portrait", "head");
    assert.equal(result.portrait.status, "unconfigured");
    assert.deepEqual(result.portraitOptions.map(({ key, type, previewFile }) => [key, type, previewFile]), [["head", 1001, image]]);
  }
});

test("reports empty, unregistered, and registered but unpreviewable slots distinctly", t => {
  const { write, record, registry } = fixture(t);
  write("Prefabs/RoleModel/no_preview.rtprefab", Buffer.from([1, 2, 3]));
  registry({ 10002: [{ Key: "no_preview", Path: "Resources/Prefabs/RoleModel/no_preview", Ext: ".rtprefab" }] });
  const investigator = record("CharacterCreation", 2, "CharacterCreationData", { Index: 2, Name: "Shape 2",
    HeadIconReferenece: { ReferenceType: 1001, Key: "unknown" }, RoleModelReference: { ReferenceType: 10002, Key: "no_preview" } });
  const actual = read(investigator);
  assert.equal(actual.kind, "investigator");
  assert.equal(actual.portrait.status, "unresolved");
  assert.equal(actual.portrait.previewFile, null);
  assert.equal(actual.model.status, "unavailable");
  assert.equal(actual.model.source, "project");
  assert.equal(actual.model.field, "RoleModelReference");
  assert.equal(actual.model.previewFile, null);

  const npc = record("Charator", 3, "MOD.CharacterData", { CharacterId: 3, CharacterName: { InputText: "Keeper" },
    CharacterIconReference: { ReferenceType: 1001, Key: null } });
  const empty = read(npc);
  assert.equal(empty.portrait.status, "unconfigured");
  assert.equal(empty.model.status, "unconfigured");
});

test("distinguishes a matching room override from the profile and different role IDs", t => {
  const { write, record, registry } = fixture(t);
  const idle = write("Texture/Charator/room.png", png);
  registry({ 1018: [{ Key: "RoomIdle", Path: "Resources/Texture/Charator/room", Ext: ".png" }] });
  record("RoleModel", "RoomModel", "RoleModelData", { ModelName: "RoomModel",
    AnimationList: [{ Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "RoomIdle" } }] }] });
  function component(options) {
    return { __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 7, ...options };
  }
  const role = record("Charator", 7, "MOD.CharacterData", { CharacterId: 7, RoleModeName: "Default" });
  const room = write("Config/GameModules/Demo/Room/Store.txt", { Design: { value: { name: "Store", components: [], children: [
    { name: "Display", components: [component({ RoleKey: "curator", OverrideModelName: "RoomModel" })] },
    { name: "Partner", components: [component({ RoleKey: "other-table", IsPartner: true })] },
    { name: "Other", components: [component({ RoleConfigId: 8 })] },
    { name: "Hidden", components: [component({ RoleKey: "serialized", Model: { _ES3Ref: "999999999999999999" },
      OverrideModelName: "RoomModel", IsHideCreate: true })] },
  ] } } });
  const actual = read(role, "--room", room);
  assert.equal(actual.model.key, "Default");
  assert.deepEqual(actual.roomInstances.map(row => row.roleKey), ["curator", "serialized"]);
  assert.equal(actual.roomInstances[0].model.field, "OverrideModelName");
  assert.equal(actual.roomInstances[0].model.previewFile, idle);
  assert.equal(actual.roomInstances[1].model.status, "unavailable");
  assert.equal(actual.roomInstances[1].model.key, "999999999999999999");
  assert.equal(actual.roomInstances[1].hidden, true);
  assert.equal(actual.roomInstances[1].model.sourceFile, room);
});

test("resolves a project room override for an original character", t => {
  const { write, record, registry } = fixture(t);
  const idle = write("Texture/Charator/room.png", png);
  registry({ 1018: [{ Key: "RoomIdle", Path: "Resources/Texture/Charator/room", Ext: ".png" }] });
  record("RoleModel", "RoomModel", "RoleModelData", { ModelName: "RoomModel",
    AnimationList: [{ Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "RoomIdle" } }] }] });
  const original = write("../../StreamingAssets/Game/Charator/7.txt", { Data: { __type: "MOD.CharacterData,Assembly-CSharp",
    value: { CharacterId: 7, RoleModeName: "Default" } } });
  const room = write("Config/GameModules/Demo/Room/Store.txt", { Design: { value: { name: "Store", components: [
    { __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 7, RoleKey: "curator", OverrideModelName: "RoomModel" },
  ] } } });
  const actual = read(original, "--room", room);
  assert.equal(actual.model.key, "Default");
  assert.equal(actual.roomInstances[0].model.source, "project");
  assert.equal(actual.roomInstances[0].model.previewFile, idle);
});

test("an NPC follows ModelName, offers its legacy icon for migration and lists shared users", async t => {
  const { write, record, registry } = fixture(t);
  for (const key of ["old", "shared", "smile"]) write("Texture/HeadIcon/" + key + ".png", png);
  registry({ 1001: ["old", "shared", "smile"].map(Key => ({ Key, Path: "Resources/Texture/HeadIcon/" + Key, Ext: ".png" })) });
  const head = (Type, Key) => ({ Type, IconResference: { ReferenceType: 1001, Key } });
  record("RoleModel", "MIXED", "RoleModelData", { ModelName: "裁缝", HeadIcons: [head(2,"smile"), head(0,"shared")] });
  record("RoleModel", "Other", "RoleModelData", { ModelName: "Other", HeadIcons: [] });
  const file = record("Charator", 10, "MOD.CharacterData", { CharacterId: 10, CharacterName: { InputText: "<A>" },
    CharacterIconReference: { ReferenceType: 1001, Key: "old" }, RoleModeName: "裁缝", ModelPathReference: { Key: "Other" } });
  record("Charator", 11, "MOD.CharacterData", { CharacterId: 11, CharacterName: { InputText: "B" }, RoleModeName: "裁缝" });
  const result = read(file, "--model", "Other");
  assert.equal(result.portrait.key, "shared");
  assert.equal(result.legacyPortrait, "old");
  assert.deepEqual(result.portraitOptions.map(p => p.key), ["shared","old"]);
  assert.equal(result.modelOptions[0].expressions[0].image.key, "smile");
  assert.equal(result.modelOptions[1].portrait.status, "unconfigured");
  const { roleModelPage } = await import("../tools/role-model-page.mjs");
  const page = await roleModelPage(file, undefined, { models: ["Other"] });
  assert.ok(page.card.includes('name="npc.10.model"'));
  assert.match(page.card, /<option value="Other"[^>]*data-asset-preview=[^>]*data-head-preview=/);
  assert.doesNotMatch(page.card, /data-role-(?:revision|copy|private|icons)/);
  assert.match(page.html, /<main [^>]*data-role-id="10"/);
  assert.match(page.html, /href="index.modpage.html"/);
  assert.match(page.html, /保存头像时会自动为当前人物创建独立外观/);
  assert.doesNotMatch(page.html, /roleModel\.Other\.portrait|data-role-(?:revision|copy|usage)/);
  record("Charator", 10, "MOD.CharacterData", { CharacterId: 10, RoleModeName: "Other" });
  const regenerated = await roleModelPage(file, undefined, { models: ["裁缝"] });
  assert.match(regenerated.html, /name="roleModel\.Other\.portrait"/);
  assert.doesNotMatch(regenerated.html, /表情 2 · smile/);
  assert.ok(!page.card.includes('name="npc.10.portrait"'));
  assert.ok(page.html.includes('name="roleModel.' + encodeURIComponent("裁缝") + '.portrait"'));
  assert.match(page.html, /&lt;A&gt;、B/);
  assert.ok(!page.html.includes("<A>"));
  for (const [i, snapshot] of [page, regenerated].entries()) {
    const pickers = [...snapshot.html.matchAll(/<select data-role-picker[^>]*data-field-binding[^>]*>([\s\S]*?)<\/select>/g)];
    assert.equal(pickers.length, 1, "only the current model has a portrait editor");
    const [, options] = pickers[0];
    const empty = [...options.matchAll(/<option value=""[^>]*>未配置<\/option>/g)];
    assert.equal(empty.length, 1, "each default portrait can be cleared");
    assert.doesNotMatch(empty[0][0], /disabled/);
    assert.equal(empty[0][0].includes("selected"), i === 1, "only the empty model starts unconfigured");
    assert.match(options, /value="shared"/, "an existing portrait can be reselected");
  }
  assert.match(page.html, /表情 2 · smile/);
});

test("an original model has a visible portrait selector and only existing private copies appear in the overview", async t => {
  const { write, record } = fixture(t);
  const original = write("../../StreamingAssets/Game/RoleModel/A.txt", {
    Data: { value: { __type: "RoleModelData,Assembly-CSharp", ModelName: "A", Speaker: "Alice" } },
  });
  const game = join(dirname(original), "../..");
  const npc = record("Charator", 10, "MOD.CharacterData", { CharacterId: 10, RoleModeName: "A" });
  for (const name of ["NPC_10_2", "NPC_10_10", "NPC_100_2"])
    record("RoleModel", name, "RoleModelData", { ModelName: name });
  const { roleModelPage } = await import("../tools/role-model-page.mjs");
  const { html, card } = await roleModelPage(npc, game);
  assert.doesNotMatch(html, /<template|roleModel\.NPC_|游戏 · 只读/);
  assert.match(html, /<select data-role-picker[^>]*name="roleModel\.A\.portrait" data-field-binding>/);
  assert.match(html, /data-asset-field="roleModel\.A\.portrait"/);
  assert.match(html, /保存头像时会自动为当前人物创建独立外观/);
  assert.match(html, /语音　Alice/);
  assert.match(card, /value="NPC_10_2"/);
  assert.match(card, /value="NPC_10_10"/);
  assert.doesNotMatch(card, /value="NPC_10"|value="NPC_100_2"/);
});

test("a missing model never exposes a different model's portrait editor", async t => {
  const { record } = fixture(t);
  const npc = record("Charator", 10, "MOD.CharacterData", { CharacterId: 10, RoleModeName: "missing" });
  record("RoleModel", "B", "RoleModelData", { ModelName: "B" });
  const { roleModelPage } = await import("../tools/role-model-page.mjs");
  const { html, card } = await roleModelPage(npc, undefined, { models: ["B"] });
  assert.match(card, /value="B"/);
  assert.match(html, /无法读取当前外观/);
  assert.doesNotMatch(html, /data-role-picker|data-field-binding/);
});

function assertPng(asset) {
  assert.equal(asset.status, "available");
  assert.ok(readFileSync(asset.previewFile).subarray(0, 8).equals(png.subarray(0, 8)));
}

const game = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("extracts the original investigator and the Old Tailor Shop NPC model from Steam data", { skip: !game }, () => {
  const investigator = read(join(game, "Game/CharacterCreation/1.txt"), game);
  assert.equal(investigator.portrait.key, "custommodel000_head");
  assert.equal(investigator.model.key, "Model_Custom_000");
  for (const asset of [investigator.portrait, investigator.model]) {
    assert.equal(asset.source, "game");
    assertPng(asset);
  }
  const tailor = read(join(resources, "Game/Charator/900301.txt"), game,
    "--room", join(resources, "GameModules/OldTailorShop/Room/TailorShop.txt"), "--portrait", "icon_head_hailinna_default");
  assert.equal(tailor.name, "老太太");
  assert.equal(tailor.portrait.status, "unconfigured");
  assert.equal(tailor.portraitOptions[0].key, "icon_head_hailinna_default");
  assertPng(tailor.portraitOptions[0]);
  assert.equal(tailor.model.key, "Model_NPC_050");
  assertPng(tailor.model);
  assert.equal(tailor.roomInstances[0].model.field, "ModelRes");
  assert.equal(tailor.roomInstances[0].model.key, "Model_NPC_050");
  assertPng(tailor.roomInstances[0].model);
});

test("reads a battle candidate from an original record with an outer ES3 type", { skip: !game }, () => {
  const enemy = read(join(game, "Game/Charator/1.txt"), game);
  assert.equal(enemy.id, 1);
  assert.equal(enemy.portrait.key, "yog_head");
  assert.equal(enemy.model.key, "Model_NPC_000");
  for (const asset of [enemy.portrait, enemy.model]) {
    assert.equal(asset.source, "game");
    assertPng(asset);
  }
});

const beacon = process.env.DP_BEACON_CHARACTER_REFERENCE;
test("extracts the retained Beacon Night partner portrait and preserves the training dummy model key", { skip: !game || !beacon }, () => {
  const partner = read(join(beacon, "Game/PartnerData/937101.txt"), game);
  assert.equal(partner.name, "周汀");
  assert.equal(partner.portrait.key, "custommodel001_head");
  assert.equal(partner.portrait.source, "game");
  assertPng(partner.portrait);
  const dummy = read(join(beacon, "Game/Charator/937103.txt"), game);
  assert.equal(dummy.model.key, "Model_NPC_Chaos_003");
  assert.equal(dummy.model.field, "RoleModeName");
  assert.equal(dummy.portrait.status, "unconfigured");
  if (dummy.model.previewFile) assertPng(dummy.model);
  else assert.ok(["unresolved", "unavailable"].includes(dummy.model.status));
});

test("Beacon Night previews the exact Hailinna portrait before and after changing the reference", { skip: !game || !beacon }, t => {
  const key = "icon_head_hailinna_default";
  const original = read(join(game, "Game/Charator/502.txt"), game);
  const file = join(beacon, "Game/PartnerData/937101.txt");
  const before = read(file, game, "--portrait", key, "--portrait", key);
  assert.deepEqual(before.portraitOptions.map(option => option.key), ["custommodel001_head", key]);
  const candidate = before.portraitOptions[1];
  assert.equal(candidate.source, "game");
  assert.equal(candidate.type, before.portrait.type);
  for (const asset of [before.portrait, original.portrait, candidate]) assertPng(asset);

  const { write } = fixture(t);
  const source = readFileSync(file, "utf8");
  const changed = source.replace(/("HeadCoverIcon"\s*:\s*\{[^{}]*"Key"\s*:\s*")custommodel001_head"/, `$1${key}"`);
  assert.notEqual(changed, source);
  const saved = write("Config/Game/PartnerData/937101.txt", Buffer.from(changed));
  const after = read(saved, game);
  assert.equal(after.portrait.key, key);
  assertPng(after.portrait);
  const hash = asset => createHash("sha256").update(readFileSync(asset.previewFile)).digest("hex");
  assert.notEqual(hash(before.portrait), hash(candidate));
  assert.equal(hash(candidate), hash(original.portrait));
  assert.equal(hash(candidate), hash(after.portrait));
});
