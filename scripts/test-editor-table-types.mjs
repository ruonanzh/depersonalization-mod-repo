import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { itemDefinitions, planItemFields } = await import("../.pi/lib/apply-item-fields.ts");
const { magicDefinitions, planMagicFields } = await import("../.pi/lib/apply-magic-fields.ts");
const { careerDefinitions, planCareerFields } = await import("../.pi/lib/apply-career-fields.ts");
const { traitDefinitions, planTraitFields } = await import("../.pi/lib/apply-trait-fields.ts");
const { catalogTextFields, planCatalogTextFields } = await import("../.pi/lib/apply-catalog-text-fields.ts");
hooks.deregister();

const cases = [
  ["Item", "ItemData", "ItemId", "ItemName", itemDefinitions, planItemFields],
  ["Career", "CareerData", "Id", "Name", careerDefinitions, planCareerFields],
  ["Magic", "MagicData", "Id", "Name", magicDefinitions, planMagicFields],
  ["Trait", "TraitData", "Id", "Localization_Name", s => traitDefinitions(s, "trait"), planTraitFields],
  ["Buff", "BuffTableData", "Id", "Name", s => traitDefinitions(s, "buff"), planTraitFields],
  ["BattleSkill", "BattleSkillTableData", "Id", "Name"],
  ["MonsterBattleSkill", "BattleSkillTableData", "Id", "Name"],
  ["MonsterBattleSkill", "MonsterBattleSkillTableData", "Id", "Name"],
  ["ExploreInitiativeSkill", "ExploreInitiativeSkillData", "Id", "Name"],
  ["MythicalItem", "MythicalItemData", "Index", "Localization_Name"],
];
const old = "Assembly-CSharp", current = "Project.Scripts.Runtime";
const text = { InputText: "Original" };

for (const [table, type, idKey, property, read, plan] of cases) {
  test(`${table} accepts both assemblies for ${type} and preserves the original tags`, async t => {
    const parent = await mkdtemp(join(tmpdir(), "dp-table-types-"));
    t.after(() => rm(parent, { recursive: true, force: true }));
    const root = join(parent, "Project_Depersonal");
    const paths = new Set(), changes = [];
    for (const [id, assembly] of [[1, old], [2, current]]) {
      const path = `Assets/Resources/Config/Game/${table}/${id}.txt`;
      paths.add(path);
      const row = { __type: `MOD.${type},${assembly}`, [idKey]: id, [property]: text, untouched: 72 };
      const source = JSON.stringify({ Data: { value: row } });
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), source);
      const result = read ? read(source) : catalogTextFields(source, table);
      const field = read ? `${table.toLowerCase()}.${id}.name` : `catalogtext/${table}/${id}/name`;
      assert.ok(result.fields.some(entry => entry.field === field));
      changes.push({ field, expectedValue: text.InputText, newValue: "Updated" });
    }
    const { writes } = await (plan ?? planCatalogTextFields)(parent, paths, changes);
    for (const path of paths) {
      const file = join(root, path);
      const original = JSON.parse(await readFile(file, "utf8")).Data.value;
      const updated = JSON.parse(writes.find(w => w.file === file).bytes).Data.value;
      assert.equal(updated[property].InputText, "Updated");
      assert.deepEqual({ ...updated, [property]: text }, original);
    }
  });
}

test("career item lookup accepts current item tags and nested equipment", async t => {
  const dir = await mkdtemp(join(tmpdir(), "dp-career-item-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const table of ["Item", "Career"]) await mkdir(join(dir, "Game", table), { recursive: true });
  const career = join(dir, "Game/Career/1.txt");
  await writeFile(career, JSON.stringify({ Data: { value: { __type: "MOD.CareerData," + old, Id: 1, BaseItems: [7] } } }));
  for (const type of ["EquipConfigData", "WeaponConfigData"]) {
    const equipment = { __type: "MOD." + type + "," + current, EnableOverrideDesc: true, OverrideDesc: text };
    const source = JSON.stringify({ Data: { __type: "MOD.ItemData," + current, value: { ItemId: 7, ItemName: text, EquipmentConfigData: equipment } } });
    assert.ok(itemDefinitions(source).fields.some(f => f.field === "item.7.effectDescription"));
    await writeFile(join(dir, "Game/Item/7.txt"), source);
  }
  const cli = join(import.meta.dirname, "../tools/list-career-fields.mjs");
  const result = JSON.parse(execFileSync(process.execPath, [cli, career]));
  assert.deepEqual(result.itemOptions, [{ id: 7, name: text.InputText, source: "project",
    sourceType: "project", sourcePath: "Assets/Resources/Config/Game/Item/7.txt" }]);
});

test("catalog and buff errors name the accepted classes and ID fields", () => {
  assert.throws(() => traitDefinitions("{}", "buff"), { message: "TRAIT_RECORD_INVALID: Expected MOD.BuffTableData with an Int32 Id." });
  assert.throws(() => catalogTextFields("{}", "MonsterBattleSkill"), {
    message: "CATALOG_TEXT_RECORD_INVALID: Expected MOD.BattleSkillTableData or MOD.MonsterBattleSkillTableData in MonsterBattleSkill with an Int32 Id.",
  });
  assert.throws(() => catalogTextFields("{}", "MythicalItem"), {
    message: "CATALOG_TEXT_RECORD_INVALID: Expected MOD.MythicalItemData in MythicalItem with an Int32 Index.",
  });
  const wrongTable = JSON.stringify({ Data: { value: { __type: "MOD.MonsterBattleSkillTableData," + current, Id: 1 } } });
  assert.throws(() => catalogTextFields(wrongTable, "BattleSkill"), /CATALOG_TEXT_RECORD_INVALID/);
});
