import test from "node:test";
import assert from "node:assert/strict";
import { profileBook, profileDefinition } from "../.pi/lib/profile-sheets.ts";
import { sheetTextChanges } from "../.pi/lib/sheet-document.ts";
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
test("traits and statuses share lists of attribute changes and extra dice", () => {
  for (const [id, path] of [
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
    ["trait", "CreateEvent.Inherent", "MOD.TraitEvent.ActiveBuffOption"],
    [
      "mythical_item",
      "TriggerEven.Opts",
      "MOD.MythicalItemEven.AddExtraOption",
    ],
    ["explore_skill", "DisplayChecks", "Initiative_BuffCheck"],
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
});
test("numeric buff damage survives a reorder", () => {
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
test("career and combat event links still resolve to their own reference tables", () => {
  for (const id of ["career", "battle_skill", "monster_battle_skill", "magic"]) {
    const book = profileBook(id);
    const targets = { person: "Charator", buff: "Buff", item: "Item", battle: "BattleSkill" };
    if (id !== "career") Object.assign(targets, { skill: "MonsterBattleSkill", magic: "Magic" });
    for (const [lookup, table] of Object.entries(targets))
      assert.equal(book.target({ lookup })?.page, table, id + "." + lookup);
  }
});
test("each career unlock slot distinguishes the two sources of focus checks and effects", () => {
  const book = profileBook("career");
  for (const i of [1, 2, 3]) {
    const check = "FocusSkillCheckData" + i, effect = "FocusSkillEffectData" + i;
    assert.match(book.field(check).help, /专注 1.*技能.*效果/);
    assert.match(book.field(effect).help, /专注 2.*技能.*条件/);
    for (const path of [check + ".CheckData.Checks", effect + ".BaseOpts", effect + ".AdvanceOpts"])
      assert.equal(book.field(path)?.control, "list", path);
  }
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
