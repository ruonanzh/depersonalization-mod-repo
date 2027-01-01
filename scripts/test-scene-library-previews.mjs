import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const extension = await jiti.import(join(root, ".pi/extensions/dp-apply-fields.ts"));
let actions;
extension.default({ registerCommand(name, options) {
  if (name === "dp-apply-fields") actions = options.editorActions;
} });

function fixture(t, gameDir) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-scene-library-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modRoot = join(cwd, "your_mods/test");
  mkdirSync(modRoot, { recursive: true });
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  if (gameDir) writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  return { cwd, modRoot };
}

test("offline scene library preview requests return no images and leave preferences alone", async t => {
  const ctx = fixture(t);
  const run = params => actions.scene_library.run({ ...ctx, params });
  assert.deepEqual(await run({ previews: ["flower_shelf_1"] }), {});
  assert.deepEqual(await run({}), { recent: [], height: 204 });
});

test("one scene library page previews registered scenery, named sprites and direct paths via scene_images",
  { skip: !process.env.DP_PREVIEW_GAME_DIR }, async t => {
    const ctx = fixture(t, process.env.DP_PREVIEW_GAME_DIR);
    const keys = [
      "flower_shelf_1",
      "path:GameModule/Common/Texture/Library/books:books_23",
      "path:GameModule/Common/Config/RoomSprites:Glow_001",
      "path:GameModule/Chapter03/Texture/phone_1",
      "path:UI/Textures/Icon/ModuleFrontBg/icon_module_02",
    ];
    const previews = [...keys, keys[0], "path:../../outside.png", "path:UI/Textures/Icon/MapBg/mapPanel_map_1", "mapPanel_map_1"];
    const page = await actions.scene_library.run({ ...ctx, params: { previews } });
    assert.deepEqual(Object.keys(page).sort(), [...keys].sort());
    const files = keys.map(k => page[k].previewFile);
    const images = await actions.scene_images.run({ params: files });
    for (const k of keys) {
      const { previewFile, geometry } = page[k];
      const png = Buffer.from(images[previewFile], "base64");
      assert.equal(png.readUInt32BE(16), geometry.width);
      assert.equal(png.readUInt32BE(20), geometry.height);
    }
    const original = await actions.get_image.run({ ...ctx, params: JSON.stringify({ type: 1021, key: keys[0] }) });
    assert.equal(images[files[0]], original.data);
    assert.deepEqual(readdirSync(ctx.modRoot), []);
  });
