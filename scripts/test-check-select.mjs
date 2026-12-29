import test from "node:test";
import assert from "node:assert/strict";
import { profileBook, profileDefinition } from "../.pi/lib/profile-sheets.mjs";

const ctx = { character: { __type: "Example,Assembly-CSharp" } };
for (const [id, root, passType] of [
  ["item_process", "ItemProcessSchemes[].CheckSelectOperationData", "ItemProcessItemAttrSelectPassSelectData"],
  ["relation_skill", "CheckSelectOperation", "ItemAttrSelectPassSelectData"],
  ["explore_skill", "Opts[].Data", "ItemAttrSelectPassSelectData"],
]) {
  test(id + " shares editable skill choices and uses its native paid alternative", () => {
    const book = profileBook(id, { 203: "侦查" });
    const make = (key) => book.newEntry(root + "." + key, undefined, ctx);
    for (const band of ["BestChecks", "GenerallyChecks", "BadChecks"]) {
      const path = root + "." + band;
      assert.equal(book.field(path)?.fixedOrder, false);
      const row = make(band);
      assert.equal(book.field(path + "[].UseCheck.CheckSkillId").control, "enum");
      assert.equal(book.field(path + "[].UseCheck.ExtraDiceValue.DiceCount").control, "integer");
      row.UseCheck.ExtraDiceValue.DiceCount = -5;
      assert.equal(make(band).UseCheck.ExtraDiceValue.DiceCount, 0);
      assert.equal(row.__type, undefined);
    }
    const pass = make("PassSelects");
    assert.equal(pass.__type, passType + ",Assembly-CSharp");
    assert.deepEqual(pass.Items.Ids, []);
    assert.equal(book.field(root + ".PassSelects[].Items.Ids[]").lookup, "item");
    assert.equal(make("PassSelects[].Attrs").IsRandomVaule, false);
  });
}
test("relationship skills only create a check on request and explain the cost cap", () => {
  const book = profileBook("relation_skill");
  assert.deepEqual(book.field("CheckSelectOperation")?.initial, {
    BestChecks: [], GenerallyChecks: [], BadChecks: [], PassSelects: [],
  });
  const choices = book.field("CheckSelectOperation").childrenFor;
  for (const id of [1, 2, 3, 7, 8]) assert.ok(choices({ Id: id }).includes("BestChecks"));
  for (const id of [4, 5, 6, 9, 10]) assert.deepEqual(choices({ Id: id }), []);
  assert.match(book.field("RuleModuleActionCostLimit.LimitCount").help, /仍可使用/);
});
test("changing an exploration check preserves the original results and target filters", () => {
  const book = profileBook("explore_skill");
  const option = book.newEntry("Opts", "CheckSelectInitiativeOption", ctx);
  assert.equal(option?.__type, "CheckSelectInitiativeOption,Assembly-CSharp");
  assert.equal(book.field("Opts[].Data").variant, "CheckSelectInitiativeOption");
  option.ResultData.SuccessOpts.push({ __type: "OtherResult,Assembly-CSharp" });
  option.TargetChecks.push({ __type: "OtherFilter,Assembly-CSharp" });
  const doc = profileDefinition("explore_skill").open(
    JSON.stringify({ Data: { value: { Id: 1, Opts: [option] } } }),
  );
  const data = doc.data.Data.value.Opts[0].Data;
  const entry = book.newEntry("Opts[].Data.BestChecks", undefined, ctx);
  entry.UseCheck.CheckSkillId = 203;
  data.BestChecks.push(entry);
  const saved = JSON.parse(doc.encode()).Data.value.Opts[0];
  assert.deepEqual(saved.ResultData, option.ResultData);
  assert.deepEqual(saved.TargetChecks, option.TargetChecks);
  assert.equal(saved.Data.BestChecks[0].UseCheck.CheckSkillId, 203);
});
