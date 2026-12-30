import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import test from "node:test";
import { hotfixFixture } from "./hotfix-fixture.mjs";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".ts" : specifier, context);
} });
const { TableChecks } = await import("../.pi/lib/native-references.ts");
const { NpcModelIndex } = await import("../.pi/lib/npc-model-check.ts");
const { loadTextParserConfig } = await import("../.pi/lib/native-text-parser.ts");
const { battleCharacter } = await import("../.pi/lib/apply-battle-fields.ts");
const { skillCatalog } = await import("../.pi/lib/character-battle-skills.ts");
const { skillTarget } = await import("../.pi/lib/battle-skill-target.ts");
hooks.deregister();

function put(root, file, data) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
  return path;
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "dp-reference-overlay-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const game = join(dir, "Depersonalization-Release_Data", "StreamingAssets");
  const { configRoot, statePath } = hotfixFixture(t, game);
  writeFileSync(statePath, JSON.stringify({
    launcherContract: 2, appVersion: "4.0.2", platform: "pc", branch: "release", buildId: 611, codeAssetBuildId: 0,
  }));
  const record = (root, file, value) => put(root, "Game/" + file + ".txt", { Data: { value } });
  const mod = join(dir, "Project_Depersonal", "Assets/Resources/Config");
  return { game, patch: configRoot, mod, record };
}

test("validation resolves installed tables, module endings and NPC models from the active configuration", async t => {
  const { game, patch, record } = fixture(t);
  record(game, "Item/same", { ItemId: 1 });
  const item = record(patch, "Item/same", { ItemId: 2 });
  const other = record(game, "Item/original", { ItemId: 3 });
  record(game, "Charator/415", { CharacterId: 415, RoleModeName: "before" });
  const character = record(patch, "Charator/415", { CharacterId: 415, RoleModeName: "after" });
  record(patch, "RoleModel/after", { ModelName: "after" });
  record(game, "MonsterBattleSkill/40", { Id: 40, IsCover: true });
  const skill = record(patch, "MonsterBattleSkill/40", { Id: 40, IsCover: false });
  const module = put(patch, "GameModules/Example/ModuleForm.txt", {
    ModuleRecord: { value: { ModuleKey: "Example", EndingConfig: [{ Key: "New" }] } },
  });
  const q = new TableChecks(), result = { warnings: [], errors: [], partial: false };
  for (const id of [2, 3]) q.references.push({ source: "bag", table: "Item", id });
  q.checkCharacter("npc", 415);
  q.monsterSkillReferences.push({ source: "skills", table: "MonsterBattleSkill", id: 40 });
  q.partnerEndings.push({ source: "unlock", moduleKey: "Example", endingKey: "New" });
  await q.resolve(game, result);
  await new NpcModelIndex().check([{ source: "npc", id: 415, room: { name: "", prefab: "" } }],
    q.characterReferences, q.characterModels, result, game);
  assert.deepEqual(result, { warnings: [], errors: [], partial: false });
  assert.deepEqual(q.references.map(r => r.target), [item, other]);
  assert.equal(q.characterReferences[0].target, character);
  assert.equal(q.monsterSkillReferences[0].target, skill);
  assert.equal(q.partnerEndings[0].target, module);

  const stale = new TableChecks();
  stale.references.push({ source: "bag", table: "Item", id: 1 });
  await stale.resolve(game, result);
  assert.equal(result.errors.length, 1);
  assert.equal(stale.references[0].target, undefined);
});

test("installed editor references use patched characters, buffs and text parser while preserving project precedence", async t => {
  const { game, patch, mod, record } = fixture(t);
  record(game, "Charator/1", { CharacterName: { InputText: "old" } });
  record(patch, "Charator/1", { CharacterName: { InputText: "new" } });
  assert.equal((await battleCharacter(mod, undefined, 1, game)).name, "new");
  put(patch, "Game/MOD_TextParserSaveData.txt", {
    TextParserSaveData: { value: { KeywordCommands: [{ Key: "key", Searchs: ["new"] }] } },
  });
  assert.deepEqual((await loadTextParserConfig(game)).keywords.get("key"), ["new"]);
  record(patch, "Buff/960", { Id: 960, Name: { InputText: "new-buff" } });
  record(patch, "MonsterBattleSkill/1", { Id: 1, TargetSelectDatas: [{ TargetType: 1, Checks: [{
    __type: "BattleSkillEvent.FilterCheck", FilterType: 1, RoleFilter: { RoleFilter: [{ FilterType: 2, BuffId: 960 }] },
  }] }] });
  const skill = skillCatalog(mod, game).lookup("monster", 1);
  assert.match(skillTarget(skill, mod, game).targetLabel, /new-buff/);
  record(mod, "Buff/960", { Id: 960, Name: { InputText: "project-buff" } });
  assert.match(skillTarget(skill, mod, game).targetLabel, /project-buff/);
});
