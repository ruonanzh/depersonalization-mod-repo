import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const snapshot = name => JSON.parse(
  readFileSync(join(import.meta.dirname, "../editors/candidates", name + ".json"), "utf8"),
);

test("scene material labels use the original filters and only registered scenery keys", () => {
  const base = snapshot("base");
  const { build, tags } = snapshot("scene-materials");
  assert.equal(build, base.build);
  const keys = new Set(base.resources[1021].keys);
  assert.equal(Object.keys(tags).length, 3376);
  assert.deepEqual(tags.flower_shelf_1, ["Chapter00"]);
  for (const [key, names] of Object.entries(tags)) {
    assert.ok(keys.has(key));
    assert.deepEqual(names, [...new Set(names)]);
  }
});

test("extra scenery preserves actual sprite names, including nonconsecutive atlas entries", () => {
  const { paths } = snapshot("scene-materials");
  const sprites = new Map(paths);
  assert.equal(paths.length, 514);
  assert.equal(sprites.size, paths.length);
  assert.equal(sprites.get("GameModule/Common/Texture/Library/books:books_23"), "books_23");
  assert.equal(sprites.get("GameModule/Common/Config/RoomSprites:Glow_001"), "Glow_001");
  assert.equal(sprites.get("UI/Textures/Icon/ModuleFrontBg/icon_module_02"), "icon_module_02");
  assert.ok(paths.some(([, name]) => name === "stone_type1_31"));
  assert.ok(!paths.some(([, name]) => name === "stone_type1_14"));
  assert.ok(sprites.has("GameModule/Chapter03/Texture/phone_1"));
  assert.ok(sprites.has("GameModule/Chapter04/Texture/Scene/tms_amusementPark_guangchang"));
  assert.ok(sprites.has("GameModule/Common/Texture/Bones/meat_4"));
  const { resources } = snapshot("base");
  // Only the last registration for a given key is reachable through that key.
  const registered = new Set([1020, 1021].flatMap(type =>
    [...new Map(resources[type].rows).values()].map(path => path.toLowerCase())));
  for (const [path, name] of paths) {
    assert.ok(!registered.has(path.toLowerCase()), path);
    assert.doesNotMatch(path, /\/(cg|closeup)\//i);
    if (path.includes(":")) assert.equal(path.split(":")[1], name);
  }
});

const assets = process.env.DP_OFFLINE_27670744;
test("installed game reproduces the scene material index", { skip: !assets }, async () => {
  const { sceneMaterials } = await import("./build-scene-materials.mjs");
  assert.deepEqual(sceneMaterials(assets, "27670744"), snapshot("scene-materials"));
});
