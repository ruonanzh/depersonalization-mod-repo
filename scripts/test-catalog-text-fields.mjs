import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(?:ts|cjs)$/u.test(specifier) ? specifier + ".ts" : specifier, context);
} });
const { catalogTextFields, isCatalogTextField, planCatalogTextFields } = await import("../.pi/lib/apply-catalog-text-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { es3Document } = await import("../.pi/lib/es3-document.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const config = "Assets/Resources/Config";
const cases = [
  { table: "BattleSkill", id: 20206, originalBook: "BattleSkill", fields: { name: "Name", description: "Description", effectDescription: "EffectDesc" } },
  { table: "MonsterBattleSkill", id: 20203, originalBook: "BattleSkill", fields: { name: "Name", description: "Description", effectDescription: "EffectDesc" } },
  { table: "ExploreInitiativeSkill", id: 720901, originalBook: "ExploreInitiativeKey", fields: { name: "Name", description: "Des" } },
  { table: "MythicalItem", id: 420, originalBook: "MythicalItemKey", fields: { name: "Localization_Name", description: "Localization_Des", effectDescription: "Localization_Effct" } },
];

async function put(root, relative, data) {
  const file = join(root, relative);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

test("Reverse Summon catalog text saves the native record and matching Chinese translations", { skip: !workshop }, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-catalog-text-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal");
  const originals = new Map();
  const paths = new Set();
  const edits = [];
  for (const { table, id, originalBook, fields } of cases) {
    const source = `Game/${table}/${id}.txt`;
    const path = `${config}/Game/${table}/${table === "BattleSkill" ? "local-copy" : id}.txt`;
    const original = await readFile(join(workshop, source));
    const record = parseEs3(original.toString()).Data.value;
    const definition = catalogTextFields(original.toString(), table);
    assert.equal(definition.id, id);
    assert.equal(definition.table, table);
    assert.deepEqual(definition.fields, Object.entries(fields).map(([key, property]) => ({
      field: `catalogtext/${table}/${id}/${key}`, property, text: record[property].InputText ?? "",
    })));
    for (const { field, text, property } of definition.fields) {
      assert.ok(isCatalogTextField(field));
      edits.push({ field, expectedValue: text, newValue: `  编辑 ${property}\n<铜> & 「本地化」  ` });
    }
    const book = `GameModules/Localization_${originalBook}.xlsx`;
    const bookPath = `${config}/${book}`;
    if (!paths.has(bookPath)) {
      const workbook = await readFile(join(workshop, book));
      await put(root, bookPath, workbook);
      originals.set(bookPath, { source: book, bytes: workbook });
      paths.add(bookPath);
    }
    await put(root, path, original);
    paths.add(path);
    originals.set(path, { source, bytes: original });
  }

  const cli = fileURLToPath(new URL("../tools/list-catalog-text-fields.mjs", import.meta.url));
  const sample = `${config}/Game/BattleSkill/local-copy.txt`;
  const listed = JSON.parse(execFileSync(process.execPath, [cli, join(root, sample)], { encoding: "utf8" }));
  assert.deepEqual(listed, catalogTextFields(originals.get(sample).bytes.toString(), "BattleSkill"));

  const plan = await planCatalogTextFields(parent, paths, edits);
  assert.equal(plan.writes.length, cases.length * 2);
  assert.deepEqual(new Map(plan.changes.map(({ field, after }) => [field, after])), new Map(edits.map(({ field, newValue }) => [field, newValue])));
  for (const row of plan.writes) await writeFile(row.file, row.bytes);
  for (const { table, id, fields } of cases) {
    const file = `${config}/Game/${table}/${table === "BattleSkill" ? "local-copy" : id}.txt`;
    const old = parseEs3(originals.get(file).bytes.toString());
    const newBytes = await readFile(join(root, file), "utf8");
    const saved = parseEs3(newBytes);
    const newBook = `${config}/GameModules/Localization_${table}_${id}.xlsx`;
    const [header, ...rows] = await readEndingWorkbook(join(root, newBook));
    assert.equal(plan.workbookChecks.some(row => row.file === newBook), true);
    for (const [key, property] of Object.entries(fields)) {
      const original = old.Data.value[property], updated = saved.Data.value[property];
      const edit = edits.find(change => change.field === `catalogtext/${table}/${id}/${key}`);
      assert.equal(updated.InputText, edit.newValue);
      assert.match(updated.TarKey, /^dp_catalog_text_[a-f0-9]+$/);
      assert.notEqual(updated.TarKey, original.TarKey);
      assert.equal(rows.find(row => row[0] === updated.TarKey)[header.indexOf("Chinese")], edit.newValue);
      old.Data.value[property] = { ...original, InputText: edit.newValue, TarKey: updated.TarKey };
    }
    assert.deepEqual(saved, old);
  }
  const beforeStale = await readFile(join(root, sample));
  const first = edits[0];
  await assert.rejects(planCatalogTextFields(parent, paths, [first]), /CATALOG_TEXT_FIELD_CONFLICT/);
  await assert.rejects(planCatalogTextFields(parent, paths, [{ ...first, field: first.field.replace(/name$/, "id") }]), /CATALOG_TEXT_INVALID/);
  assert.deepEqual(await readFile(join(root, sample)), beforeStale);
  for (const [path, { source, bytes }] of originals) {
    assert.deepEqual(await readFile(join(workshop, source)), bytes);
    if (path.includes("/GameModules/")) assert.deepEqual(await readFile(join(root, path)), bytes);
  }
});

test("catalog identity uses the native integer and table and preserves shared translation rows", async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-catalog-identity-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal");
  const player = `${config}/Game/BattleSkill/alternate-file-name.txt`;
  const enemy = `${config}/Game/MonsterBattleSkill/90.txt`;
  const originalBook = `${config}/GameModules/Localization_Shared.xlsx`;
  const source = '{"Data":{"__type":"MOD.BattleSkillTableData,Assembly-CSharp","value":{"Id":90,' +
    '"Name":{"InputText":"旧名字","TarKey":"shared"},"Description":{"InputText":null},' +
    '"EffectDesc":{"InputText":"旧效果","Characteristic":"special"},"Unknown":9223372036854775807}}}';
  const oldRows = [["Key", "Chinese", "English"], ["shared", "旧名字", "Old Name"]];
  const originalBookBytes = profileLocalizationWorkbook(oldRows);
  const paths = new Set([player, enemy, originalBook]);
  await put(root, player, source);
  await put(root, enemy, source);
  await put(root, originalBook, originalBookBytes);
  const field = "catalogtext/BattleSkill/90/name";
  const change = { field, expectedValue: "旧名字", newValue: "新名字" };

  for (const malformedId of ['"90"', "9e1", "90.0", "2147483648"]) {
    const malformed = source.replace('"Id":90', `"Id":${malformedId}`);
    assert.throws(() => catalogTextFields(malformed, "BattleSkill"), /CATALOG_TEXT_RECORD_INVALID/);
  }
  const wrongType = source.replace("MOD.BattleSkillTableData", "MOD.MythicalItemData");
  assert.throws(() => catalogTextFields(wrongType, "BattleSkill"), /CATALOG_TEXT_RECORD_INVALID/);
  const duplicate = `${config}/Game/BattleSkill/duplicate.txt`;
  await put(root, duplicate, source);
  await assert.rejects(planCatalogTextFields(parent, new Set([...paths, duplicate]), [change]), /CATALOG_TEXT_RECORD_INVALID/);
  await assert.rejects(planCatalogTextFields(parent, paths, [{ ...change, field: field.replace("90", "91") }]), /CATALOG_TEXT_RECORD_NOT_FOUND/);
  await assert.rejects(planCatalogTextFields(parent, paths, [{ ...change, field: field.replace("name", "effectDescription") }]), /CATALOG_TEXT_FIELD_NOT_FOUND/);
  const plan = await planCatalogTextFields(parent, paths, [change]);
  assert.equal(plan.writes.length, 2);
  assert.equal(plan.writes[0].file, join(root, player));
  const after = plan.writes[0].bytes.toString();
  const updated = parseEs3(after).Data.value.Name;
  const withoutName = serialized => {
    const doc = es3Document(serialized, true);
    const [start, end] = doc.fields.get(doc.data.Data.value).get("Name");
    return serialized.slice(0, start) + serialized.slice(end);
  };
  assert.equal(withoutName(after), withoutName(source));
  assert.deepEqual(plan.workbookChecks[0].rows, [["Key", "Chinese", "English"], [updated.TarKey, "新名字", "Old Name"]]);
  assert.equal(await readFile(join(root, enemy), "utf8"), source);
  assert.deepEqual(await readFile(join(root, originalBook)), originalBookBytes);
});
