import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findSkillBuff } from "../tools/find-skill-buff.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-skill-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value: {
    ResourceMap: { 1006: [{ Key: "icon_skill_dodge", Path: "UI/dodge" }], 1007: [{ Key: "guwu", Path: "UI/buff" }] }
  } } }));
  return { root, put(table, value) {
    const dir = join(root, "Game", table);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, value.Id + ".txt"), JSON.stringify({ Data: { value } }));
  } };
}

test("skill IDs stay table-specific and expose typed icons and nested operations", async t => {
  const { root, put } = fixture(t);
  const ref = { ReferenceType: 1006, Key: "icon_skill_dodge" };
  put("BattleSkill", { Id: 10, Name: { InputText: "闪避" }, CustomSkillElementIconReference: ref,
    BuffsLink: [17], EffectList: [{ Funcs: [{ BuffId: 627, UseCommonEffect: true, CommonEffectId: 9 }] }] });
  put("MonsterBattleSkill", { Id: 10, Name: { InputText: "吞噬" } });
  put("ExploreInitiativeSkill", { Id: 10, Sprite: { ReferenceType: 1007, Key: "guwu" } });
  put("RelationSkill", { Id: 10, RelationSprite: { ReferenceType: 1010, Key: "npcAction" } });
  const result = await findSkillBuff(root, "skill", ["10"]);
  assert.equal(result.shown, 4);
  const byTable = Object.fromEntries(result.candidates.map(c => [c.table, c]));
  assert.equal(byTable.MonsterBattleSkill.name, "吞噬");
  assert.deepEqual(byTable.BattleSkill.icons[0].reference, ref);
  assert.deepEqual(byTable.BattleSkill.buffIds, [17, 627]);
  assert.deepEqual(byTable.BattleSkill.commonEffectIds, [9]);
  assert.equal(byTable.ExploreInitiativeSkill.icons[0].reference.ReferenceType, 1007);
  assert.equal(byTable.RelationSkill.icons[0].reference.ReferenceType, 1010);
  assert.equal((await findSkillBuff(root, "skill", ["闪避"])).assetMatches[0].key, ref.Key);
});

test("buff attributes include single legacy modifiers and current arrays without empty slots", async t => {
  const { root, put } = fixture(t);
  put("Buff", { Id: 627, Name: { InputText: "鼓舞" }, Arrts: [
    { RoleAttr: { Type: 3, Value: "30" }, RoleSkill: { Type: 0, Value: null } },
    { RoleAttrs: [{ Type: 4, Value: "30" }], RoleExAttrs: [{ Type: 112, IsRatio: true, Ratio: 0.1 }] },
  ] });
  const [buff] = (await findSkillBuff(root, "buff", ["鼓舞"])).candidates;
  assert.deepEqual(buff.attributes, [
    { group: "RoleAttr", type: 3, value: "30" },
    { group: "RoleAttrs", type: 4, value: "30" },
    { group: "RoleExAttrs", type: 112, ratio: 0.1 },
  ]);
});

test("buffs retain simplified values, triggers, typed effects and non-standard icon types", async t => {
  const { root, put } = fixture(t);
  put("Buff", { Id: 627, UseSimplifiedConfig: true, PresetData: { BasicConfig: {
    BuffName: "鼓舞", BuffDesc: "恢复意志", Duration: 2, MaxLayer: 3, VisualConfig: { UseFxPrefabFileName: "gold_fx" }
  }, EffectConfig: { EventConfig: { EventQuickConfigs: [{ EBuffTrigger: 14 }] } } },
    IconPathReference: { ReferenceType: 1006, Key: "icon_skill_dodge" } });
  put("Buff", { Id: 2, Name: { InputText: "震慑" }, Duration: 0,
    UseFxPrefab: { FxRes: { ReferenceType: 10001, Key: "FX_Shock" } },
    Events: [{ EBuffTrigger: 7, Funcs: [{ BuffId: 627 }] }] });
  const query = async term => (await findSkillBuff(root, "buff", [term])).candidates[0];
  const b = await query("鼓舞");
  assert.equal(b.icon.ReferenceType, 1006);
  assert.deepEqual([b.duration, b.maxLayer, b.triggers], [2, 3, [14]]);
  assert.equal((await query("gold_fx")).id, 627);
  assert.equal((await query("恢复意志")).id, 627);
  const full = await query("FX_Shock");
  assert.deepEqual(full.buffIds, [627]);
  assert.deepEqual(full.effects[0], { ReferenceType: 10001, Key: "FX_Shock" });
  assert.equal(full.duration, 0);
});
