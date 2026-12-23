import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { uniqueKeyToInt } from "../.pi/lib/item-id.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { planBattleFields } = await import("../.pi/lib/apply-battle-fields.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const project = "Project_Depersonal/" + config;
const dlc = "DLCUGCProject/NewDlc/" + project;
const bundle = "ExtraUGCProject/3098816861/" + project;
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "dp-editor-tables-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const game = join(dir, "StreamingAssets");
  async function put(root, file, data) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(data));
    return path;
  }
  async function record(root, table, id, value) {
    return put(root, `Game/${table}/${id}.txt`, { Data: { value } });
  }
  return { dir, game, put, record, mod: join(dir, project), extra: join(game, "ExtraUGCProject/player", project) };
}

function list(kind, ...args) {
  return JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, "../tools/list-" + kind + "-fields.mjs"), ...args]));
}

test("battle list and save use first built-in character and exclude player mods", async t => {
  const { dir, game, put, record, mod, extra } = await fixture(t);
  const path = "GameModules/M/Room/R.txt";
  const room = await put(mod, path, { Room: { value: { RoomKey: "R", ModuleKey: "M" } },
    Design: { value: { Opts: [{ __type: "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp",
      CustomBattleCotent: true, CustomEnemyWave: false, MonsterCfgIds: [1], CanEscape: false }] } } });
  for (const [root, id, name] of [[join(game, dlc), 2, "bear"], [mod, 2, "local"], [extra, 3, "player"],
    [join(game, dlc), 4, "other"], [join(game, bundle), 4, "bundled"]]) {
    await record(root, "Charator", id, { CharacterId: id, CharacterName: { InputText: name }, MonsterSkillList: { Ids: [7] } });
  }
  const { characters } = list("battle", room, "--game", game, "2", "3", "4");
  assert.deepEqual(characters[0], { id: 2, name: "bear", source: "game", sourceType: "dlc",
    sourcePath: dlc + "/Game/Charator/2.txt", skills: [7] });
  assert.equal(characters[1].source, null);
  assert.equal(characters[2].sourceType, "dlc");
  assert.equal(characters[2].name, "other");
  const save = newValue => planBattleFields(dir, new Set([config + "/" + path]),
    [{ field: "battle/M/R/Design.value.Opts[0]/enemy/0", expectedValue: "1", newValue }], game);
  assert.deepEqual(JSON.parse((await save("2")).writes[0].bytes).Design.value.Opts[0].MonsterCfgIds, [2]);
  await assert.rejects(save("3"), /BATTLE_ENEMY_NOT_FOUND: .*cannot resolve character ID 3\. Use find_game_asset with kind=character to check the ID and source\./);
});

test("career items resolve effective DLC IDs and retain project priority", async t => {
  const { game, record, mod, extra } = await fixture(t);
  const id = uniqueKeyToInt("rare");
  const career = await record(mod, "Career", 1, { __type: "MOD.CareerData,Assembly-CSharp", Id: 1, BaseItems: [id, 4, 5] });
  for (const [root, item, name] of [[join(game, dlc), 2, "rare"], [mod, 4, "local"], [join(game, dlc), 4, "dup"], [extra, 5, "player"]]) {
    await record(root, "Item", item, { __type: "MOD.ItemData,Project.Scripts.Runtime", ItemId: item,
      UniqueKey: item === 2 ? "rare" : "", ItemName: { InputText: name } });
  }
  const { itemOptions } = list("career", career, game);
  assert.deepEqual(itemOptions[0], { id, name: "rare", source: "game", sourceType: "dlc", sourcePath: dlc + "/Game/Item/2.txt" });
  assert.equal(itemOptions[1].sourceType, "project");
  assert.equal(itemOptions[2].source, null);
});

test("trait buff references resolve DLC and base game only, excluding Workshop copies", async t => {
  const { game, record, mod, extra } = await fixture(t);
  const trait = await record(mod, "Trait", 1, { __type: "MOD.TraitData,Assembly-CSharp", Id: 1, BuffsLink: [2, 3, 4, 5] });
  for (const [root, id] of [[join(game, dlc), 2], [join(game, bundle), 3], [game, 4], [extra, 5]])
    await record(root, "Buff", id, { Id: id, Name: { InputText: "buff" + id } });
  const { statuses } = list("trait", trait, "--game", game);
  assert.deepEqual(statuses[0], { id: 2, name: "buff2", source: "game", sourceType: "dlc", sourcePath: dlc + "/Game/Buff/2.txt" });
  assert.equal(statuses[1].source, null);
  assert.equal(statuses[2].sourceType, "base_game");
  assert.equal(statuses[3].source, null);
});
