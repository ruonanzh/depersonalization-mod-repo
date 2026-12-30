import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

// Exercise the shipped panel. Its outer directory must stay specific to the file.
for (const id of ["buff", "item"]) {
  test(id + " opens combat checks and their outcomes inside a story effect", () => {
    const source = ["rules", "definition", "panel"].map(name =>
      readFileSync(new URL("../editors/" + id + "/" + name + ".js", import.meta.url), "utf8")).join("\n");
    const { eventModel, eventFields, battleInsert } = runInNewContext(source + "\n({eventModel,eventFields,battleInsert})", {
      structuredClone, profileCandidates: { id }, itemCandidates: {}, createSheetPanel: () => ({}),
    });
    const check = { __type: "BattleSkillEvent.BuffCheck,Project.Scripts.Runtime", Id: 102 };
    const effect = { __type: "BattleSkillEvent.BuffChangeOption,Project.Scripts.Runtime", BuffId: 857 };
    const branch = { __type: "BattleSkillEvent.CheckOption,Project.Scripts.Runtime",
      Check: check, Opts: [effect], FailOpts: [] };
    const bridge = { __type: "GamePlayEvent.Battle.ConvertToBattleSkillOption,Project.Scripts.Runtime", List: [branch] };
    const original = structuredClone(bridge);
    const opposed = { __type: "GamePlayEvent.Skill.SkillCompareOption,Project.Scripts.Runtime",
      ConfigSucOpt: [bridge], ConfigFailOpt: [] };
    const row = { r: { Opts: [id === "buff" ? opposed : bridge] }, root: "Data.value.Outer", steps: "Opts", title: "效果" };
    const bank = { Item: {}, Buff: { 857: "状态" } };
    const model = eventModel([row], bank, []);
    const node = model.nodes.find(n => n.raw === branch);
    assert.equal(node?.checks[0].raw, check);
    assert.equal(node.branches[0].children[0].spec.id, "BattleSkillEvent.BuffChangeOption");
    const prefix = "Data.value.Outer.Opts[0]" + (id === "buff" ? ".ConfigSucOpt[0]" : "");
    assert.equal(node.branches[1].path, prefix + ".List[0].FailOpts");
    assert.deepEqual(bridge, original);
    const fields = eventFields({ model, bank, tasks: [], assembly: bridge.__type });
    const added = fields.fresh("BattleSkillEvent.BuffChangeOption");
    assert.equal(added.__type, effect.__type);
    assert.equal(node.branches[1].battle, true);
    battleInsert(node.branches[1].native.addEffect, added);
    assert.equal(branch.FailOpts[0], added);
    assert.equal(branch.Opts[0], effect);
  });
}
