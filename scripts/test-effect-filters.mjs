import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { profileBook, profileDefinition } from "../.pi/lib/profile-sheets.mjs";

const career = "MOD.Career_FilterCheck";
const skill = "BattleSkillEvent.FilterCheck";
const trait = "MOD.TraitEvent.Trait_FilterCheck";
const entry = (kind, path, type) => profileBook(kind).newEntry(path, type, {
  owner: {}, character: { __type: "Sheet,Project.Scripts.Runtime" },
});

test("Filter conditions belong to the owning game type, including career effect branches", () => {
  for (const [kind, path, type] of [
    ["career", "FocusSkillCheckData2.CheckData.Checks", career],
    ["career", "FocusSkillEffectData1.BaseOpts[].Checks", career],
    ["career", "FocusSkillEffectData3.AdvanceOpts[].Checks", career],
    ["battle_skill", "ShowCheck", skill],
    ["monster_battle_skill", "EffectList[].EffectChecks", skill],
    ["magic", "MagicEffectList[].EffectChecks", skill],
    ["trait", "CreateEvent.Inherent[].Checks", trait],
    ["trait", "WakeEvent.Triggers[].Options[].Checks", trait],
  ]) {
    const row = entry(kind, path, type);
    assert.equal(row?.__type, type + ",Project.Scripts.Runtime", path);
    assert.equal(entry(kind, path, "MOD.Buff_FilterCheck"), undefined);
    assert.equal(row.FilterType, 1);
    assert.equal(row.CompareType, 4);
    assert.equal(row.CompareValue, 1);
    row.SelfItemFilter.ItemFilter.push({ ItemId: 7 });
    assert.deepEqual(entry(kind, path, type).SelfItemFilter.ItemFilter, []);
  }
});

test("The same parameter sheet switches between role, item and trait without replacing the original condition type", () => {
  const load = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
  const buff = JSON.parse(load("buff-catalog.json"));
  const label = {};
  let open, target, updates = 0;
  const env = {
    gameTypeName: t => t?.split(",")[0],
    eventCatalog: { structs: buff.structs, enums: JSON.parse(load("event-catalog.json")).enums },
    document: { getElementById: () => label },
    actions: [], esc: String, sync() { updates++; },
    btn(label, fn) { open = fn; return label; },
    openEventParameters(spec, value, apply) { target = { spec, value, apply }; },
  };
  vm.runInNewContext(load("buff-params.js") + "\n" + load("effect-filters.js"), env);
  assert.equal(env.effectFilterControl({ v: { __type: "BattleSkillEvent.GoodSkillFilterCheck,Assembly-CSharp" } }), undefined);
  const original = entry("career", "FocusSkillCheckData2.CheckData.Checks", career);
  original.__type = career + ",Assembly-CSharp";
  original.Id = "same-id";
  original.SceneAddFilter = [17];
  original.RoleFilter.RoleFilter.push({ FilterType: 18, RoleId: 9, Unknown: 2 });
  const doc = profileDefinition("career").open(JSON.stringify({ Data: { value: {
    __type: "MOD.CareerData,Assembly-CSharp", Id: 7,
    FocusSkillCheckData2: { CheckData: { Checks: [original] } },
  } } }));
  const v = doc.data.Data.value.FocusSkillCheckData2.CheckData.Checks[0];
  assert.match(env.effectFilterControl({ v }), /人物数量大于等于1.*编辑筛选条件/);
  open();
  assert.equal(target.value, v);
  for (const key of ["RoleFilter", "SelfItemFilter", "SelfTraitFilter"]) {
    const index = ["", "RoleFilter", "SelfItemFilter", "SelfTraitFilter"].indexOf(key);
    assert.equal(env.buffFieldVisible(target.spec.id, key, { FilterType: index }), true);
    assert.equal(env.buffFieldVisible(target.spec.id, key, { FilterType: index % 3 + 1 }), false);
  }
  target.apply({ ...structuredClone(v), FilterType: 2, SelfItemFilter: { ItemFilter: [{ FilterType: 0, ItemId: 30 }] } });
  assert.equal(updates, 1);
  assert.equal(label.textContent, "自身物品数量大于等于1");
  assert.deepEqual(JSON.parse(doc.encode()).Data.value.FocusSkillCheckData2.CheckData.Checks[0],
    { ...original, FilterType: 2, SelfItemFilter: { ItemFilter: [{ FilterType: 0, ItemId: 30 }] } });
});
