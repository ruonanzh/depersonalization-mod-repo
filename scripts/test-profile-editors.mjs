import test from "node:test";
import assert from "node:assert/strict";
import {
  profileSheets,
  profileBook,
  profileDefinition,
} from "../.pi/lib/profile-sheets.mjs";
import { sheetTextChanges } from "../.pi/lib/sheet-document.mjs";
import { modRecordKey } from "../.pi/lib/mod-index.ts";
const source = (v) => JSON.stringify({ Data: { value: v } });

for (const [id, { type, key, table }] of Object.entries(profileSheets)) {
  test(
    id +
      " preserves unknown ES3 tokens, validates identity and describes every control",
    () => {
      const book = profileBook(id),
        def = profileDefinition(id, book);
      const v = {
        __type: type + ",Assembly-CSharp",
        [key]: id === "role_model" ? "hero" : 19,
      };
      const raw = source({ ...v, unknown: "token" }).replace(
        '"token"',
        "9223372036854775807",
      );
      assert.equal(def.open(raw).encode(), raw);
      assert.throws(() =>
        def.open(source({ ...v, __type: "MOD.ItemData,Assembly-CSharp" })),
      );
      assert.equal(modRecordKey(table, v), v[key]);
      for (const r of book.fields)
        for (const k of Object.keys(book.columns))
          assert.ok(r[k], r.path + " missing " + k);
    },
  );
}
function context(book, character = {}, local = {}) {
  const empty = { values: {} };
  return {
    character,
    owner: {},
    catalog: book.candidates({ base: empty, MDJX: empty }, local),
  };
}
test("Buff trigger IDs keep reserved gaps and integer drafts roll back", () => {
  const b = profileBook("buff");
  assert.equal(b.newEntry("Events", "9", context(b)), undefined);
  assert.equal(b.newEntry("Events", "11", context(b)).EBuffTrigger, 11);
  assert.equal(b.enums.trigger[89], "受伤扣血前");
  const ctx = context(b, {
    __type: "MOD.BuffTableData,Project.Scripts.Runtime",
  });
  const condition = b.newEntry("Events[].Checks", undefined, ctx);
  assert.equal(
    condition.__type,
    "MOD.Buff_BattleRoundCheck,Project.Scripts.Runtime",
  );
  assert.equal(condition.CompareType, 2);
  const effect = b.newEntry("Events[].Funcs", undefined, ctx);
  assert.equal(
    effect.__type,
    "MOD.Buff_ChangeItemOption,Project.Scripts.Runtime",
  );
  assert.deepEqual(effect.ItemIds, []);
  assert.equal(effect.ChangeType, 1);
  assert.equal(b.validate(b.field("Duration"), "1.2", 4).value, 4);
  const d = profileDefinition("buff").open(source({ Id: 1, Duration: 4 }));
  d.data.Data.value.Duration = 1.1;
  assert.throws(d.encode);
});
test("partner reuses character lists, preserves paired unlocks and uses PartnerId", () => {
  const b = profileBook("partner"),
    ctx = context(b, {}, { item: [[-42, "药"]], myth: [[2, "镜"]] });
  assert.equal(b.newEntry("ExItems", "-42", ctx), -42);
  assert.equal(b.newEntry("ItemBagList.Ids", "-42", ctx), -42);
  assert.deepEqual(b.newEntry("MythicalItemList", "2", ctx), {
    Index: 2,
    Grade: 1,
  });
  assert.equal(b.newEntry("EndingKeys", "a", ctx), undefined);
  assert.equal(
    modRecordKey("PartnerData", { PartnerId: 17, CharacterId: 0 }),
    17,
  );
});
test("career separates exploration and battle and tracks nested translations", () => {
  const b = profileBook("career");
  assert.equal(
    b.target(b.field("UnlockSpecialSkillData2.ExploreSkillId")).page,
    "ExploreInitiativeSkill",
  );
  assert.equal(
    b.target(b.field("UnlockSpecialSkillData2.BattleSkillId")).page,
    "BattleSkill",
  );
  const next = {
    FocusSkillEffectData2: { AdvanceLoc: { InputText: "新内容" } },
    FocusSkillCheckData1: { CheckData: { Loc: { InputText: "条件" } } },
  };
  assert.deepEqual(
    sheetTextChanges("career", {}, next).map((x) => x.field),
    ["focus1Condition", "focus2AdvancedEffect"],
  );
  assert.equal(sheetTextChanges("career", next, next).length, 0);
});
test("investigator model selection preserves independent portrait and prefab", () => {
  const b = profileBook("investigator"),
    ctx = context(b, {}, { model: [["hero", "英雄"]] });
  assert.deepEqual(b.select(b.field("RoleModelName"), "hero", ctx), {
    value: "hero",
  });
  assert.equal(b.target(b.field("HeadIconReferenece.Key")).resource, 1001);
  assert.equal(b.target(b.field("RoleModelReference.Key")).resource, 10002);
});
test("role model frame and action pickers use the correct lists", () => {
  const b = profileBook("role_model"),
    v = { AnimationList: [{ Key: "idle" }] },
    ctx = context(b, v, { frame: [["a", "首帧"]] });
  const frame = b.newEntry("AnimationList[].SpriteDatas", "a", ctx);
  assert.deepEqual(frame.AnimSprite, { ReferenceType: 1018, Key: "a" });
  assert.equal(b.select(b.field("DefaultName"), "run", ctx), undefined);
  v.AnimationList.push({ Key: "run" });
  assert.equal(b.select(b.field("DefaultName"), "run", ctx).value, "run");
  assert.equal(b.newEntry("PointPosDatas[].AnimKeys", "run", ctx), "run");
});
