import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
