import test from "node:test";
import assert from "node:assert/strict";
import { profileBook, profileDefinition } from "../.pi/lib/profile-sheets.mjs";
import { sheetTextChanges } from "../.pi/lib/sheet-document.mjs";
test("shared effects explain multipliers and what the referenced record does", () => {
  const event = profileBook("battle_random_event");
  assert.match(event.field("EventEffects[].Percent").help, /上限.*向上取整/);
  assert.match(
    event.fields.find((r) => r.short.endsWith(".RoleAttr.Ratio")).help,
    /1\.1.*向下取整/,
  );
  assert.match(profileBook("magic").field("IsCritical").help, /生命上限.*1/);
  for (const id of ["buff", "trait", "career", "battle_skill", "magic"]) {
    const { fields } = profileBook(id);
    const ratios = fields.filter((r) => r.short.endsWith(".RoleAttr.Ratio"));
    if (id === "buff") assert.ok(ratios.length);
    for (const r of ratios) assert.match(r.help, /1\.1.*10%/);
    for (const r of fields)
      assert.doesNotMatch(
        r.help,
        /选择这条配置使用的|选择这条效果可以使用的对象/,
      );
  }
});
const make = (id, path, key) =>
  profileBook(id).newEntry(path, key, {
    owner: {},
    character: { __type: "X,Project.Scripts.Runtime" },
  });
test("native attribute changes use the same lists and extra dice in careers, traits and statuses", () => {
  for (const [id, path] of [
    ["career", "FocusSkillEffectData1.BaseOpts[].SuccessOpts[].Datas"],
    ["trait", "CreateEvent.Inherent[].Datas"],
    ["trait", "CreateEvent.Triggers[].Options[].SuccessOpts[].FailOpts[].Datas"],
    ["buff", "Arrts"],
  ]) {
    const b = profileBook(id);
    for (const key of ["RoleAttr", "RoleExAttr", "RoleSkill", "RoleSystemAttr"]) {
      const list = path + "[]." + key + "s";
      assert.equal(b.field(list)?.control, "list", list);
      assert.equal(make(id, list)?.Type, 0);
      assert.equal(b.field(list + "[].Value").control, "text");
    }
    assert.equal(make(id, path + "[].ExDiceDatas").HeroAttribute.Value, 0);
    const data = { RoleAttr: { Type: 0 }, RoleAttrs: [{ Type: 6, Value: "-15" }] };
    assert.deepEqual(b.childKeys(path + "[]", data), ["RoleAttrs"]);
    data.RoleAttr.Type = 1;
    assert.ok(b.childKeys(path + "[]", data).includes("RoleAttr"));
  }
});
test("trait branches preserve their own targets and nested results", () => {
  const b = profileBook("trait");
  const path = "CreateEvent.Inherent";
  const branch = make("trait", path, "MOD.TraitEvent.CheckOption");
  assert.deepEqual(branch.SuccessOpts, []);
  assert.deepEqual(branch.FailOpts, []);
  assert.equal(branch.AnyReach, false);
  assert.equal(make("trait", path + "[].SuccessOpts", "MOD.TraitEvent.ChangeRoleValueDataOption").TargetType, 1);
  assert.equal(make("career", "FocusSkillEffectData1.BaseOpts", "MOD.Career_RoleAttrChange").TargetType, 0);
  assert.equal(b.field(path + "[].FailOpts[].SuccessOpts[].TargetType").control, "enum");
  assert.equal(b.field(path + "[].FailOpts[].AnyReach").control, "toggle");
  const p = path + "[].FailOpts[]";
  delete branch.CheckSkill;
  assert.ok(b.childKeys(p, branch).includes("CheckSkill"));
  assert.equal(b.field(p + ".CheckSkill").variant, "MOD.TraitEvent.CheckOption");
  assert.equal(b.field(p + ".IsRemove").variant, "MOD.TraitEvent.ChangeRoleValueDataOption");
  assert.equal(Object.hasOwn(branch, "CheckSkill"), false);
});

test("trait 537 counts active kinds on the owner and cannot target allies", () => {
  const b = profileBook("trait"), path = "CreateEvent.Inherent[]";
  const special = { __type: "MOD.TraitEvent.ChangeRoleValueDataOption,Assembly-CSharp",
    TargetType: 1, UseCrazyTraitCount: true, LimitMinimum: true, MinimumValue: 1,
    Datas: [{ RoleSystemAttrs: [{ Type: 8, Value: "-3" }] }] };
  assert.ok(!b.childKeys(path, special).includes("TargetType"));
  assert.match(b.field(path + ".UseCrazyTraitCount").help, /自身.*系统属性/);
  assert.ok(b.childKeys(path, { ...special, UseCrazyTraitCount: false }).includes("TargetType"));
  assert.equal(special.TargetType, 1);
});

test("only offer types accepted by each condition and action list", () => {
  for (const [id, path, kind] of [
    ["buff", "Events[].Checks", "MOD.Buff_SelfBuffCheck"],
    ["buff", "Events[].Funcs", "MOD.Buff_BuffChangeOption"],
    [
      "career",
      "FocusSkillCheckData2.CheckData.Checks",
      "MOD.Career_ValueCheck",
    ],
    [
      "career",
      "FocusSkillEffectData3.AdvanceOpts",
      "MOD.Career_BuffChangeOption",
    ],
    ["trait", "CreateEvent.Inherent", "MOD.TraitEvent.ActiveBuffOption"],
    [
      "mythical_item",
      "TriggerEven.Opts",
      "MOD.MythicalItemEven.AddExtraOption",
    ],
    ["explore_skill", "DisplayChecks", "Initiative_BuffCheck"],
    ["magic", "MagicEffectList[].EffectChecks", "BattleSkillEvent.BuffCheck"],
    [
      "battle_skill",
      "EffectList[].EffectOption",
      "BattleSkillEvent.BuffChangeOption",
    ],
    ["monster_battle_skill", "ShowCheck", "BattleSkillEvent.BuffCheck"],
  ]) {
    assert.equal(
      make(id, path, kind)?.__type,
      kind + ",Project.Scripts.Runtime",
      path,
    );
    assert.equal(make(id, path, "Other.Unknown"), undefined);
  }
});
test("alternate icons and absent damage settings use the correct controls", () => {
  const skill = profileBook("monster_battle_skill");
  assert.equal(
    skill.target(skill.field("MonsterSkillIconReference.Key"), {
      ReferenceType: 1007,
    }).resource,
    1007,
  );
  assert.equal(skill.field("CustomDamage").initial.Value, "1");
  assert.equal(skill.field("DiceConfig").initial.SelfDiceData.CheckType, 1);
  assert.equal(
    profileBook("career").field(
      "FocusSkillEffectData1.BaseOpts[].MonsterSkillId",
    ),
    undefined,
  );
});
test("branches keep family-specific fields and numeric damage survives a reorder", () => {
  const path = "FocusSkillEffectData1.BaseOpts";
  const branch = make("career", path, "MOD.Career_CheckOption");
  assert.deepEqual(branch.SuccessOpts, []);
  assert.equal(
    make("career", path + "[].Checks", "MOD.Career_InSceneCheck").IsInBattle,
    true,
  );
  assert.deepEqual(
    make("career", path + "[].FailOpts", "MOD.Career_ItemChangeOption").ItemIds,
    [],
  );
  const def = profileDefinition("buff");
  const doc = def.open(
    JSON.stringify({
      Data: {
        value: {
          Id: 3,
          Events: [
            {
              Funcs: [
                {
                  __type: "MOD.Buff_WarApostleRoundEndOption,Assembly-CSharp",
                  Damage: 5,
                },
              ],
            },
          ],
        },
      },
    }),
  );
  doc.data.Data.value.Events[0].Funcs.unshift(
    make("buff", "Events[].Funcs", "MOD.Buff_BuffLayerOption"),
  );
  assert.equal(
    JSON.parse(doc.encode()).Data.value.Events[0].Funcs[1].Damage,
    5,
  );
});
test("career and buff list entries are independent and keep opaque actions", () => {
  const b = profileDefinition("career");
  const doc = b.open(
    '{"Data":{"value":{"Id":7,"FocusSkillEffectData2":{"BaseOpts":[{"__type":"Unknown,Assembly-CSharp","value":9223372036854775807}]}}}}',
  );
  const add = () =>
    make(
      "career",
      "FocusSkillEffectData2.BaseOpts",
      "MOD.Career_ItemChangeOption",
    );
  const first = add();
  first.ItemIds.push(11);
  assert.deepEqual(add().ItemIds, []);
  doc.data.Data.value.FocusSkillEffectData2.BaseOpts.unshift(first);
  assert.match(doc.encode(), /9223372036854775807/);
});
for (const [id, type, key, field] of [
  ["trait", "MOD.TraitData", "Id", "Localization_Name"],
  ["item_process", "MOD.ItemProcessData", "Id", "ProcessDes"],
  ["mythical_item", "MOD.MythicalItemData", "Index", "Localization_Name"],
  ["explore_skill", "MOD.ExploreInitiativeSkillData", "Id", "Name"],
  ["magic", "MOD.MagicData", "Id", "Name"],
  ["battle_skill", "MOD.BattleSkillTableData", "Id", "Name"],
  ["monster_battle_skill", "MOD.BattleSkillTableData", "Id", "Name"],
]) {
  test(id + " edits a localized field without rewriting sibling bytes", () => {
    const row = {
      __type: type + ",Assembly-CSharp",
      [key]: 33,
      [field]: { InputText: "old" },
      opaque: 45,
    };
    const raw = JSON.stringify({ Data: { value: row } }, null, 2);
    const doc = profileDefinition(id).open(raw);
    const next = doc.data.Data.value;
    next[field].InputText = "new";
    assert.equal(doc.encode(), raw.replace('"old"', '"new"'));
    assert.equal(sheetTextChanges(id, row, next).length, 1);
  });
}
test("enemy-specific record tags, ingredient lists and mixed battle variants", () => {
  const doc = profileDefinition("monster_battle_skill").open(
    JSON.stringify({
      Data: {
        value: {
          Id: 2,
          __type: "MOD.MonsterBattleSkillTableData,Project.Scripts.Runtime",
        },
      },
    }),
  );
  assert.equal(doc.data.Data.value.Id, 2);
  const scheme = make("item_process", "ItemProcessSchemes");
  assert.deepEqual(scheme.ItemCosta, []);
  assert.equal(
    profileBook("item_process").target(
      profileBook("item_process").field(
        "ItemProcessSchemes[].ItemCosta[].ItemId",
      ),
    ).page,
    "Item",
  );
});
