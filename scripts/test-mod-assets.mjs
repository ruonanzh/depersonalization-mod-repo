import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { manageAssets } = await import("../.pi/lib/manage-mod-assets.ts");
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

test("confirmed paths are bound to the mod and checked against the reviewed bytes", async t => {
  const { cwd, registry, target, run, register } = await projectFixture(t);
  const { previewPath, candidate } = await run({ action: "preview", sourcePath: register.sourcePath });
  const confirmed = { ...register, sourcePath: previewPath };
  await assert.rejects(run({ ...confirmed, candidate }), /ASSET_SOURCE_INVALID/);
  await assert.rejects(run({ ...register, sourcePath: " " }), /ASSET_SOURCE_INVALID/);
  const other = previewPath.replace(modDir, "your_mods/Other");
  await write(cwd, other, cover);
  await assert.rejects(run({ ...register, sourcePath: other }), /ASSET_PREVIEW_INVALID/);
  await write(cwd, previewPath, await readFile(new URL("Texture/SceneTexture/OTS_SewingBasket.png", tailor)));
  await assert.rejects(run(confirmed), /ASSET_PREVIEW_CONFLICT/);
  assert.ok(!existsSync(registry) && !existsSync(target));
  await write(cwd, previewPath, cover);
  await write(cwd, register.sourcePath, "changed since review");
  assert.equal((await run(confirmed)).hash, candidate);
  assert.deepEqual(await readFile(target), cover);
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
