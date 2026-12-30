import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";
import { buffTargetFields } from "../.pi/lib/combat-effects.mjs";

const read = (name) => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const buffCatalog = JSON.parse(read("buff-catalog.json"));
const eventCatalog = JSON.parse(read("event-catalog.json"));
for (const k of ["structs", "enums"]) Object.assign(eventCatalog[k], buffCatalog[k]);
const ctx = {
  eventCatalog, buffCatalog, newGameType, gameTypeName, buffTargetFields, structuredClone,
  actionTemplates: { buffCheck: [], buffAction: [] },
  buffTypes: new Map(buffCatalog.types.map(t => [t.id, t])),
  sheetBook: { field: () => ({ templates: {} }), enums: { trigger: {} } },
};
const ui = runInNewContext(["buff-events", "native-events", "buff-params", "event-model", "event-fields"]
  .map(n => read(n + ".js")).join("\n") +
  "\n({ eventModel, eventFields, buffFieldVisible, buffEventRow })", ctx);
const bank = { Item: {} }, model = ui.eventModel([], bank, []);
const list = {}, dialog = { classList: { add() {} } };
const fields = ui.eventFields({
  model, bank, dialog, esc: String, ic: String, modal() {},
  assembly: "MOD.BuffTableData,Project.Scripts.Runtime",
  $: s => s === ".dlist" ? list : s === "#typeQuery" ? { focus() {} } : {},
});
const id = s => "MOD.Buff_" + s;
function menu(root, trigger) {
  fields.chooseBuff(1, () => {}, undefined, root, trigger);
  return list.innerHTML;
}
const visible = (t, k, row) => ui.buffFieldVisible(t, k, row);

test("Buff menus distinguish setup, direct effects and existing-only events", () => {
  const row = ui.buffEventRow({
    Checks: [{ __type: newGameType(id("HitTypeCheck")), DamageTyp: 2 }],
    Funcs: [{ __type: newGameType(id("ForgetBuff")) }],
  });
  assert.equal(row.node.checks[0].spec?.id, id("HitTypeCheck"));
  assert.equal(row.node.children[0].spec, undefined);
  assert.match(menu(true, 91), /状态附加规则/);
  assert.doesNotMatch(menu(false, 91), /状态附加规则/);
  assert.doesNotMatch(menu(true, 2), /状态附加规则|强制闪避|维持角色动作|回收当前角色/);
  assert.match(menu(false, 90), /强制闪避/);
  assert.equal(fields.fresh(id("ForgetBuff")).__type, "MOD.Buff_ForgetBuff,Project.Scripts.Runtime");
});

test("Native action timing and existing character dialogue use their own ES3 slots", () => {
  const play = fields.fresh(id("PlayEffectShowOption"));
  assert.equal(play.EffectShow?.EffectShows.length, 0);
  const grab = fields.fresh(id("GrabRoleOption"));
  assert.equal(grab.GrabEffectShow?.EffectShows.length, 0);
  const pose = fields.fresh(id("StableRoleAnimationOption"));
  const seq = pose.StableAnimationEffectShow;
  assert.equal(seq?.EffectShows.length, 1);
  assert.equal(seq.EffectShows[0].__type, "MOD.PlayRoleAnimationData,Project.Scripts.Runtime");
  assert.ok(seq.EffectShows[0].IsSelf && !seq.EffectShows[0].BackToDefault);
  const say = fields.fresh(id("ShowDialogOption"));
  assert.ok(say.DialogData?.Localization_DesKey);
  assert.ok(say.DialogData.Target_Role.IsUseTriggerElement);
  assert.ok(fields.fresh(id("ShowHUDTextOption")).LocData);
});

test("Round-end executions keep the inactive damage, animation and skill parameters", () => {
  for (const t of [id("CensureJudgmentSettlementOption"), id("WarApostleRoundEndOption")]) {
    const row = { ExecutionSkillId: 136, Damage: 100, ExecutionEffect: { Duration: 2 } };
    assert.equal(visible(t, "Damage", row), false);
    assert.equal(visible(t, "ExecutionEffect", row), false);
    assert.equal(eventCatalog.structs[t].find(f => f.k === "ExecutionSkillId").ref, "MonsterBattleSkill");
    row.ExecutionSkillId = 0;
    assert.equal(visible(t, "Damage", row), true);
    assert.equal(visible(t, "ExecutionEffect", row), true);
    assert.equal(row.Damage, 100);
    assert.equal(row.ExecutionEffect.Duration, 2);
  }
});

test("Mechanical Core and the other five observed rules expose only the relevant fields", () => {
  const t = "MOD.EquipmentRuleData";
  for (const [kind, keys] of [[2, ["Amount"]], [3, ["BuffIds", "FeedbackItemId"]],
    [6, ["Key", "Amount", "Health", "FeedbackItemId"]], [7, ["Health", "BuffId", "Layers", "FeedbackItemId"]],
    [9, []], [20, ["Skills", "BattleSkillIds", "ReplacementSkill"]]]) {
    const row = { Kind: kind, Amount: 3 };
    assert.deepEqual(eventCatalog.structs[t].map(f => f.k)
      .filter(k => visible(t, k, row)).sort(), ["Kind", ...keys].sort());
    assert.equal(row.Amount, 3);
  }
  const transfer = fields.fresh(id("RoleAttrTransferOption"));
  assert.equal(transfer.ReceiveTarget, 29);
  assert.equal(visible(id("RoleAttrTransferOption"), "RoundCounterKey", { OncePerRound: false }), false);
  assert.deepEqual(Object.keys(transfer.Datas), []);
});
