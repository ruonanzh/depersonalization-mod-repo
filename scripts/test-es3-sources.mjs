import assert from "node:assert/strict";
import fs, { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import test from "node:test";
import { hotfixFixture } from "./hotfix-fixture.mjs";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".ts" : specifier, context);
} });
const { es3Sources } = await import("../.pi/lib/es3-sources.ts");
hooks.deregister();

const config = "Project_Depersonal/Assets/Resources/Config/";
const dlc = "DLCUGCProject/MDJX/" + config;
const room = "GameModules/Port/Room/Pier.txt";

function put(root, file, value) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), value);
}

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "dp-es3-sources-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const assets = join(root, "StreamingAssets");
  const mod = join(root, "your_mods", "Voyage");
  const { configRoot, statePath } = hotfixFixture(t, assets);
  const enable = buildId => writeFileSync(statePath, JSON.stringify({
    launcherContract: 2, appVersion: "4.0.2", platform: "pc", branch: "release", buildId, codeAssetBuildId: 0,
  }));
  enable(611);
  async function collect(source, params = {}) {
    const rows = [];
    for await (const entry of es3Sources(source === "mod" ? undefined : assets, mod, { source, ...params })) {
      rows.push([entry.source, entry.file, await entry.read()]);
    }
    return rows;
  }
  return { assets, mod, patch: configRoot, enable, collect };
}

test("a known file reads exactly one current record without listing its table, module or project", async t => {
  const { assets, mod, patch, collect } = fixture(t);
  put(assets, room, "base");
  put(patch, room, "patch");
  put(assets, dlc + room, "dlc");
  put(mod, config + room, "saved");
  const listings = [t.mock.method(fs, "readdirSync"), t.mock.method(fsp, "readdir")];
  const reads = t.mock.method(fsp, "readFile");
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  for (const [source, file, actual, value] of [
    ["game", "StreamingAssets/" + room, "hotfix", "patch"],
    ["base", room, "base", "base"],
    ["hotfix", "Assets/" + room, "hotfix", "patch"],
    ["mdjx", (dlc + room).replaceAll("/", "\\"), "mdjx", "dlc"],
    ["mod", config + room, "mod", "saved"],
    ["mod", "your_mods/Voyage/" + config + room, "mod", "saved"],
  ]) {
    assert.deepEqual(await collect(source, { file }), [[actual, room, value]]);
  }
  put(mod, config + room, "updated");
  assert.deepEqual(await collect("mod", { file: room }), [["mod", room, "updated"]]);
  assert.equal(reads.mock.callCount(), 7);
  assert.deepEqual(listings.map(v => v.mock.callCount()), [0, 0]);
});

test("effective data merges patches once, permits new directories and keeps the original accessible", async t => {
  const { assets, patch, collect, enable } = fixture(t);
  put(assets, room, "old");
  put(assets, "GameModules/Port/ModuleForm.txt", "module");
  put(patch, room, "new");
  put(patch, "GameModules/Island/Room/A.txt", "added");
  put(patch, "GameModules/Island/Room/A.txt.rtmeta", "metadata");
  const scope = { directory: "GameModules/" };
  assert.deepEqual(await collect("game", scope), [
    ["hotfix", "GameModules/Island/Room/A.txt", "added"],
    ["base", "GameModules/Port/ModuleForm.txt", "module"],
    ["hotfix", room, "new"],
  ]);
  assert.equal((await collect("hotfix", scope)).length, 2);
  assert.equal((await collect("base", scope)).length, 2);
  assert.deepEqual(await collect("game", { directory: "GameModules/Island" }), [["hotfix", "GameModules/Island/Room/A.txt", "added"]]);
  enable(0);
  assert.deepEqual(await collect("game", { file: room }), [["base", room, "old"]]);
  await assert.rejects(collect("hotfix", { file: room }));
});

test("ES3 scope includes the extra game records, MDJX's unnamed room and mod voice files", async t => {
  const { assets, patch, mod, collect } = fixture(t);
  const records = ["ArtSpineConfig/Hero.txt", "Mobile/Game/Hero.txt", "ExhibitionMode/Hall.txt",
    "NetworkHallRoom/NetHall.txt", "InternalConfigure.txt", "AllInternaleVoicePackge.txt", "FixData.txt", "SceneTextureFilterName.txt"];
  for (const file of records) put(assets, file, file);
  put(patch, "NetworkHallRoom/NetHall.txt", "new");
  for (const file of ["CustomFileConfig.txt", "SpineAnims/A.atlas.txt", "PluginsConfig/A.txt", "ExtraUGCProject/abc/" + config + room]) {
    put(assets, file, "not game ES3");
    await assert.rejects(collect("game", { file }), RangeError);
  }
  put(patch, "LocalizationData/language.txt", "not ES3");
  const emptyName = "GameModules/Port/Room/.txt";
  put(assets, dlc + emptyName, "unnamed");
  put(mod, config + "Voice/Port/AISpeaker/A/Record.txt", "voice");
  put(mod, config + "Game/Item/22_txt", "item");
  assert.deepEqual((await collect("game")).map(row => row[1]), records.sort());
  assert.deepEqual(await collect("game", { file: records.find(file => file.startsWith("Network")) }), [["hotfix", "NetworkHallRoom/NetHall.txt", "new"]]);
  assert.deepEqual(await collect("mdjx"), [["mdjx", emptyName, "unnamed"]]);
  assert.deepEqual(await collect("mdjx", { file: emptyName }), [["mdjx", emptyName, "unnamed"]]);
  assert.deepEqual(await collect("mod"), [["mod", "Game/Item/22_txt", "item"], ["mod", "Voice/Port/AISpeaker/A/Record.txt", "voice"]]);
});

test("official root records resolve the same way by path and by directory scan", async t => {
  const { assets, patch, collect } = fixture(t);
  const files = ["AllInternaleVoicePackge.txt", "InternalConfigure.txt", "SceneTextureFilterName.txt"];
  for (const file of files) {
    put(assets, file, "base");
    put(patch, file, "updated");
    assert.deepEqual(await collect("game", { file }), [["hotfix", file, "updated"]]);
  }
  assert.deepEqual(await collect("game"), files.map(file => ["hotfix", file, "updated"]));
});

test("source boundaries reject traversal, other projects and linked directories", async t => {
  const { assets, mod, collect } = fixture(t);
  put(assets, room, "not the bound room");
  mkdirSync(join(mod, config, "Empty"), { recursive: true });
  assert.deepEqual(await collect("mod", { directory: "Empty" }), []);
  await assert.rejects(collect("mod", { directory: "Missing" }));
  await assert.rejects(collect("mod", { file: room }));
  for (const file of ["../secret.txt", "C:/file.txt", "/tmp/file.txt", "Game/../secret.txt", "Game/File.png",
    dlc + room, "your_mods/Other/" + config + room]) await assert.rejects(collect("mod", { file }), RangeError);
  symlinkSync(join(assets, "GameModules"), join(mod, config, "GameModules"), "junction");
  await assert.rejects(collect("mod", { file: room }));
  await assert.rejects(collect("mod", { directory: "GameModules/Port" }));
  await assert.rejects(collect("mod"));
});
