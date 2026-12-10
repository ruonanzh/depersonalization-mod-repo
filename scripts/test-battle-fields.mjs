import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { battleCharacter, battleDefinitions, planBattleFields } = await import("../.pi/lib/apply-battle-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const mod = "your_mods/Battle Test";
const directory = "NIZHUAISHAOHUAN";
const overview = `${mod}/.preview/overview.modpage.html`;
const pageName = "battle.modpage.html";
const page = `${mod}/.preview/${pageName}`;
const roomFile = name => `${config}/GameModules/${directory}/Room/${name}.txt`;
const character = id => `${config}/Game/Charator/${id}.txt`;
const skill = `${config}/Game/MonsterBattleSkill/20203.txt`;
const change = (field, expectedValue, newValue) => ({ field, expectedValue, newValue });
const packet = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);
const type = "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp";
const loc = InputText => ({ InputText, TarKey: "", SheetKey: "" });

async function put(root, name, content) {
  const file = join(root, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2));
}

test("battle page changes one enemy position and escape atomically and rejects unsafe slot edits", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-battle-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const project = join(cwd, mod, "Project_Depersonal");
  const options = [
    { __type: type, CustomBattleCotent: true, CustomEnemyWave: false, MonsterCfgIds: [20719, 20720, 20719], Target_EnemyKeys: [], CanEscape: false,
      ConfigSuc_Opt: [{ __type: "GamePlayEvent.Record.SetClueStateOption,Assembly-CSharp", SetMultiple: true, data: [{ ClueKey: "妖刀千鸟" }] }],
      ConfigFail_Opt: [], ConfigEscape_Opt: [] },
    { __type: type, CustomBattleCotent: true, CustomEnemyWave: true, MonsterCfgIds: [20719], CanEscape: false },
    { __type: type, CustomBattleCotent: false, MonsterCfgIds: [20719], CanEscape: false },
  ];
  const room = { Room: { value: { __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "神社", ModuleKey: directory } },
    Design: { value: { Opts: options, OptLines: [structuredClone(options[0])] } } };
  await put(project, roomFile("SHENSHE"), room);
  await put(project, `${config}/GameModules/${directory}/ModuleForm.txt`, {
    Module: { value: { ModuleKey: directory, Stages: [{ Rooms: [{ ModuleKey: directory, DataKey: "SHENSHE" }] }] } },
    ModuleRecord: { value: { ChaptClueConfigs: [{ ClueKey: "妖刀千鸟" }] } },
  });
  for (const [id, name] of [[20719, "学徒"], [20720, "刀剑匠"], [20721, "靶标"]])
    await put(project, character(id), { Data: { value: { __type: "MOD.CharacterData,Assembly-CSharp", CharacterId: id, CharacterName: loc(name),
      MonsterSkillList: { Type: 9, Ids: id === 20720 ? [20203] : [] } } } });
  await put(project, skill, { Data: { value: { __type: "MOD.BattleSkillTableData,Assembly-CSharp", Id: 20203, IsCover: false } } });
  await put(cwd, page, '<body><a href="overview.modpage.html">返回</a></body>');
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  async function save(id, changes) {
    const request = { id, sourcePage: pageName, changes };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request })}</script>`);
    await applyFieldPage(cwd, bind, `${overview} ${id}`);
    return packet(await readFile(join(cwd, overview), "utf8"));
  }
  const read = file => readFile(join(project, file), "utf8");
  const enemy = (action, index) => `battle/${directory}/SHENSHE/Design.value.Opts[${action}]/enemy/${index}`;
  const escape = `battle/${directory}/SHENSHE/Design.value.Opts[0]/escape`;
  const before = [await read(character(20720)), await read(skill)];
  const good = await save("edit", [change(enemy(0, 0), "20719", "20721"), change(escape, "false", "true")]);
  assert.equal(good.result.status, "saved", good.result.message);
  const expected = structuredClone(room);
  expected.Design.value.Opts[0].MonsterCfgIds[0] = 20721;
  expected.Design.value.Opts[0].CanEscape = true;
  const saved = await read(roomFile("SHENSHE"));
  assert.equal(saved, JSON.stringify(expected, null, 2));
  const pageBefore = await readFile(join(cwd, page), "utf8");
  assert.deepEqual(packet(pageBefore).saved, { [enemy(0, 0)]: "20721", [escape]: "true" });
  const invalid = await save("missing", [change(escape, "true", "false"), change(enemy(0, 0), "20721", "2147483647")]);
  assert.match(invalid.result.message, /BATTLE_ENEMY_NOT_FOUND.*\/enemy\/0.*2147483647/);
  for (const action of [1, 2]) {
    const wrongMode = await save(`mode-${action}`, [change(enemy(action, 0), "20719", "20721")]);
    assert.match(wrongMode.result.message, /BATTLE_FIELD_NOT_FOUND/);
  }
  const generated = await save("generated", [change(`battle/${directory}/SHENSHE/Design.value.OptLines[0]/escape`, "false", "true")]);
  assert.match(generated.result.message, /BATTLE_FIELD_NOT_FOUND/);
  const stale = await save("stale", [change(enemy(0, 0), "20719", "20720")]);
  assert.match(stale.result.message, /BATTLE_FIELD_CONFLICT/);
  assert.equal(await read(roomFile("SHENSHE")), saved);
  assert.equal(await readFile(join(cwd, page), "utf8"), pageBefore);
  assert.deepEqual([await read(character(20720)), await read(skill)], before);
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("Reverse Summon shrine retains the swordsmith's skill and win clue, and the range lists all repeated positions", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-battle-workshop-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const project = join(cwd, "Project_Depersonal"), src = rel => join(workshop, rel.slice(config.length + 1));
  const files = [roomFile("SHENSHE"), roomFile("DEXIABACHANG"), character(20719), character(20720), character(20721), skill];
  const original = new Map();
  for (const file of files) {
    const content = await readFile(src(file));
    original.set(file, content);
    await put(project, file, content);
  }
  const shrine = original.get(files[0]).toString();
  const { encounters } = battleDefinitions(shrine, directory, "SHENSHE");
  const duel = encounters.find(encounter => encounter.enemies.map(enemy => enemy.id).join(",") === "20719,20720,20719");
  assert(duel);
  assert.match(JSON.stringify(duel.outcomes.win), /妖刀千鸟/);
  const cli = fileURLToPath(new URL("../tools/list-battle-fields.mjs", import.meta.url));
  const listed = JSON.parse(execFileSync(process.execPath, [cli, join(project, files[0]), duel.location, "20721"], { encoding: "utf8" }));
  assert(listed.encounters.find(value => value.location === duel.location));
  assert(listed.characters.find(value => value.id === 20720).skills.includes(20203));
  assert.equal(listed.characters.find(value => value.id === 20721).name, "靶标");
  const range = battleDefinitions(original.get(files[1]).toString(), directory, "DEXIABACHANG").encounters.find(row => row.label === "靶标血量：100");
  assert(range);
  assert.deepEqual(range.enemies.map(enemy => enemy.id), [20721, 20721, 20721]);
  assert.equal(new Set(range.enemies.map(enemy => enemy.field)).size, 3);
  const paths = new Set(files);
  const plan = await planBattleFields(cwd, paths, [change(duel.enemies[0].field, "20719", "20721"), change(duel.escapeField, "false", "true")]);
  assert.equal(plan.writes.length, 1);
  const next = plan.writes[0].bytes.toString(), after = battleDefinitions(next, directory, "SHENSHE").encounters.find(row => row.location === duel.location);
  assert.deepEqual(after.enemies.map(enemy => enemy.id), [20721, 20720, 20719]);
  assert.equal(after.canEscape, true);
  assert.deepEqual(after.outcomes, duel.outcomes);
  const patch = parseEs3(next), pristine = parseEs3(shrine);
  const action = (data, location) => location.replace(/\[(\d+)\]/g, ".$1").split(".").reduce((row, key) => row[key], data);
  action(pristine, duel.location).MonsterCfgIds[0] = 20721;
  action(pristine, duel.location).CanEscape = true;
  assert.deepEqual(patch, pristine);
  await assert.rejects(planBattleFields(cwd, paths, [change(duel.enemies[0].field, "20719", "2147483647")]), /BATTLE_ENEMY_NOT_FOUND/);
  if (assets) {
    assert.equal((await battleCharacter(project, paths, 1, assets)).source, "game");
    const gameEnemy = await planBattleFields(cwd, paths, [change(duel.enemies[0].field, "20719", "1")], assets);
    assert.equal(action(parseEs3(gameEnemy.writes[0].bytes.toString()), duel.location).MonsterCfgIds[0], 1);
  }
  for (const [path, bytes] of original) assert.deepEqual(await readFile(src(path)), bytes);
});
