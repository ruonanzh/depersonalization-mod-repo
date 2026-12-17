import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { isSupportedFieldControl } = createRequire(import.meta.url)("../editors/depersonalization_mod_page/field-controls.js");

test("combat attributes bind only to the intended scalar controls", () => {
  const accepts = (name, type) => isSupportedFieldControl(type, "characterBattle.20720." + name);
  for (const name of ["CharacterType", "CanControlInBattle"]) assert.ok(accepts(name, "select-one"));
  for (const name of ["Armor", "HP_Extra", "WillPower"]) assert.ok(accepts(name, "number"));
  assert.ok(accepts("DB_Extra", "text"));
  for (const name of ["AI", "Speed", "HP", "MonsterSkillList", "CharacterType", "DB_Extra"])
    assert.equal(accepts(name, "number"), false);
  assert.equal(isSupportedFieldControl("number", "characterBattle.1.2.Armor"), false);
});
