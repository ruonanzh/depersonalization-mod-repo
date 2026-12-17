import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { characterBattlePage } from "../tools/character-battle-page.mjs";

function npc(t, AI = null) {
  const root = mkdtempSync(join(tmpdir(), "dp-combat-page-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "Project_Depersonal/Assets/Resources/Config/Game/Charator");
  mkdirSync(path, { recursive: true });
  const file = join(path, "42.txt");
  const value = {
    __type: "MOD.CharacterData,Assembly-CSharp", CharacterId: 42, CharacterName: { InputText: "<刀剑匠>" },
    CharacterType: 1, Strength: 80, Dexterity: 70, Intelligence: 10, WillPower: 20, Constitution: 30,
    Luck: 0, HP_Extra: 64, MP_Extra: 0, DB_Extra: null, Dodge_Extra: 0, Armor: 2, AutoRecoverHp: 0,
    AutoRecoverMp: 0, CanControlInBattle: false, MonsterSkillList: { Ids: [20205] }, AI,
  };
  writeFileSync(file, JSON.stringify({ Data: { value } }));
  return file;
}

test("character battle page shows derived values and binds only editable source fields", async t => {
  const record = npc(t);
  const { html, filename } = await characterBattlePage(record, undefined, { rolePage: "role-42.modpage.html" });
  assert.equal(filename, "character-battle-42.modpage.html");
  assert.match(html, /href="role-42.modpage.html"/);
  assert.match(html, /&lt;刀剑匠&gt;/);
  assert.match(html, /1D4/);
  assert.match(html, /默认徒手攻击/);
  assert.match(html, /20205/);
  assert.match(html, /name="characterBattle.42.Speed_Extra"[^>]*value="0"/);
  assert.match(html, /name="characterBattle.42.CharacterType"[^>]*>[\s\S]*?value="1" selected>怪物/);
  assert.equal((html.match(/data-field-binding/g) ?? []).length, 16);
  assert.doesNotMatch(html, /name="characterBattle.42.(?:HP|MP|SV|DB|Speed|Dodge|AI)"|<script|<刀剑匠>/);
  await assert.rejects(characterBattlePage(record, undefined, { entry: "../unsafe.modpage.html" }), /PAGE_PATH_INVALID/);
});

test("battle strategies and explicit empty common pool remain read-only", async t => {
  const { html } = await characterBattlePage(npc(t, {
    CommonActions: [], Strategys: [{ Key: "<狂暴>", FixedOrderAction: true, Actions: [
      { IsMonster: true, Id: 20205, Name: "<直拳>", PreferData: { Priority: 16 } }
    ] }]
  }));
  assert.match(html, /&lt;狂暴&gt;/);
  assert.match(html, /固定顺序/);
  assert.match(html, /优先级 16/);
  assert.doesNotMatch(html, /<狂暴>|<直拳>|默认徒手攻击/);
});
