import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { roomIdentity } from "../tools/room-layout.ts";
import { buildRoomCopy } from "../tools/copy-room.ts";

const repo = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(repo, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const { copyRoom, dependencies } = await jiti.import("../.pi/lib/copy-room.ts");
const { editRoom } = await jiti.import("../.pi/lib/edit-room.ts");
const modern = "Project.Scripts.Runtime", legacy = "Assembly-CSharp";

function put(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
}
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "room-assembly-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const gameDir = join(cwd, "game"), mac = process.platform === "darwin";
  const assets = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data", "StreamingAssets");
  put(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  put(join(cwd, "mod-repo.json"), readFileSync(join(repo, "mod-repo.json"), "utf8"));
  put(join(cwd, ".gamer-agent.local.json"), { gameDir });
  put(join(assets, "Game/Charator/345.txt"), { Data: { value: { CharacterId: 345, ModelPathReference: { ReferenceType: 10002, Key: "Test" } } } });
  const modDir = join(cwd, "your_mods", "test");
  mkdirSync(modDir, { recursive: true });
  return { cwd, assets, modDir, entries: [{ type: "custom", customType: "mod", data: { modPath: modDir } }],
    config: join(modDir, "Project_Depersonal/Assets/Resources/Config") };
}
const read = file => parseCompatibleEs3(readFileSync(file, "utf8"));
for (const assembly of [modern, legacy]) {
  test("room copy, module, cover registry and NPC follow " + assembly, async t => {
    const { cwd, assets, modDir, config, entries } = fixture(t);
    const file = join(assets, "GameModules/Source/Room/R.txt");
    put(file, { Room: { __type: "BaseRoomConfig," + assembly, value: {
      __type: "ExploreRoomConfig," + assembly, RoomKey: "R", ModuleKey: "Source", ArtBranchConfig: [{ BranchId: 0 }] } } });
    const request = { modDir, moduleKey: "Shop", roomKey: "Front" };
    await copyRoom(cwd, entries, { ...request, roomId: roomIdentity(assets, file, 0) });
    const target = join(config, "GameModules/Shop/Room/Front.txt");
    const room = read(target), design = room.Design.value;
    assert.equal(room.Room.__type, "BaseRoomConfig," + assembly);
    assert.equal(room.Room.value.__type, "ExploreRoomConfig," + assembly);
    assert.equal(design.components[1].__type, "MapRoomDesignRoot," + assembly);
    assert.equal(design.children[0].children[0].components[1].__type, "MOD_Data_Node," + assembly);
    const { Module } = read(join(config, "GameModules/Shop/ModuleForm.txt"));
    assert.equal(Module.__type, "BaseSheetData," + assembly);
    assert.equal(Module.value.__type, "ModuleConfig," + assembly);
    assert.equal(read(join(config, "InternalConfigure.txt")).ResourceReferenceConfigure.__type, "ResourceReferenceConfigure," + assembly);
    const add = roleKey => editRoom(cwd, entries, { ...request, operations: [
      { op: "place_npc", roleConfigId: 345, roleKey, position: { x: 1, y: 2, z: 0 } },
    ] });
    await add("One");
    const tag = "MOD_Data_Npc," + assembly;
    const npcTags = () => read(target).Design.value.children[0].children.slice(1).map(node => node.components[1].__type);
    assert.deepEqual(npcTags(), [tag]);
    const other = "MOD_Data_Npc," + (assembly === modern ? legacy : modern);
    const original = other.replace(",", ", ");
    put(target, readFileSync(target, "utf8").replace(tag, original));
    await add("Two");
    assert.deepEqual(npcTags(), [original, other]);
  });
}

test("edit_mod_room changes only the target of a direct or nested area travel event", async t => {
  const { cwd, modDir, config, entries } = fixture(t);
  const file = "GameModules/Test/Room/City.txt";
  const enter = assembly => ({ __type: "GamePlayEvent.Transfer.EnterRoomOption," + assembly,
    RoomKey: "船坞", Target_Node: { TargetNodeKey: "大门" } });
  const steps = [enter(legacy), { RoomKey: "城区", Nodes: [{ Opts: [enter(modern)] }] }];
  const room = { Room: { value: { __type: "MapRoomConfig," + modern, ModuleKey: "Test", RoomKey: "City" } },
    Design: { value: { components: [{ __type: "MOD_Data_MapNode," + modern, Key: "码头",
      OptionsDatas: [{ EType: 3, Options: steps }] }] } } };
  put(join(config, file), room);
  const options = ["Design", "value", "components", 0, "OptionsDatas", 0, "Options"];
  const edit = path => editRoom(cwd, entries, { modDir, file, operations: [
    { op: "set", path: [...options, ...path, "RoomKey"], value: "仓库" },
  ] });
  await assert.rejects(edit([1]), /INVALID_PATH/);
  await edit([1, "Nodes", 0, "Opts", 0]);
  steps[1].Nodes[0].Opts[0].RoomKey = "仓库";
  assert.deepEqual(read(join(config, file)), room);
  await edit([0]);
  steps[0].RoomKey = "仓库";
  assert.deepEqual(read(join(config, file)), room);
});

test("copied node uses the source spawn while a retained design root keeps its unknown type", t => {
  const { assets } = fixture(t);
  const file = join(assets, "R.txt");
  put(file, { Room: { value: { __type: "ExploreRoomConfig," + legacy } }, Design: { value: {
    name: "Design", _ES3Ref: "1", transformID: "2", components: [
      { __type: "Transform", _ES3Ref: "2", goID: "1" },
      { __type: "MapRoomDesignRoot,Custom", _ES3Ref: "3", goID: "1" },
    ], children: [{ name: "Birth", components: [
      { __type: "Transform", localPosition: { x: 0, y: 0, z: 0 } },
      { __type: "MOD_Data_Node," + modern, IsBornNode: true },
    ] }],
  } } });
  const copy = buildRoomCopy(assets, "", "Shop", "Front", { file, root: assets, branch: 0 });
  const root = parseCompatibleEs3(copy.roomText).Design.value;
  assert.equal(root.components[1].__type, "MapRoomDesignRoot,Custom");
  assert.equal(root.children[0].children[0].components[1].__type, "MOD_Data_Node," + modern);
});

test("a new registry inherits the copied resource registry declaration", async t => {
  const { assets, config } = fixture(t);
  const root = join(assets, "DLC/Config");
  const tag = "ResourceReferenceConfigure," + modern;
  put(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { __type: tag, value: {
    ResourceMap: { 1021: [{ Key: "Shelf", Path: "Resources/Shelf", Ext: ".png" }] },
  } } });
  put(join(root, "../Shelf.png"), "test");
  const writes = await dependencies(assets, config, { root, resourceRefs: [{ type: 1021, key: "Shelf" }] });
  const output = writes.find(w => w.file === join(config, "InternalConfigure.txt"));
  assert.equal(parseCompatibleEs3(output.bytes.toString()).ResourceReferenceConfigure.__type, tag);
});
