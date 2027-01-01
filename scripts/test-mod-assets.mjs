import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import fs from "node:fs/promises";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { manageAssets, applyIdle, importFrames, importPicture } = await import("../.pi/lib/manage-mod-assets.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const modDir = "your_mods/Assets";
const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
const base = "Project_Depersonal/Assets/Resources";
const cover = await readFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url));
const tailor = new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function write(root, path, bytes) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

test("a scene save registers map backgrounds and ordinary pictures separately in one registry", async t => {
  const modRoot = await mkdtemp(join(tmpdir(),"dp-map-pictures-"));
  t.after(() => rm(modRoot,{recursive:true,force:true}));
  const path = base + "/Config/Game/SceneTemplate/Map.txt";
  const keys = ["PNG_1234567812345678","PNG_2345678123456781"];
  await write(modRoot,path,"{}");
  const pictures = keys.map((key,i)=>({key,image:cover.toString("base64"),...(i?{}:{type:1020})}));
  await importPicture({modRoot,filePath:join(modRoot,path),previous:"{}",content:JSON.stringify(keys),params:{pictures}});
  const registry = parseEs3(await readFile(join(modRoot,base,"Config/InternalConfigure.txt"),"utf8"));
  for (const [i,type] of [1020,1021].entries()) {
    assert.equal(registry.ResourceReferenceConfigure.value.ResourceMap[type][0].Key,keys[i]);
    assert.deepEqual(await readFile(join(modRoot,base,"Texture/ModAssets",String(type),keys[i]+".png")),cover);
  }
});

async function linkedFolder(cwd, resources, path) {
  const link = join(resources, path);
  const outside = join(cwd, "outside");
  await mkdir(outside, { recursive: true });
  await mkdir(dirname(link), { recursive: true });
  await symlink(outside, link, process.platform === "win32" ? "junction" : "dir");
}

test("direct PNG keeps a shared original, rejects invalid images, keys and stale edits", async t => {
  const modRoot = await mkdtemp(join(tmpdir(), "dp-picture-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const path = base + "/Config/Game/Item/1.txt", registry = base + "/Config/InternalConfigure.txt";
  const previous = '{"Data":{"value":{"IconPathReference":{"ReferenceType":1004,"Key":"same"}}}}';
  const old = '{"ResourceReferenceConfigure":{"value":{"ItemIconResUnitDaras":[{"Key":"same","Path":"Resources/Texture/shared","Ext":".png"}]}}}';
  await write(modRoot, registry, old);
  await write(modRoot, base + "/Texture/shared.png", "original");
  await write(modRoot, path, previous);
  const key = "PNG_0123456789abcdef", params = { type: 1004, key, image: cover.toString("base64") };
  const input = { modRoot, filePath: join(modRoot,path), previous, content:previous.replace("same",key), params };
  for(const patch of [{image:"bad"},{key:"../bad"},{type:1}])
    await assert.rejects(importPicture({...input,params:{...params,...patch}}));
  await assert.rejects(importPicture({...input,previous:previous+" "}),/PROJECT_CHANGED/);
  assert.equal(await readFile(join(modRoot,registry),"utf8"),old);
  assert.equal(await importPicture(input),input.content);
  assert.equal(await readFile(input.filePath,"utf8"),input.content);
  const list=JSON.parse(await readFile(join(modRoot,registry),"utf8")).ResourceReferenceConfigure.value.ItemIconResUnitDaras;
  assert.deepEqual(list.map(r=>r.Key),["same",key]);
  assert.equal(await readFile(join(modRoot,base,"Texture/shared.png"),"utf8"),"original");
  assert.deepEqual(await readFile(join(modRoot,base,"Texture/ModAssets/1004",key+".png")),cover);
});

test("frame imports roll back files and registry on a stale animation, never follow arbitrary paths", async t => {
  const modRoot = await mkdtemp(join(tmpdir(), "dp-frames-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const path = base + "/Config/Game/ExtraAnim/spark.txt";
  const previous = '{"Data":{"value":{"AnimationList":[{"AnimName":"idle","ExtraAnims":[]}]}}}';
  const params = { action: 0, hold: 1, mode: "append", images: [cover.toString("base64")] };
  const filePath = join(modRoot, path);
  const input = { filePath, modRoot, previous, content: previous, params };
  await write(modRoot, path, previous + " ");
  await write(modRoot, "other.txt", previous);
  await assert.rejects(importFrames({ ...input, filePath: join(modRoot, "other.txt") }), /INVALID_ANIMATION/);
  await assert.rejects(importFrames(input), /PROJECT_CHANGED/);
  assert.equal(await readFile(filePath, "utf8"), previous + " ");
  assert.equal(existsSync(join(modRoot, base, "Config/InternalConfigure.txt")), false);
  assert.deepEqual(await readdir(join(modRoot, base, "Texture/ModAssets/1023")), []);
  await write(modRoot, path, previous);
  const saved = await importFrames(input);
  assert.equal(saved, await readFile(filePath, "utf8"));
  assert.equal(JSON.parse(saved).Data.value.AnimationList[0].ExtraAnims[0].AnimSprite.ReferenceType, 1023);
});

test("register a portrait for one NPC and roll back stale targets without touching a shared appearance", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-portrait-target-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir);
  const modelName = "Town";
  const original = { Data: { __type: "RoleModelData,Assembly-CSharp", value: { ModelName: modelName, HeadIcons: [
    { Type: 2, IconResference: { ReferenceType: 1001, Key: "surprise" } },
  ] } } };
  const game = base + "/Config/Game";
  const model = game + "/RoleModel/town.txt";
  await write(parent, model, JSON.stringify(original));
  await linkedFolder(cwd, join(parent, base), "Config/Game/Item");
  await write(parent, game + "/RoleModel/Unfinished.txt", "{");
  const person = id => game + "/Charator/" + id + ".txt";
  for (const id of [101, 102]) await write(parent, person(id), JSON.stringify({
    Data: { __type: "MOD.CharacterData,Assembly-CSharp", value: { CharacterId: id, RoleModeName: modelName } },
  }));
  await write(cwd, "user.png", cover);
  const save = (key, target, type = 1001) => manageAssets(cwd, entries, {
    action: "register", modDir, key, sourcePath: "user.png", type, npcPortrait: target,
  });
  const target = { characterId: 101, modelName, expectedKey: "" };
  const registry = join(parent, base, "Config/InternalConfigure.txt");
  await assert.rejects(save("stale", { ...target, expectedKey: "other" }), /NPC_FIELD_CONFLICT/);
  await assert.rejects(save("wrongType", target, 1002));
  assert.equal(existsSync(registry), false);
  const applied = await save("portrait", target);
  assert.equal(applied.copied, true);
  assert.equal(applied.modelName, "NPC_101");
  const data = async file => parseEs3(await readFile(join(parent, file), "utf8")).Data.value;
  assert.equal((await data(person(101))).RoleModeName, "NPC_101");
  assert.equal((await data(person(102))).RoleModeName, modelName);
  assert.equal(await readFile(join(parent, model), "utf8"), JSON.stringify(original));
  const copy = await data(game + "/RoleModel/NPC_101.txt");
  assert.equal(copy.HeadIcons[0].IconResference.Key, "surprise");
  assert.equal(copy.HeadIcons[1].IconResference.Key, "portrait");
  const before = await readFile(registry);
  await assert.rejects(save("again", target), /NPC_FIELD_CONFLICT/);
  assert.deepEqual(await readFile(registry), before);
  const second = await save("new", { ...target, modelName: "NPC_101", expectedKey: "portrait" });
  assert.equal(second.copied, false);
  assert.equal((await data(game + "/RoleModel/NPC_101.txt")).HeadIcons[1].IconResference.Key, "new");
  // A room can use another NPC's model explicitly, even if character records do not share it.
  const room = base + "/Config/GameModules/Shop/Room/Old.txt";
  await write(parent, room, JSON.stringify({ Design: { value: {
    __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 101, OverrideModelName: modelName,
  } } }));
  const untouched = await readFile(join(parent, room));
  await write(parent, game + "/RoleModel/NPC_102.txt", JSON.stringify({
    Data: { __type: "RoleModelData,Assembly-CSharp", value: { ModelName: "Other" } },
  }));
  const unfinished = base + "/Config/GameModules/Shop/Room/Unfinished.txt";
  await write(parent, unfinished, "{");
  const isolated = await save("third", { ...target, characterId: 102 });
  assert.equal(await readFile(join(parent, unfinished), "utf8"), "{");
  assert.equal(isolated.modelName, "NPC_102_2");
  assert.deepEqual(await readFile(join(parent, room)), untouched);
  assert.equal(await readFile(join(parent, model), "utf8"), JSON.stringify(original));
  await assert.rejects(manageAssets(cwd, entries, {
    action: "replace", type: 1001, key: "portrait", modDir, sourcePath: "user.png", npcPortrait: target,
  }), /INVALID_NPC_FIELDS/, "a targeted change cannot silently fall back to a global replace");
});

test("preview fits a player image once and writes only the confirmed candidate", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-preview-fit-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir);
  await mkdir(parent, { recursive: true });
  const action = args => manageAssets(cwd, entries, { modDir, ...args });
  const { writeRgbaPng, pngInfo } = await import("../.pi/lib/mod-asset-image.ts");
  const original = writeRgbaPng({ width: 1024, height: 1024, rgba: Buffer.alloc(1024 * 1024 * 4, 255) });
  await write(cwd, "头像 1.png", original);
  const preview = await action({ action: "preview", sourcePath: "头像 1.png", assetType: "npc-icon" });
  assert.equal(preview.originalSize, "1024x1024");
  assert.equal(preview.resized, true);
  assert.equal(preview.hasTransparency, false);
  assert.deepEqual([preview.width, preview.height], [64, 64]);
  const final = await readFile(join(cwd, preview.previewPath));
  assert.deepEqual(pngInfo(final), { width: 64, height: 64 });
  assert.equal(preview.candidate, digest(final));
  assert.deepEqual(await readdir(parent), [".preview"]);
  assert.deepEqual(await readFile(join(cwd, "头像 1.png")), original);
  await mkdir(join(parent, base), { recursive: true });
  await write(cwd, "头像 1.png", cover);
  const result = await action({ action: "register", type: 1001, key: "Player", sourcePath: preview.previewPath });
  assert.deepEqual(await readFile(join(parent, "Project_Depersonal", result.file)), final);
});

test("preview accepts public image links only, checks redirects, size and decoded contents", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-preview-url-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, modDir), { recursive: true });
  const preview = sourcePath => manageAssets(cwd, entries, { modDir, action: "preview", sourcePath, assetType: "general" });
  const { default: https } = await import("node:https");
  const { Readable } = await import("node:stream");
  const { EventEmitter } = await import("node:events");
  const { default: http } = await import("node:http");
  const { default: dns } = await import("node:dns/promises");
  t.mock.method(http, "get", () => assert.fail("No private request expected"));
  t.mock.method(dns, "lookup", async name => name === "mixed.example"
    ? [{ address: "1.1.1.1", family: 4 }, { address: "10.0.0.1", family: 4 }]
    : [{ address: "1.1.1.1", family: 4 }]);
  const calls = [];
  t.mock.method(https, "get", (url, opts, cb) => {
    opts.lookup(url.hostname, {}, (err, ip) => { assert.ifError(err); assert.equal(ip, "1.1.1.1"); });
    calls.push(url.href);
    assert.equal(opts.agent, false);
    const req = new EventEmitter();
    const redirected = url.pathname === "/redirect";
    const response = Readable.from([url.pathname === "/invalid" ? Buffer.from("not a picture") : cover]);
    response.statusCode = redirected ? 302 : 200;
    response.headers = redirected ? { location: "http://127.0.0.1/private" } :
      url.pathname === "/large" ? { "content-length": 67108865 } : {};
    queueMicrotask(() => cb(response));
    return req;
  });
  for (const src of ["http://localhost/a", "https://127.1/a", "http://169.254.169.254/a", "https://[::1]/a",
    "https://[::ffff:7f00:1]/a", "https://mixed.example/a", "https://user:pw@1.1.1.1/a", "file:///tmp/image.png"]) {
    await assert.rejects(preview(src), /IMAGE_URL_INVALID/);
  }
  assert.deepEqual(calls, []);
  await assert.rejects(preview("https://1.1.1.1/redirect"), /IMAGE_URL_INVALID/);
  await assert.rejects(preview("https://1.1.1.1/large"), /IMAGE_DOWNLOAD_FAILED/);
  await assert.rejects(preview("https://1.1.1.1/invalid"), /IMAGE_CONVERSION_FAILED|INVALID_PNG/);
  const result = await preview("https://art.example/image?q=abc");
  assert.equal(result.candidate, digest(cover));
  assert.equal(result.resized, false);
  assert.deepEqual(await readFile(join(cwd, result.previewPath)), cover);
  assert.equal(calls.length, 4);
  await mkdir(join(cwd, modDir, base), { recursive: true });
  for (const action of ["register", "replace"]) {
    await assert.rejects(manageAssets(cwd, entries, {
      modDir, action, type: 1001, key: "Player", sourcePath: "https://art.example/image",
    }), /ASSET_SOURCE_INVALID|ASSET_NOT_FOUND/);
  }
  assert.equal(calls.length, 4, "writes cannot re-download an image");
});

test("preview works before project creation and the candidate survives project creation", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-preview-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir);
  await mkdir(parent, { recursive: true });
  await write(cwd, "source.png", cover);
  const action = request => manageAssets(cwd, entries, { modDir, ...request });
  const preview = await action({ action: "preview", sourcePath: "source.png" });
  assert.equal(preview.candidate, digest(cover));
  assert.equal(preview.previewPath, `${modDir}/.preview/asset-candidate-${preview.candidate}.png`);
  assert.deepEqual(await readFile(join(cwd, preview.previewPath)), cover);
  assert.deepEqual(await action({ action: "preview", sourcePath: preview.previewPath }), preview);

  const asset = { type: 1009, key: "TestCover", candidate: preview.candidate };
  for (const request of [
    { action: "list" },
    { action: "register", ...asset },
    { action: "replace", ...asset, expectedHash: preview.candidate },
    { action: "default-cover", moduleKey: "New" },
  ]) await assert.rejects(action(request), /Project_Depersonal is missing/);
  assert.deepEqual(await readdir(parent), [".preview"]);

  await mkdir(join(parent, base, "Config"), { recursive: true });
  const registered = await action({ action: "register", ...asset });
  assert.deepEqual(await readFile(join(parent, "Project_Depersonal", registered.file)), cover);
});

test("preview still requires the bound folder and a real .preview directory", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-preview-binding-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir);
  const other = "your_mods/Other";
  await mkdir(parent, { recursive: true });
  await mkdir(join(cwd, other));
  await write(cwd, "source.png", cover);
  const request = { modDir, action: "preview", sourcePath: "source.png" };
  await assert.rejects(manageAssets(cwd, [], request), /MOD_DIRECTORY_REQUIRED/);
  await assert.rejects(manageAssets(cwd, entries, { ...request, modDir: other }), /MOD_WRITE_DENIED/);
  await symlink(join(cwd, other), join(parent, ".preview"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(manageAssets(cwd, entries, request), /ASSET_PREVIEW_INVALID/);
  assert.deepEqual(await readdir(join(cwd, other)), []);
});

for (const example of ["tailor", "map"]) test(`asset list, replace, and registration preserve the ${example} source format`, async t => {
  if (example === "map" && !workshop) return t.skip("Set DP_INVESTIGATOR_REFERENCE.");
  const cwd = await mkdtemp(join(tmpdir(), "dp-asset-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir), resources = join(parent, base);
  const type = example === "tailor" ? 1021 : 1020;
  const key = example === "tailor" ? "OTS_SewingBasket" : "DongDaoYJS3";
  const location = example === "tailor" ? "Config/Game/SceneTemplate/TailorWorkroom.txt"
    : "Config/GameModules/NIZHUAISHAOHUAN/Room/DONGDAOYANJIUSUODETU.txt";
  const texture = `Texture/${example === "tailor" ? "SceneTexture" : "MapBg"}/${key}.png`;
  const readOriginal = path => example === "tailor" ? readFile(new URL(path, tailor)) : readFile(join(dirname(workshop), path));
  const [registry, consumer, originalImage] = await Promise.all(
    ["Config/InternalConfigure.txt", location, texture].map(readOriginal),
  );
  for (const [file, bytes] of [["Config/InternalConfigure.txt", registry], [location, consumer], [texture, originalImage]])
    await write(resources, file, bytes);
  await write(cwd, "candidate", cover);
  const corrupted = Buffer.from(cover);
  corrupted[corrupted.length - 5] ^= 1;
  await write(cwd, "broken.png", corrupted);
  const action = request => manageAssets(cwd, entries, { modDir, ...request });
  const list = await action({ action: "list", type, key });
  assert.equal(list.assets.length, 1);
  const [asset] = list.assets;
  assert.equal(asset.hash, digest(originalImage));
  assert.ok(asset.uses.some(use => use.file.endsWith(location) &&
    use.field.includes(example === "map" ? "DefaultMapBg" : "SpriteTexture")));
  const read = file => readFile(join(resources, file));
  await assert.rejects(action({ action: "preview", sourcePath: "broken.png" }), /PNG/);
  assert.deepEqual(await read(texture), originalImage);
  const candidate = await action({ action: "preview", sourcePath: join(cwd, "candidate") });
  assert.equal(candidate.candidate, digest(cover));
  assert.equal(candidate.width, 126);
  assert.equal(candidate.height, 177);
  await assert.rejects(action({ action: "replace", type, key, expectedHash: "0".repeat(64), candidate: candidate.candidate }), /changed|conflict/i);
  await assert.rejects(action({ action: "replace", type, key: "Unknown", expectedHash: asset.hash, candidate: candidate.candidate }), /ASSET_NOT_FOUND/);
  assert.deepEqual(await read(texture), originalImage);
  await action({ action: "replace", type, key, expectedHash: asset.hash, candidate: candidate.candidate });
  assert.deepEqual(await read(texture), cover);
  assert.deepEqual(await read("Config/InternalConfigure.txt"), registry);
  assert.deepEqual(await read(location), consumer);

  const registration = await action({ action: "register", type, key: "AlternateAsset", candidate: candidate.candidate });
  const updated = parseEs3((await read("Config/InternalConfigure.txt")).toString()).ResourceReferenceConfigure.value;
  const prior = parseEs3(registry.toString()).ResourceReferenceConfigure.value;
  const rows = example === "tailor" ? updated.SceneTextureDatas : updated.ResourceMap[type];
  const added = rows.pop();
  assert.equal(added.Key, "AlternateAsset");
  assert.deepEqual(updated, prior);
  assert.deepEqual(await readFile(join(parent, "Project_Depersonal", registration.file)), cover);
  await assert.rejects(action({ action: "register", type, key: "AlternateAsset", candidate: candidate.candidate }), /already/i);
  await assert.rejects(manageAssets(cwd, [], { modDir, action: "list" }), /MOD_DIRECTORY_REQUIRED/);
  assert.deepEqual(await read(location), consumer);
  for (const [file, bytes] of [["Config/InternalConfigure.txt", registry], [location, consumer], [texture, originalImage]])
    assert.deepEqual(await readOriginal(file), bytes);
});

async function projectFixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "dp-path-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir), resources = join(parent, base);
  const registry = join(resources, "Config/InternalConfigure.txt");
  const type = 1001, key = "Alice_Icon";
  const target = join(resources, "Texture/ModAssets/1001/Alice_Icon.png");
  await mkdir(dirname(registry), { recursive: true });
  await write(cwd, "source.png", cover);
  const run = (request, signal) => manageAssets(cwd, entries, { modDir, ...request }, signal);
  const register = { action: "register", type, key, sourcePath: "source.png" };
  return { cwd, parent, registry, target, run, register };
}

test("asset writes inspect only the registry and destination, including case conflicts and linked parents", async t => {
  const { cwd, parent, run, register } = await projectFixture(t);
  const resources = join(parent, base);
  await linkedFolder(cwd, resources, "Config/Game");
  await write(resources, "Texture/ModAssets/1001/conflict.PNG", cover);
  await assert.rejects(run({ ...register, key: "Conflict" }), /ASSET_EXISTS/);
  await run(register);
  await run({ ...register, action: "replace" });
  assert.deepEqual(await run({ action: "list", key: "Missing" }), { assets: [] });
  await linkedFolder(cwd, resources, "Texture/ModAssets/1002");
  await assert.rejects(run({ ...register, type: 1002 }), /Link or special file/);
});

test("filtered lists skip unrelated folders and read one PNG for all aliases without losing references", async t => {
  const { cwd, parent, registry, run, register } = await projectFixture(t);
  await run(register);
  const resources = join(parent, base);
  await linkedFolder(cwd, resources, "Config/Voice");
  await linkedFolder(cwd, resources, "Texture/Unused");
  const data = parseEs3(await readFile(registry, "utf8"));
  const map = data.ResourceReferenceConfigure.value.ResourceMap;
  map[1001].push({ ...map[1001][0], Key: "Alias" });
  map[1002] = [{ Key: "Ignored", Path: "Resources/Texture/Unused/a", Ext: ".png" }];
  await writeFile(registry, JSON.stringify(data));
  for (const [file, Key] of [["Game/RoleModel/A.txt", register.key], ["Game/SceneTemplate/B_txt", "Alias"], ["GameModules/Module/Room/C.txt", "Alias"]])
    await write(resources, "Config/" + file, JSON.stringify({ Icon: { ReferenceType: 1001, Key } }));
  let reads = 0;
  const readFileOriginal = readFile;
  const spy = t.mock.method(fs, "readFile", (file, ...options) => {
    if (String(file).endsWith(register.key + ".png")) reads++;
    return readFileOriginal(file, ...options);
  });
  syncBuiltinESMExports();
  t.after(() => { spy.mock.restore(); syncBuiltinESMExports(); });
  const { assets } = await run({ action: "list", type: 1001 });
  assert.equal(reads, 1);
  assert.equal(assets.length, 2);
  assert.equal(assets[0].hash, digest(cover));
  assert.equal(assets[0].hash, assets[1].hash);
  assert.equal(assets[0].uses.length, 1);
  assert.equal(assets[0].sharedWith[0].uses.length, 2);
  const byKey = await run({ action: "list", key: register.key });
  assert.deepEqual(byKey.assets, [assets[0]]);
});

test("scene assets list the owning field once per object, not the light group's embedded copy", async t => {
  const { parent, run, register } = await projectFixture(t);
  await run({ ...register, type: 1021 });
  const lamp = id => ({ _ES3Ref: id, transformID: id + "0", components: [
    { __type: "CustomLight2D,Assembly-CSharp", _ES3Ref: id + "1", goID: id,
      Config: { LightSprite: { ReferenceType: 1021, Key: register.key } } },
  ] });
  const root = { components: [{ __type: "PostProcessAutoAdjust,Assembly-CSharp", Lists: [lamp("7")] }], children: [lamp("7"), lamp("8")] };
  await write(parent, base + "/Config/Game/SceneTemplate/Lamps.txt", JSON.stringify({ SceneTemplate: { value: root } }));
  const { assets } = await run({ action: "list", key: register.key });
  assert.deepEqual(assets[0].uses.map(u => u.field), [0, 1].map(i => `SceneTemplate.value.children[${i}].components[0].Config.LightSprite`));
});

test("direct registration and replacement need no preview and keep the target path and registry", async t => {
  const { cwd, parent, registry, target, run, register } = await projectFixture(t);
  const result = await run(register);
  assert.equal(result.hash, digest(cover));
  assert.equal(result.converted, false);
  assert.deepEqual(await readFile(target), cover);
  const saved = await readFile(registry);
  const rows = parseEs3(saved.toString()).ResourceReferenceConfigure.value.ResourceMap[1001];
  assert.deepEqual(rows, [{ Key: register.key, Path: "Resources/Texture/ModAssets/1001/Alice_Icon", Ext: ".png" }]);
  const alternate = await readFile(new URL("Texture/SceneTexture/OTS_SewingBasket.png", tailor));
  const sourcePath = join(cwd, "新 头像.png");
  await writeFile(sourcePath, alternate);
  await assert.rejects(run({ ...register, sourcePath }), /ASSET_EXISTS/);
  await assert.rejects(run({ ...register, key: "../bad" }), /ASSET_KEY_INVALID/);
  const replace = { ...register, action: "replace", sourcePath };
  await assert.rejects(run({ ...replace, key: "missing" }), /ASSET_NOT_FOUND/);
  await assert.rejects(run({ ...replace, sourcePath: registry }), /IMAGE_CONVERSION_FAILED/);
  assert.deepEqual(await readFile(target), cover);
  const changed = await run(replace);
  assert.equal(changed.file, result.file);
  assert.equal(changed.hash, digest(alternate));
  const restore = { ...register, action: "replace" };
  await assert.rejects(run({ ...restore, expectedHash: result.hash }), /ASSET_CHANGED/);
  assert.deepEqual(await readFile(target), alternate);
  await run({ ...restore, expectedHash: changed.hash });
  assert.deepEqual(await readFile(target), cover);
  assert.deepEqual(await readFile(registry), saved);
  assert.deepEqual(await readdir(parent), ["Project_Depersonal"]);
});

test("confirmed paths stay in the mod and use the current PNG without clobbering edits", async t => {
  const { cwd, registry, target, run, register } = await projectFixture(t);
  const { previewPath, candidate } = await run({ action: "preview", sourcePath: register.sourcePath });
  const confirmed = { ...register, sourcePath: previewPath };
  await assert.rejects(run({ ...confirmed, candidate }), /ASSET_SOURCE_INVALID/);
  await assert.rejects(run({ ...register, sourcePath: " " }), /ASSET_SOURCE_INVALID/);
  const other = previewPath.replace(modDir, "your_mods/Other");
  await write(cwd, other, cover);
  await assert.rejects(run({ ...register, sourcePath: other }), /ASSET_PREVIEW_INVALID/);
  await write(cwd, previewPath, "invalid");
  await assert.rejects(run(confirmed));
  assert.ok(!existsSync(registry) && !existsSync(target));
  const edited = await readFile(new URL("Texture/SceneTexture/OTS_SewingBasket.png", tailor));
  await write(cwd, previewPath, edited);
  const next = await run({ action: "preview", sourcePath: register.sourcePath });
  assert.notEqual(next.previewPath, previewPath);
  assert.equal((await run({ action: "preview", sourcePath: register.sourcePath })).previewPath, next.previewPath);
  assert.deepEqual(await readFile(join(cwd, next.previewPath)), cover);
  await write(cwd, register.sourcePath, "changed since review");
  assert.notEqual((await run(confirmed)).hash, candidate);
  assert.deepEqual(await readFile(target), edited);
});

test("cancelling after the PNG write rolls it back and releases the lock for retry", async t => {
  const { parent, target, registry, register, run } = await projectFixture(t);
  const controller = new AbortController();
  const check = controller.signal.throwIfAborted.bind(controller.signal);
  t.mock.method(controller.signal, "throwIfAborted", () => {
    if (existsSync(target)) controller.abort();
    check();
  });
  await assert.rejects(run(register, controller.signal), { name: "AbortError" });
  assert.ok(controller.signal.aborted);
  assert.ok(!existsSync(target) && !existsSync(registry) && !existsSync(join(parent, ".asset-edit.lock")));
  await run(register);
  assert.deepEqual(await readFile(target), cover);
});

test("new modules reuse the checked-in default cover and keep a supplied cover", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-asset-cover-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const resources = join(cwd, modDir, base);
  const form = key => Buffer.from(JSON.stringify({ Module: { value: { IntroduceConfig: {
    ModuleCoverReference: { ReferenceType: 1009, Key: key },
  } } } }));
  const newForm = "Config/GameModules/New/ModuleForm.txt";
  await write(resources, newForm, form(""));
  await write(resources, "Config/GameModules/Existing/ModuleForm.txt", form("PlayerCover"));
  await linkedFolder(cwd, resources, "Config/GameModules/New/Room");
  const action = moduleKey => manageAssets(cwd, entries, { modDir, action: "default-cover", moduleKey });
  await action("New");
  const saved = parseEs3(await readFile(join(resources, newForm), "utf8"));
  assert.deepEqual(saved.Module.value.IntroduceConfig.ModuleCoverReference, { ReferenceType: 1009, Key: "ModAgentCover" });
  assert.deepEqual(await readFile(join(resources, "Texture/ModuleFrontBg/ModAgentCover.png")), cover);
  const registry = await readFile(join(resources, "Config/InternalConfigure.txt"));
  assert.equal(parseEs3(registry.toString()).ResourceReferenceConfigure.value.ResourceMap[1009][0].Key, "ModAgentCover");
  await action("New");
  await action("Existing");
  assert.deepEqual(await readFile(join(resources, "Config/GameModules/Existing/ModuleForm.txt")), form("PlayerCover"));
  assert.deepEqual(await readFile(join(resources, "Config/InternalConfigure.txt")), registry);
});

async function makeFirstFrame(cwd) {
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const firstFramePath = modDir + "/.preview/asset-video-" + id + ".png";
  await write(cwd, firstFramePath, cover);
  await write(cwd, firstFramePath.replace("-video-", "-generated-"), cover);
  await write(cwd, firstFramePath.replace(".png", ".json"), JSON.stringify({
    version: 1, gameFile: "asset-generated-" + id + ".png", chromaKey: "#00FF00", sha256: digest(cover), gameSha256: digest(cover),
  }));
  return firstFramePath;
}

for (const [label, file, record, shared] of [
  ["partner", "Game/PartnerData/101.txt", { CharacterId: 101, RoleModeName: "Town" }, true],
  ["investigator", "Game/CharacterCreation/1.txt", { RoleModelName: "Town" }, true],
  ["investigator reference", "Game/CharacterCreation/1.txt", { RoleModelReference: { Key: "Town" } }, true],
  ["unrelated investigator", "Game/CharacterCreation/1.txt", { RoleModelName: "Else", RoleModelReference: { Key: "Town" } }, false],
  ["room partner", "GameModules/Shop/Room/Old.txt", { __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 101, IsPartner: true, OverrideModelName: "Town" }, true],
  ["room hero", "GameModules/Shop/Room/Old.txt", { __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 101, IsHeroNpc: true, ModelRes: { Key: "Town" } }, true],
  ["room event", "GameModules/Shop/Room/Old.txt", { __type: "GamePlayEvent.SwitchRoleModelOption,Project.Scripts.Runtime", RoleModelName: "Town" }, true],
  ["hero event", "GameModules/Shop/Room/Old.txt", { __type: "GamePlayEvent.WorkShopExtra.HeroSwitchRoleModel,Project.Scripts.Runtime", ModuleName: "Town" }, true],
  ["unrelated room", "GameModules/Shop/Room/Old.txt", { __type: "MOD_Data_Room,Assembly-CSharp", ModuleName: "Town" }, false],
]) test("NPC idle respects " + label + " model usage", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-idle-shared-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const config = join(cwd, modDir, base, "Config");
  const original = JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: { ModelName: "Town" } } });
  const other = JSON.stringify(file.startsWith("GameModules/")
    ? { Design: { value: { components: [record] } } }
    : { Data: { value: record } });
  await write(config, "Game/RoleModel/Town.txt", original);
  await write(config, file, other);
  await write(config, "Game/Charator/101.txt", JSON.stringify({
    Data: { __type: "MOD.CharacterData,Assembly-CSharp", value: { CharacterId: 101, RoleModeName: "Town" } },
  }));
  const result = await applyIdle(cwd, entries, { modDir, roleId: 101, modelName: "Town", type: "idle", firstFramePath: await makeFirstFrame(cwd) });
  assert.equal(result.copied, shared);
  const name = shared ? "NPC_101" : "Town";
  const data = async path => parseEs3(await readFile(join(config, path), "utf8")).Data.value;
  assert.equal((await data("Game/Charator/101.txt")).RoleModeName, name);
  assert.equal((await data("Game/RoleModel/" + name + ".txt")).AnimationList[0].SpriteDatas.length, 1);
  assert.equal(await readFile(join(config, file), "utf8"), other);
  if (shared) assert.equal(await readFile(join(config, "Game/RoleModel/Town.txt"), "utf8"), original);
});

test("approved idle writes one NPC, keeps other animations, validates every frame before commit", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-apply-idle-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir), config = base + "/Config/Game";
  const modelName = "Town";
  const original = JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: {
    ModelName: modelName, AnimationList: [{ Key: "walk", SpriteDatas: [] }, { Key: "idle", IsUseOldMode: true, IsLoop: true, SpriteDatas: [] }],
  } } });
  await write(parent, config + "/RoleModel/town.txt", original);
  await linkedFolder(cwd, join(parent, base), "Config/Game/Item");
  for (const id of [101, 102]) await write(parent, config + "/Charator/" + id + ".txt", JSON.stringify({
    Data: { __type: "MOD.CharacterData,Assembly-CSharp", value: { CharacterId: id, RoleModeName: modelName } },
  }));
  const firstFramePath = await makeFirstFrame(cwd);
  const timing = { durationsMs: [150,150], showCounts: [1.5,1.5], animSpeed: 1, loop: true, model: modelName };
  const width = cover.readUInt32BE(16), height = cover.readUInt32BE(20);
  const recipe = JSON.stringify({ version: 1, mode: "ark", firstFramePath: "first-frame.png", gameFramePath: "game-frame.png", sha256: digest("old source"), gameSha256: digest("old game frame"),
    gameWidth: width, gameHeight: height, timing });
  const job = modDir + "/.preview/idle-animation-" + digest(recipe).slice(0,32);
  await write(cwd, job + "/recipe.json", recipe);
  await write(cwd, job + "/first-frame.png", cover);
  await write(cwd, job + "/game-frame.png", cover);
  const manifestPath = job + "/result/manifest.json";
  await write(cwd, manifestPath, JSON.stringify({ version: 1, timing, width, height, frameFiles: ["frame-01.png","frame-02.png"] }));
  const apply = options => applyIdle(cwd, entries, { modDir, roleId: 101, modelName, type: "idle", ...options });
  await write(cwd, job + "/result/frame-01.png", cover);
  await assert.rejects(apply({ manifestPath }));
  const registry = join(parent,base,"Config/InternalConfigure.txt");
  assert.equal(existsSync(registry), false);
  await write(cwd, job + "/result/frame-02.png", cover);
  const result = await apply({ manifestPath });
  assert.equal(result.copied, true);
  const path = join(parent, config, "RoleModel", result.modelName + ".txt");
  const read = async () => parseEs3(await readFile(path, "utf8")).Data.value.AnimationList;
  const [walk,idle] = await read();
  assert.equal(walk.Key, "walk");
  assert.equal(idle.SpriteDatas.length, 2);
  assert.equal(idle.IsUseOldMode, false);
  assert.equal(idle.SpriteDatas[1].ShowCount, 1.5);
  for (const frame of idle.SpriteDatas) {
    assert.equal(frame.AnimSprite.ReferenceType, 1018);
    assert.ok((await readFile(registry, "utf8")).includes(frame.AnimSprite.Key));
    assert.deepEqual(await readFile(join(parent,base,"Texture/ModAssets/1018",frame.AnimSprite.Key + ".png")), cover);
  }
  assert.equal(await readFile(join(parent,config,"RoleModel/town.txt"), "utf8"), original);
  await assert.rejects(apply({ firstFramePath }), /NPC_FIELD_CONFLICT/);
  assert.equal((await apply({ firstFramePath, modelName: result.modelName })).copied, false);
  assert.equal((await read())[1].SpriteDatas.length, 1);
  const approvedIdle = (await read())[1];
  await write(parent, config + "/Charator/103.txt", JSON.stringify({
    Data: { __type: "MOD.CharacterData,Assembly-CSharp", value: { CharacterId: 103, RoleModeName: modelName } },
  }));
  let combatModel = modelName;
  const combatList = async () => parseEs3(await readFile(join(parent, config, "RoleModel",
    (combatModel === modelName ? "town" : combatModel) + ".txt"), "utf8")).Data.value.AnimationList;
  for (const type of ["attack", "shoot", "magic", "throw", "brawl", "death", "attack"]) {
    const before = await combatList();
    const palette = Buffer.from("GIMP Palette\n0 0 0\n");
    const single = { ...timing, model: combatModel, loop: type === "death", durationsMs: [300], showCounts: [3] };
    const action = JSON.stringify({ ...JSON.parse(recipe), mode: "combat", timing: single, type, paletteSha256: digest(palette) });
    const folder = modDir + "/.preview/" + type + "-animation-" + digest(action).slice(0,32);
    const req = { type, roleId:102, modelName: combatModel, manifestPath: folder + "/result/manifest.json" };
    await write(cwd, folder + "/recipe.json", action);
    const manifest = { version:1, timing:single, type, width, height, frameFiles:["frame-01.png"], frameSha256:digest(cover) };
    for (const file of ["first-frame.png","game-frame.png","result/frame-01.png"]) await write(cwd, folder + "/" + file, cover);
    await write(cwd, req.manifestPath, JSON.stringify(manifest));
    await assert.rejects(apply(req));
    await write(cwd, folder + "/palette.gpl", palette);
    await write(cwd, req.manifestPath, JSON.stringify({ ...manifest, frameSha256: digest("mismatch") }));
    await write(cwd, folder + "/palette.gpl", "invalid");
    await assert.rejects(apply(req));
    await write(cwd, folder + "/palette.gpl", "GIMP Palette\n12 23 34\n");
    await assert.rejects(apply({ ...req, type:"idle" }));
    await assert.rejects(apply({ type, modelName:result.modelName, firstFramePath }));
    assert.deepEqual(await combatList(), before);
    const applied = await apply(req);
    assert.equal(applied.frameCount,1);
    assert.equal(applied.copied,combatModel === modelName);
    combatModel = applied.modelName;
    assert.equal(await readFile(join(parent,config,"RoleModel/town.txt"),"utf8"),original);
    const after = await combatList();
    assert.deepEqual(after.filter(a => a.Key !== type), before.filter(a => a.Key !== type));
    assert.equal(after.filter(a => a.Key === type).length,1);
    const pose = after.find(a => a.Key === type);
    assert.equal(pose.IsLoop,type === "death");
    assert.equal(pose.SpriteDatas.length,1);
    assert.equal(pose.SpriteDatas[0].ShowCount,3);
    assert.ok((await readFile(registry,"utf8")).includes(pose.SpriteDatas[0].AnimSprite.Key));
  }
  for (const type of ["move", "walk", "run"]) {
    const before = await read();
    const options = { type, modelName: result.modelName };
    const motionTiming = { ...timing, model: result.modelName };
    const motionRecipe = JSON.stringify({ ...JSON.parse(recipe), timing: motionTiming, type });
    const folder = modDir + "/.preview/" + type + "-animation-" + digest(motionRecipe).slice(0, 32);
    const motionManifest = folder + "/result/manifest.json";
    const candidate = { version: 1, timing: motionTiming, width, height, frameFiles: ["frame-01.png", "frame-02.png"] };
    await write(cwd, folder + "/recipe.json", motionRecipe);
    for (const file of ["game-frame.png", "first-frame.png", "result/frame-01.png", "result/frame-02.png"]) {
      await write(cwd, folder + "/" + file, cover);
    }
    await write(cwd, motionManifest, JSON.stringify({ ...candidate, type: "idle" }));
    await assert.rejects(apply({ ...options, manifestPath: motionManifest }));
    await assert.rejects(apply({ ...options, firstFramePath }));
    assert.deepEqual(await read(), before);
    await write(cwd, motionManifest, JSON.stringify({ ...candidate, type }));
    const applied = await apply({ ...options, manifestPath: motionManifest });
    assert.equal(applied.copied, false);
    const after = await read();
    assert.deepEqual(after.filter(a => a.Key !== type), before.filter(a => a.Key !== type));
    assert.deepEqual(after[1], approvedIdle);
    assert.equal(after.filter(a => a.Key === type).length, 1);
    const motion = after.find(a => a.Key === type);
    assert.equal(motion.IsLoop, true);
    assert.equal(motion.SpriteDatas.length, 2);
    assert.ok(motion.SpriteDatas[0].AnimSprite.Key.toLowerCase().includes("_" + type + "_"));
  }
});

test("scene library registers a batch without placing or saving a scene",async t=>{
 const modRoot=await mkdtemp(join(tmpdir(),"dp-library-"));
 t.after(()=>rm(modRoot,{recursive:true,force:true}));
 const path=base+"/Config/Game/SceneTemplate/Table.txt",filePath=join(modRoot,path);
 await write(modRoot,path,"{}");
 const pictures=["针线篮_1234567890abcdef","Blue_abcdef1234567890"].map(key=>({key,image:cover.toString("base64")}));
 const input={modRoot,filePath,previous:"{}",content:"{}",params:{pictures,library:true}};
 await assert.rejects(importPicture({...input,content:"draft"}));
 await assert.rejects(importPicture({...input,params:{pictures}}));
 await assert.rejects(importPicture({...input,params:{library:true,pictures:[pictures[0],{...pictures[1],key:"../bad_1234567890abcdef"}]}}));
 assert.equal(await importPicture(input),"{}");
 assert.equal(await readFile(filePath,"utf8"),"{}");
 for(const {key} of pictures){
  assert.ok((await readFile(join(modRoot,base,"Config/InternalConfigure.txt"),"utf8")).includes(key));
  assert.deepEqual(await readFile(join(modRoot,base,"Texture/ModAssets/1021",key+".png")),cover);
 }
});

test("scene save registers multiple local textures together and rolls back stale changes", async t=>{
 const modRoot=await mkdtemp(join(tmpdir(),"dp-scene-png-"));
 t.after(()=>rm(modRoot,{recursive:true,force:true}));
 const path=base+"/Config/Game/SceneTemplate/Table.txt",filePath=join(modRoot,path);
 const registry=join(modRoot,base,"Config/InternalConfigure.txt");
 const pictures=["PNG_1234567890abcdef","PNG_abcdef1234567890"].map(key=>({key,image:cover.toString("base64")}));
 const content=JSON.stringify({SceneTemplate:{value:{components:pictures.map(({key})=>({Config:{SpriteTexture:{ReferenceType:1021,Key:key}}}))}}});
 const input={modRoot,filePath,previous:"{}",content,params:{pictures}};
 await write(modRoot,path,"{}");
 await assert.rejects(importPicture({...input,previous:"stale"}),/PROJECT_CHANGED/);
 assert.equal(existsSync(registry),false);
 await importPicture(input);
 for(const {key} of pictures){
  assert.ok((await readFile(registry,"utf8")).includes(key));
  assert.deepEqual(await readFile(join(modRoot,base,"Texture/ModAssets/1021",key+".png")),cover);
 }
 assert.equal(await readFile(filePath,"utf8"),content);
});

test("one scene save commits a PNG and localized room title together",async t=>{
 const modRoot=await mkdtemp(join(tmpdir(),"dp-room-art-text-"));
 t.after(()=>rm(modRoot,{recursive:true,force:true}));
 const path=base+"/Config/GameModules/M/Room/R.txt",filePath=join(modRoot,path);
 const key="PNG_bbbbccccddddeeee";
 const previous=JSON.stringify({Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"R",ModuleKey:"M",Localization_RoomName:{InputText:"Old",TarKey:""}}},Design:{value:{components:[{Config:{SpriteTexture:{ReferenceType:1021,Key:"original"}}}]}}});
 await write(modRoot,path,previous);
 const {createRequire}=await import("node:module");
 const require=createRequire(join(process.env.PI_DESKTOP_DIR??join(import.meta.dirname,"../../pi-desktop"),"package.json"));
 const {importPicture:saveRoom}=await require("jiti").createJiti(import.meta.url,{fsCache:false}).import("../.pi/lib/manage-mod-assets.ts");
 const saved=await saveRoom({modRoot,filePath,previous,content:previous.replace("Old","New").replace("original",key),params:{pictures:[{key,image:cover.toString("base64")}],localized:true}});
 assert.ok(JSON.parse(saved).Room.value.Localization_RoomName.TarKey);
 assert.equal(await readFile(filePath,"utf8"),saved);
 assert.ok(existsSync(join(modRoot,base,"Config/GameModules/Localization_TextRoom_M.xlsx")));
 assert.deepEqual(await readFile(join(modRoot,base,"Texture/ModAssets/1021",key+".png")),cover);
});
