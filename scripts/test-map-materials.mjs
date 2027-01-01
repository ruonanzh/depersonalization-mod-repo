import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const extension = await jiti.import(join(root, ".pi/extensions/dp-apply-fields.ts"));
const { readRegistry } = await jiti.import(join(root, ".pi/lib/asset-registration.ts"));
const { resourceRows } = await jiti.import(join(root, ".pi/lib/editor-assets.ts"));
const { sceneResourcePaths } = await jiti.import(join(root, "tools/scene-sprite-references.ts"));
let actions;
extension.default({ registerCommand(name, options) {
  if (name === "dp-apply-fields") actions = options.editorActions;
} });

function fixture(t, gameDir) {
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "dp-map-materials-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modRoot = join(cwd, "your_mods/test");
  const resources = join(modRoot, "Project_Depersonal/Assets/Resources");
  mkdirSync(join(resources, "Config/GameModules/Harbor/Room"), { recursive: true });
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  if (gameDir) writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  return { cwd, modRoot, resources };
}

test("map library imports map layers, markers and ordinary scenery without changing the room", async t => {
  const ctx = fixture(t);
  const filePath = join(ctx.resources, "Config/GameModules/Harbor/Room/Town.txt");
  writeFileSync(filePath, "{}");
  const image = readFileSync(join(root, "reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png"), "base64");
  const pictures = [
    { type: 1020, key: "底图_1234567890abcdef", image },
    { type: 1012, key: "图标_2234567890abcdef", image },
    { key: "路灯_3234567890abcdef", image },
  ];
  const result = await actions.import_picture.run({ ...ctx, filePath, previous: "{}", content: "{}", params: { library: true, pictures } });
  assert.equal(result, "{}");
  assert.equal(readFileSync(filePath, "utf8"), "{}");
  const registry = readRegistry(readFileSync(join(ctx.resources, "Config/InternalConfigure.txt")));
  for (const { type = 1021, key } of pictures) {
    assert.deepEqual(resourceRows(registry.value, type).map(row => row.Key), [key]);
    const picture = await actions.get_image.run({ ...ctx, params: JSON.stringify({ type, key }) });
    assert.equal(picture?.data, image, "offline preview of " + type);
  }
});

test("the map shelf accepts exported scene templates with a literal _txt suffix", async t => {
  const ctx = fixture(t);
  const filePath = join(ctx.resources, "Config/Game/SceneTemplate/Harbor_txt");
  mkdirSync(join(ctx.resources, "Config/Game/SceneTemplate"), { recursive: true });
  writeFileSync(filePath, "{}");
  const image = readFileSync(join(root, "reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png"), "base64");
  const picture = { type: 1020, key: "Harbor_1234567890abcdef", image };
  await actions.import_picture.run({ ...ctx, filePath, previous: "{}", content: "{}", params: { library: true, pictures: [picture] } });
  assert.equal(readFileSync(filePath, "utf8"), "{}");
  const result = await actions.get_image.run({ ...ctx, params: JSON.stringify({ type: 1020, key: picture.key }) });
  assert.equal(result?.data, image);
});

test("old resource lists also resolve map markers separately from the map background", t => {
  const { cwd } = fixture(t);
  const value = { MeshMapNodeIconResUnitDatas: [{ Key: "port", Path: "Icon" }], MapBgDatas: [{ Key: "port", Path: "Map" }] };
  writeFileSync(join(cwd, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value } }));
  const paths = sceneResourcePaths(cwd, new Set(["1012:port", "1020:port"]));
  assert.equal(paths.get("1012:port"), "Icon");
  assert.equal(paths.get("1020:port"), "Map");
});

test("a single page previews the built-in maps, markers, scenery, direct paths and sprites by type",
  { skip: !process.env.DP_PREVIEW_GAME_DIR }, async t => {
    const ctx = fixture(t, process.env.DP_PREVIEW_GAME_DIR);
    const { resources } = JSON.parse(readFileSync(join(root, "editors/candidates/base.json"), "utf8"));
    const keys = [
      ...[1012, 1020].flatMap(type => resources[type].keys.map(key => type + ":" + key)),
      "flower_shelf_1", "path:UI/Textures/Atlas/ModuleClear/moduleClearPanel_bg",
      "path:GameModule/Common/Texture/Library/books:books_23",
    ];
    const previews = [...keys, "1012:mapPanel_map_4", "1020:flower_shelf_1", "mapPanel_map_4"];
    const page = await actions.scene_library.run({ ...ctx, params: { previews } });
    assert.deepEqual(Object.keys(page).sort(), [...keys].sort());
    const images = {};
    const files = keys.map(key => page[key].previewFile);
    for (let i = 0; i < files.length; i += 8)
      Object.assign(images, await actions.scene_images.run({ params: files.slice(i, i + 8) }));
    for (const key of keys) {
      const { geometry, previewFile } = page[key];
      const png = Buffer.from(images[previewFile], "base64");
      assert.equal(png.readUInt32BE(16), geometry.width, key);
      assert.equal(png.readUInt32BE(20), geometry.height, key);
    }
  });
