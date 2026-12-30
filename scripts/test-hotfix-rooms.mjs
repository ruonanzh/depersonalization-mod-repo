import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { hotfixFixture } from "./hotfix-fixture.mjs";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { buildRoomCopy } from "../tools/copy-room.ts";
import { searchRooms, resolveIndexedRoom } from "../tools/room-search-index.ts";
import { findSceneTemplate } from "../tools/project-room-records.ts";
import { findSkillBuff } from "../tools/find-skill-buff.ts";

function put(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "dp-room-hotfix-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const assets = join(dir, "Depersonalization-Release_Data", "StreamingAssets");
  const { configRoot, statePath } = hotfixFixture(t, assets);
  const enable = buildId => put(statePath, {
    launcherContract: 2, appVersion: "4.0.2", platform: "pc", branch: "release", buildId, codeAssetBuildId: 0,
  });
  return { assets, configRoot, enable };
}

test("room search and copies retain the room ID and use the effective room after each update", async t => {
  const { assets, configRoot, enable } = setup(t);
  const file = join("GameModules", "Tide", "Room", "Port.txt");
  const room = (name, camera) => ({
    Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "Port",
      Localization_RoomName: { InputText: name }, CameraSize_PC: camera } },
  });
  put(join(assets, file), room("Original", 2));
  const roomId = (await searchRooms(assets, ["Port"])).rooms[0].roomId;
  put(join(configRoot, file), room("Updated", 4));
  put(join(configRoot, "GameModules", "New", "Room", "Pier.txt"), {
    Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "Pier" } },
  });
  for (const [build, name, camera] of [[611, "Updated", 4], [0, "Original", 2], [612, "Updated", 4]]) {
    enable(build);
    const result = await searchRooms(assets, ["Port"]);
    assert.equal(result.total, 1);
    assert.equal(result.rooms[0].roomId, roomId);
    assert.equal(result.rooms[0].source, file);
    assert.equal(result.rooms[0].name, name);
    assert.equal((await searchRooms(assets, ["Pier"])).total, build ? 1 : 0);
    const { choice } = await resolveIndexedRoom(assets, roomId);
    const copy = buildRoomCopy(assets, roomId, "Example", "Dock", choice);
    assert.equal(copy.source, file);
    assert.equal(parseCompatibleEs3(copy.roomText).Room.value.CameraSize_PC, camera);
  }
});

test("installed Buff searches keep DLC distinct and resolve a template even when a hint predates the update", async t => {
  const { assets, configRoot, enable } = setup(t);
  const dlc = join(assets, "DLCUGCProject/Test/Project_Depersonal/Assets/Resources/Config");
  const buff = join("Game", "Buff", "960.txt");
  const template = join("Game", "SceneTemplate", "Dock.txt");
  put(join(assets, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: { ResourceMap: {} } } });
  for (const [dir, name] of [[assets, "Old"], [configRoot, "New"], [dlc, "DLC"]]) {
    put(join(dir, buff), { Data: { value: { Id: 960, Name: { InputText: name } } } });
    put(join(dir, template), { Data: { value: { TemplateName: "Dock", owner: name } } });
  }
  const { hint } = await findSceneTemplate([assets, dlc], "Dock");
  enable(611);
  assert.equal((await findSceneTemplate([assets, dlc], "Dock", hint)).value.owner, "New");
  assert.equal((await findSceneTemplate([dlc, assets], "Dock")).value.owner, "DLC");
  const result = await findSkillBuff(assets, "buff", ["960"]);
  assert.deepEqual(result.candidates.map(c => c.name).sort(), ["DLC", "New"]);
  assert.equal(result.candidates.find(c => c.name === "New").source, buff);
});
