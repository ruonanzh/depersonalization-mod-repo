import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../tools/find-character-item.mjs", import.meta.url));
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-content-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  function write(file, value) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value));
  }
  const assets = join(cwd, "StreamingAssets");
  mkdirSync(join(assets, "GameModules"), { recursive: true });
  write(join(cwd, ".gamer-agent.local.json"), { managedDir: join(cwd, "Managed") });
  const project = join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources");
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { assets, project, run, write };
}

test("NPC search joins a room alias to its scoped definition and separates model from portrait", t => {
  const { assets, project, run, write } = fixture(t);
  for (const [dir, name] of [[assets, "Builtin"], [join(project, "Config"), "Bundled"]]) {
    write(join(dir, "Game/Charator/5.txt"), { Data: { value: { CharacterId: 5, CharacterName: { InputText: name },
      ModelPathReference: { Key: "Default" }, CharacterIconReference: { Key: "Head", ReferenceType: 1001 } } } });
  }
  write(join(project, "Config/GameModules/M/Room/Office.txt"), { Room: { value: { RoomKey: "Office" } },
    Design: { value: { name: "Curator", components: [{ __type: "MOD_Data_Npc,Assembly-CSharp", RoleConfigId: 5,
      RoleKey: "Keeper", ModelRes: { Key: "RoomModel" }, OverrideModelName: "Custom" }] } } });
  write(join(project, "Config/Game/RoleModel/CUSTOM.txt"), { Data: { value: { ModelName: "Custom",
    AnimationList: [{ Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: "Idle1" } }] }] } } });
  const [result] = run("character", "curator").candidates;
  assert.equal(result.name, "Bundled");
  assert.equal(result.portraitKey, "Head");
  assert.equal(result.places[0].modelKey, "RoomModel");
  assert.equal(result.places[0].model.key, "Custom");
  assert.equal(result.places[0].model.idleFrame, "Idle1");
  assert.equal(result.places[0].model.preview, null);
  const frame = join(project, "Texture/Charator/Test/first-frame.png");
  write(frame, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64"));
  write(join(project, "Config/InternalConfigure.txt"), { ResourceReferenceConfigure: { value: {
    RoleModelAnimDatas: [{ Key: "Idle1", Path: "Resources/Texture/Charator/Test/first-frame", Ext: ".png" }],
  } } });
  assert.equal(run("character", "curator").candidates[0].places[0].model.preview.image, frame);
});

test("item search extracts PNG previews, reports typed usage and excludes player directories", t => {
  const { assets, project, run, write } = fixture(t);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64");
  const entry = { Data: { value: { ItemId: 9, ItemName: { InputText: "Fitting" },
    ItemDes: { InputText: "A small glass part" }, IconPathReference: { ReferenceType: 1004, Key: "part" } } } };
  write(join(assets, "Game/Item/9.txt"), entry);
  write(join(assets, "ExtraUGCProject/player/Project_Depersonal/Assets/Resources/Config/Game/Item/9.txt"), entry);
  write(join(project, "Texture/Item/part.txt.rtview"), Buffer.concat([Buffer.from([2, 3]), png, Buffer.from([7])]));
  write(join(assets, "GameModules/RoomTest/Room/Workshop.txt"), { Design: { value: { name: "Bench", components: [
    { __type: "GamePlayEvent.Drop.AddItemOption", Id: 9, Target_Role: { IsHero: true } },
    { NeedItems: { Ids: [9] } }, { __type: "GamePlayEvent.Drop.DeleteItemOption", IdList: [9] }, { RandomNumber: 9 }] } } });
  const output = run("item", "glass");
  assert.equal(output.definitionMatches, 1);
  assert.deepEqual(readFileSync(output.candidates[0].preview.image), png);
  assert.deepEqual(output.candidates[0].places.map(p => p.via).sort(), ["deleteItem", "grant", "required"]);
  assert.equal(run("item", "absent").candidates.length, 0);
});
