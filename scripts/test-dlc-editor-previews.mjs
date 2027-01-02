import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fillEditorTexturePreviews } from "../tools/editor-texture-previews.ts";
import { resolveRoomPreviewTexture } from "../tools/room-preview-textures.ts";

const registry = "InternalConfigure.txt";
const dlc = "DLCUGCProject/Island/Project_Depersonal/Assets/Resources/Config";
const bundled = "ExtraUGCProject/3098816861/Project_Depersonal/Assets/Resources/Config";
const row = Key => ({ Key, Path: "Resources/Texture/" + Key, Ext: ".png" });

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("missing project previews cannot borrow the base game sprite with the same key", { skip: !assets }, async () => {
  const icons = ["base_game", "dlc", "bundled_mod"].map(sourceType => ({
    type: 1004, key: "icon_item_luosidao", source: "game", sourceType, previewFile: null,
  }));
  await fillEditorTexturePreviews(assets, icons);
  assert.ok(icons[0].previewFile);
  assert.equal(icons[1].previewFile, null);
  assert.equal(icons[2].previewFile, null);
});

async function put(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value));
}

test("room icons use the last override and never borrow a shadowed image", async t => {
  const dir = await mkdtemp(join(tmpdir(), "dp-icon-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const game = join(dir, "StreamingAssets");
  const config = join(dir, "Mod/Resources/Config");
  const ref = { type: 1004, key: "key" };
  const preview = () => resolveRoomPreviewTexture(config, ref, game);
  for (const [root, source] of [[join(game, dlc), "bundled"], [config, "project"]]) {
    await put(join(root, registry), { ResourceReferenceConfigure: { value: { ResourceMap: { 1004: [row(ref.key)] } } } });
    assert.equal(await preview(), undefined);
    const png = join(root, "../Texture/key.png");
    await mkdir(dirname(png), { recursive: true });
    await copyFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url), png);
    assert.equal((await preview()).source, source);
  }
});

for (const [kind, type, file] of [
  ["item", 1004, "Game/Item/1.txt"],
  ["magic", 1008, "Game/Magic/1.txt"],
  ["module", 1009, "GameModules/Island/ModuleForm.txt"],
]) {
  test(`${kind} candidates distinguish DLC and base, leaving Workshop keys unresolved`, async t => {
    const dir = await mkdtemp(join(tmpdir(), "dp-editor-previews-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const game = join(dir, "StreamingAssets");
    const record = join(kind === "magic" ? game : join(dir, "Project_Depersonal/Assets/Resources/Config"), file);
    const ref = { Key: "紫水晶", ReferenceType: type };
    await put(record, kind === "module"
      ? { Module: { value: { ModuleKey: "Island", IntroduceConfig: { ModuleCoverReference: ref } } } }
      : { Data: { value: kind === "magic"
        ? { __type: "MOD.MagicData,Project.Scripts.Runtime", Id: 1, SpritePathReference: ref }
        : { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 1, IconPathReference: ref } } });
    for (const [source, keys] of [["", ["base", "紫水晶"]], [dlc, ["紫水晶", "missing"]], [bundled, ["extra"]]]) {
      await put(join(game, source, registry), { ResourceReferenceConfigure: { value: {
        ResourceMap: { [type]: keys.map(row) },
      } } });
    }
    await writeFile(join(dir, "resources.assets"), "bad archive");
    const png = join(game, dlc, "../Texture/紫水晶.png");
    await mkdir(dirname(png), { recursive: true });
    await copyFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url), png);
    const results = JSON.parse(execFileSync(process.execPath, [
      join(import.meta.dirname, `../tools/list-${kind}-fields.mjs`), record, ...(kind === "module" ? ["--game"] : []),
      game, "missing", "extra", "base",
    ], { encoding: "utf8" }));
    const options = results.icons ?? results.cover.options;
    if (kind === "module") assert.deepEqual(results.cover.unavailable, ["extra"]);
    assert.deepEqual(options.map(o => [o.key, o.source, o.sourceType, o.sourcePath, o.previewFile]), [
      ["紫水晶", "game", "dlc", dlc + "/" + registry, png],
      ["missing", "game", "dlc", dlc + "/" + registry, null],
      ...(kind === "module" ? [] : [["extra", null, undefined, undefined, null]]),
      ["base", "game", "base_game", registry, null],
    ]);
  });
}
