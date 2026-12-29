import assert from "node:assert/strict";
import test from "node:test";
import { profileBook, profileDefinition } from "../.pi/lib/profile-sheets.mjs";

const book = profileBook("buff");
const action = "Events[].Funcs[]";
const empty = { values: {} };
const catalog = book.candidates(
  { base: empty, MDJX: empty },
  {
    person: [[123, "路人"]],
  },
);
const effect = (name) =>
  book.newEntry("Events[].Funcs", "MOD.Buff_" + name, {});

test("a disabled status or a transfer cannot add a role attribute row by sharing the name Datas", () => {
  const path = action + ".Datas";
  for (const type of ["DisableBuffOption", "RoleAttrTransferOption"]) {
    const owner = {
      __type: "MOD.Buff_" + type + ",Project.Scripts.Runtime",
      Datas: [{ Id: 105, AlwaysDisable: true, Round: 1 }],
    };
    assert.equal(book.newEntry(path, undefined, { owner }), undefined);
  }
  const owner = effect("RoleAttrOption");
  assert.equal(book.newEntry(path, undefined, { owner }).RoleAttr.Type, 0);
});

test("a battle action multiplier does not inherit the damage step's decimal control", () => {
  const r = book.field(action + ".DamageRatio");
  const variants = [r?.variant].flat();
  assert.ok(
    !r ||
      (r.variant &&
        !variants.includes("MOD.Buff_BattleBehaviorDamageAddDataOption")),
  );
  const doc = profileDefinition("buff").open(
    JSON.stringify({
      Data: {
        value: {
          Id: 834,
          Events: [
            {
              Funcs: [
                {
                  __type:
                    "MOD.Buff_BattleBehaviorDamageAddDataOption,Assembly-CSharp",
                  DamageRatio: 2,
                  NewDamageRatio: 1.5,
                },
              ],
            },
          ],
        },
      },
    }),
  );
  doc.data.Data.value.Events[0].Funcs.unshift(effect("BuffChangeOption"));
  const saved = JSON.parse(doc.encode()).Data.value.Events[0].Funcs[1];
  assert.deepEqual([saved.DamageRatio, saved.NewDamageRatio], [2, 1.5]);
});

test("Buff triggers and comparison choices follow native IDs, including reserved gaps", () => {
  assert.equal(Object.keys(book.enums.trigger).length, 100);
  assert.equal(book.newEntry("Events", "10", { catalog }), undefined);
  assert.equal(book.newEntry("Events", "101", { catalog }).EBuffTrigger, 101);
  assert.equal(book.enums.buffCheckCompareType[5], "不等于");
  const ctx = book.childKeys("Events[]", { EBuffTrigger: 99 });
  assert.ok(
    ctx.includes("OncePerBattleRecordKey") &&
      ctx.includes("TickWhenRoleSkipsRound"),
  );
  assert.equal(
    book.field(action + ".RecoverAfterAttackOnSuccess")?.control,
    "toggle",
  );
});

test("target fields depend on the selected audience and preserve previously configured values", () => {
  assert.equal(Object.keys(book.enums.buffActionTargetType).length, 32);
  const owner = effect("BuffChangeOption");
  const path = action + ".TargetAddData";
  const data = owner.TargetAddData;
  const names = (TargetType) => book.childKeys(path, data, { TargetType });
  assert.deepEqual(names(7), ["SpecificTagData"]);
  assert.deepEqual(
    book.childKeys(path + ".SpecificTagData", data.SpecificTagData),
    ["Tags", "Not"],
  );
  assert.deepEqual(names(8), ["CharacterIds"]);
  const ctx = { owner: data, catalog };
  data.CharacterIds.push(book.newEntry(path + ".CharacterIds", "123", ctx));
  assert.deepEqual(names(21), ["BuffId"]);
  assert.deepEqual(names(22), ["BuffId"]);
  assert.deepEqual(names(2), ["IncludeDeath"]);
  assert.deepEqual(names(11), []);
  assert.deepEqual(data.CharacterIds, [123]);
  assert.notEqual(effect("BuffChangeOption").TargetAddData, data);
});

test("the attribute section edits lists and old single values at their own paths", () => {
  for (const root of ["Arrts[]", action + ".Datas[]"]) {
    for (const name of [
      "RoleAttr",
      "RoleExAttr",
      "RoleSkill",
      "RoleSystemAttr",
    ]) {
      const singular = book.field(root + "." + name + ".Value");
      const list = root + "." + name + "s";
      assert.equal(book.field(list + "[].Value")?.control, singular.control);
      assert.equal(book.newEntry(list, undefined, {}).Type, 0);
    }
    assert.equal(
      book.field(root + ".ExDiceDatas[].ExploreSkill.Value")?.control,
      "integer",
    );
    const current = { RoleExAttr: { Type: 0 }, RoleExAttrs: [{ Type: 112 }] };
    assert.ok(!book.childKeys(root, current).includes("RoleExAttr"));
    assert.ok(
      book
        .childKeys(root + ".RoleExAttrs[]", current.RoleExAttrs[0])
        .includes("Value"),
    );
    current.RoleExAttr.Type = 102;
    assert.ok(book.childKeys(root, current).includes("RoleExAttr"));
    assert.equal(
      book.field(root + ".ExDiceData.HeroAttribute.Value")?.control,
      "integer",
    );
  }
});
