import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ModIndex, configRoot } from "../.pi/lib/mod-index.ts";
import { openCharacter } from "../.pi/lib/character-document.mjs";
import { createCharacterBook } from "../.pi/lib/character-fields.mjs";

test("new structured entries require eligible choices and never inherit another row", () => {
  const book = createCharacterBook({ 101: "斗殴" });
  const snapshot = { base: { values: {} }, MDJX: { values: {} } };
  const context = {
    catalog: book.candidates(snapshot, {
      skill: [[31, "反击"]],
      clue: [["a", "线索"]],
    }),
    character: { MonsterSkillList: { Ids: [31] } },
  };
  const fresh = (path, key) => book.newEntry(path, key, context);
  assert.equal(fresh("AI.CommonActions", "skill:99"), undefined);
  assert.equal(fresh("AI.Strategys"), undefined);
  assert.deepEqual(fresh("SkillSets", "101"), { Id: 101, Value: 0 });
  assert.deepEqual(fresh("BattleClueOption.data", "a"), { ClueKey: "a" });
  assert.deepEqual(fresh("BattleTips"), fresh("CharacterNamePool"));
  const first = fresh("AI.CommonActions", "skill:31");
  first.PreferData.Ids.push(12);
  const second = fresh("AI.CommonActions", "skill:31");
  assert.equal(second.Name, "反击");
  assert.deepEqual(second.PreferData.Ids, []);
  assert.equal(second.IsMonster, true);
  assert.equal(second.IsMagic, false);
});

const source = readFileSync(
  new URL(
    "../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/Game/Charator/900301.txt",
    import.meta.url,
  ),
  "utf8",
);
test("real character: change one scalar without rewriting existing ES3", () => {
  const s = source.replace(
    '"Strength": 25',
    '"other": {1: 0, "x": NaN, "_ES3Ref": 9223372036854775807, "a": 1, "a": 2}, "Strength": 25',
  );
  const c = openCharacter(s);
  assert.equal(c.encode(), s);
  c.data.Data.value.Strength = 32;
  assert.equal(c.encode(), s.replace('"Strength": 25', '"Strength": 32'));
  c.data.Data.value.Strength = 25;
  assert.equal(c.encode(), s);
  c.data.Data.value.CharacterName.InputText = "新“人”/x\n";
  assert.equal(
    openCharacter(c.encode()).data.Data.value.CharacterName.InputText,
    "新“人”/x\n",
  );
});
test("schema refuses changed malformed numeric fields but keeps legacy values", () => {
  const c = openCharacter(source);
  c.data.Data.value.Strength = 1.5;
  assert.throws(() => c.encode());
  const original = source.replace('"Strength": 25', '"Strength": 1.5');
  assert.equal(openCharacter(original).encode(), original);
});
test("array insert, move, edit and remove keep untouched tokens and object contents", () => {
  const s =
    '\ufeff{"Data":{"value":{"CharacterId":1,"rows":[{"v": 1, "x": NaN,"i":9223372036854775807},{"v":2}],"a":[1e2, 3]}}}\r\n';
  const c = openCharacter(s),
    { rows, a } = c.data.Data.value;
  rows.reverse();
  rows[1].v = 4;
  rows.push({ key: "x" });
  a.push(2);
  assert.ok(c.encode().includes('{"v": 4, "x": NaN,"i":9223372036854775807}'));
  assert.ok(c.encode().includes("1e2"));
  rows.pop();
  rows.reverse();
  rows[0].v = 1;
  a.pop();
  assert.equal(c.encode(), s);
});
test("reject malformed, ambiguous edited keys and non-character files", () => {
  for (const s of ["{}", source.slice(0, -10), '{"Data":{"value":{"Id":1}}}'])
    assert.throws(() => openCharacter(s));
  const c = openCharacter(
    '{"Data":{"value":{"CharacterId":1,"Strength":3,"Strength":4}}}',
  );
  c.data.Data.value.Strength = 5;
  assert.throws(() => c.encode());
});
test("cross-file links use indexed keys, tables and skill availability", () => {
  const index = new ModIndex();
  index.ingest(configRoot + "Game/Charator/900301.txt", source);
  assert.equal(index.first("Charator", 900301).name, "老太太");
  assert.equal(index.first("Charator", 123), undefined);
  assert.equal(index.first("MonsterBattleSkill", 900301), undefined);
  index.ingest(
    configRoot + "Game/MonsterBattleSkill/7.txt",
    '{"Data":{"value":{"Id":7,"IsCover":true}}}',
  );
  assert.equal(index.selectable("MonsterBattleSkill", 7), false);
  index.ingest(
    configRoot + "Game/RoleModel/custom.txt",
    '{"Data":{"value":{"ModelName":"A","Speaker":"B"}}}',
  );
  assert.equal(index.first("RoleModel", "A").name, "B");
});
test("editor manifest targets only native character txt files", () => {
  const m = JSON.parse(
    readFileSync(
      new URL("../editors/character/.editor.tool.json", import.meta.url),
    ),
  );
  assert.equal(m.mode, "edit");
  assert.equal(m.readScope, "mod");
  assert.deepEqual(m.match, [
    "your_mods/*/Project_Depersonal/Assets/Resources/Config/Game/Charator/*.txt",
  ]);
});
test("sandbox scripts are up to date with ES3, reference and field rules", () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL("build-character-editor.mjs", import.meta.url)),
    "--check",
  ]);
});
