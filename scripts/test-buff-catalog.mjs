import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => JSON.parse(readFileSync(new URL("../editors/shared/" + file, import.meta.url)));

test("Buff fields use their owning type, including nested lists", () => {
  const { types, structs, enums } = read("buff-catalog.json");
  const field = (t, k) => structs[t].find((f) => f.k === k);
  const ratios = "MOD.Buff_BattleBehaviorDamageAddDataOption";
  assert.equal(field(ratios, "DamageRatio").t, "int");
  assert.equal(field(ratios, "NewDamageRatio").t, "float");
  const disabled = field("MOD.Buff_DisableBuffOption", "Datas");
  assert.ok(disabled.list);
  assert.equal(field(disabled.t, "AlwaysDisable").t, "bool");
  assert.equal(field(disabled.t, "Round").t, "int");
  // Reversal clones both changes before evaluating the current roll.
  for (const key of ["DataA", "DataB"])
    assert.ok(field("MOD.Buff_ReversalExtraDiceBuff", key).def);
  const mode = field("MOD.Buff_ChangeAddOrReducePercentOption", "ChangeType");
  assert.match(enums[mode.t][1][1], /受/);
  assert.ok(types.find((x) => x.id === "MOD.BuffRecordCheck")?.add);
  assert.ok(types.find((x) => x.id === "MOD.Buff_DamageOption")?.add);
  assert.ok(!types.find((x) => x.id === "MOD.Buff_HitTypeCheck").add);
});

test("Existing special effects expose the fields the game reads", () => {
  const { types, structs } = read("buff-catalog.json");
  const fields = (key) => structs["MOD.Buff_" + key];
  assert.ok(types.find((x) => x.id === "MOD.Buff_HitTypeCheck").edit);
  assert.deepEqual(fields("ExchangeOption").map((f) => f.k), ["ItemId"]);
  const cleanup = fields("HostageRemoveBreakFreeSkillOption")[0];
  assert.equal(cleanup.ref, "Buff");
  assert.equal(cleanup.def, 1016); // 1015.txt omits the default.
  const skills = fields("TheKingInYellowSkillOption");
  assert.deepEqual(skills.map((f) => f.ref), ["BattleSkill", "BattleSkill"]);
  assert.ok(!skills.some((f) => f.k === "FailTargetOpt")); // Already in the event tree.
});

test("Every selectable Buff parameter has a control in the combined catalogs", () => {
  const base = read("event-catalog.json"), buff = read("buff-catalog.json");
  // These three lists come from the Buff sheet when the editor is built.
  const known = new Set([
    "int", "float", "string", "bool",
    "MOD.BaseBuffOption+EBuffOptionTargetType", "EBuffTriggerType", "ERoleTag",
  ]);
  for (const source of [base, buff]) {
    for (const key of [...Object.keys(source.enums), ...Object.keys(source.structs)])
      known.add(key);
  }
  for (const item of buff.types) {
    if (item.add || item.edit) assert.ok(buff.structs[item.id], item.id);
  }
  for (const [id, fields] of Object.entries(buff.structs)) {
    for (const { k, t } of fields)
      assert.ok(known.has(t) || t.startsWith("Localization"), id + "." + k + " needs " + t);
  }
});
