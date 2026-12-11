import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { planCareerFields, careerDefinitions } = await import("../.pi/lib/apply-career-fields.ts");
const { planTraitFields, traitDefinitions } = await import("../.pi/lib/apply-trait-fields.ts");
const { planQuestFields, questDefinitions } = await import("../.pi/lib/apply-quest-fields.ts");
const { planAreaMapFields, areaMapPoints } = await import("../.pi/lib/apply-area-map-fields.ts");
const { planItemFields, itemDefinitions } = await import("../.pi/lib/apply-item-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const config = "Assets/Resources/Config";
const moduleDir = "NIZHUAISHAOHUAN";
const options = { skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory." };

async function fixture(t, files) {
  const parent = await mkdtemp(join(tmpdir(), "dp-page-localized-details-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const snapshots = new Map(await Promise.all(files.map(async file => [file, await readFile(join(workshop, file))])));
  for (const [file, bytes] of snapshots) {
    const dest = join(project, config, file);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, bytes);
  }
  return { parent, project, snapshots, paths: new Set(files.map(file => `${config}/${file}`)) };
}

function valueAt(doc, keys) {
  return keys.reduce((value, key) => value?.[key], doc);
}

async function verify(t, { files, edits, define, planner, conflict }) {
  const { parent, project, paths, snapshots } = await fixture(t, files);
  const requests = edits.map(({ file, route, field }, index) => {
    const before = snapshots.get(file).toString("utf8");
    const slot = typeof route === "function" ? route(parseEs3(before)) : valueAt(parseEs3(before), route);
    assert.ok(slot?.InputText, field);
    const disclosed = define(before, file).find(row => row.field === field);
    assert.equal(disclosed?.value ?? disclosed?.text, slot.InputText, field);
    return { field, expectedValue: slot.InputText, newValue: `本地校验 ${index + 1}：\n${slot.InputText}` };
  });
  const plan = await planner(parent, paths, requests);
  assert.deepEqual(plan.changes, requests.map(({ field, newValue }) => ({ field, after: newValue })));
  for (const file of new Set(edits.map(edit => edit.file))) {
    const before = parseEs3(snapshots.get(file).toString("utf8"));
    const dest = join(project, config, file);
    const output = plan.writes.find(write => write.file === dest);
    assert.ok(output?.bytes, file);
    const after = parseEs3(output.bytes.toString("utf8"));
    for (const [index, edit] of edits.entries()) {
      if (edit.file !== file) continue;
      const locate = typeof edit.route === "function" ? edit.route : (doc => valueAt(doc, edit.route));
      const saved = locate(after), original = locate(before);
      assert.notEqual(saved.TarKey, original.TarKey, edit.field);
      assert.match(saved.TarKey, /^dp_/);
      assert.equal(saved.InputText, requests[index].newValue, edit.field);
      const workbook = plan.workbookChecks.find(check => check.rows.some(row => row[0] === saved.TarKey));
      assert.ok(workbook, edit.field);
      const book = plan.writes.find(write => write.file === join(project, workbook.file));
      await mkdir(dirname(book.file), { recursive: true });
      await writeFile(book.file, book.bytes);
      const rows = await readEndingWorkbook(book.file);
      assert.equal(rows.find(row => row[0] === saved.TarKey)[rows[0].indexOf("Chinese")], saved.InputText);
      Object.assign(original, saved);
    }
    assert.deepEqual(after, before, file);
    await writeFile(dest, output.bytes);
  }
  await assert.rejects(planner(parent, paths, [requests[0]]), conflict);
  for (const [file, raw] of snapshots) assert.deepEqual(await readFile(join(workshop, file)), raw, file);
}

test("check and save the nine hacker career focus texts", options, async t => {
  const file = "Game/Career/720002.txt";
  await verify(t, { files: [file], define: source => careerDefinitions(source).fields, planner: planCareerFields,
    conflict: /CAREER_FIELD_CONFLICT/u, edits: [1, 2, 3].flatMap(index => [
      [`focus${index}Condition`, `FocusSkillCheckData${index}`, "CheckData", "Loc"],
      [`focus${index}Effect`, `FocusSkillEffectData${index}`, "Loc"],
      [`focus${index}AdvancedEffect`, `FocusSkillEffectData${index}`, "AdvanceLoc"],
    ].map(([field, ...route]) => ({ file, field: `career.720002.${field}`, route: ["Data", "value", ...route] }))) });
});

test("check and save the giant hunter creation and gang boss wake and sleep descriptions", options, async t => {
  const cases = [[720003, "createDescription", "CreateEvent"], [720002, "wakeDescription", "WakeEvent"], [720002, "sleepDescription", "SleepyEvent"]];
  await verify(t, { files: [...new Set(cases.map(([id]) => `Game/Trait/${id}.txt`))],
    define: source => traitDefinitions(source, "trait").fields, planner: planTraitFields, conflict: /TRAIT_FIELD_CONFLICT/u,
    edits: cases.map(([id, field, event]) => ({ file: `Game/Trait/${id}.txt`, field: `trait.${id}.${field}`,
      route: ["Data", "value", event, "Localization_Functin"] })) });
});

test("check and save the Reverse Summon task-list category name", options, async t => {
  const file = `GameModules/${moduleDir}/ModuleForm.txt`;
  const key = "永无宁日";
  const field = `quest/${moduleDir}/category/${encodeURIComponent(key)}/name`;
  const category = doc => doc.ModuleRecord.value.ChaptClueClassifies.find(row => row.ClassifyKey === key);
  await verify(t, { files: [file], define: source => [...questDefinitions(parseEs3(source), moduleDir).fields.values()],
    planner: planQuestFields, conflict: /QUEST_FIELD_CONFLICT/u,
    edits: [{ file, field, route: doc => category(doc).Name }] });
});

test("check and save the Meilan theatre map hover description", options, async t => {
  const room = "QIANDIAOSHI2024DETU";
  const ref = "3432041578618857656";
  const file = `GameModules/${moduleDir}/Room/${room}.txt`;
  const points = doc => areaMapPoints(doc, moduleDir, room).points;
  await verify(t, { files: [file], define: source => points(parseEs3(source)).flatMap(point => point.fields),
    planner: planAreaMapFields, conflict: /AREA_MAP_FIELD_CONFLICT/u,
    edits: [{ file, field: `map/${moduleDir}/${room}/${ref}/description`, route: doc => points(doc).find(point => point.ref === ref).point.AddExtraTips }] });
});

test("check and save actual equip confirmation, use and throw descriptions", options, async t => {
  const cases = [[720941, "equipConfirm", "EquipmentConfigData", "ConfirmEquipDesc"],
    [720941, "effectDescription", "EquipmentConfigData", "OverrideDesc"],
    [720851, "useDescription.0", "ConfigData", 0, "OverrideDesc"],
    [720839, "throwDescription", "ThrowConfigData", "OverrideDesc"]];
  await verify(t, { files: [...new Set(cases.map(([id]) => `Game/Item/${id}.txt`))], define: source => itemDefinitions(source).fields,
    planner: planItemFields, conflict: /ITEM_FIELD_CONFLICT/u,
    edits: cases.map(([id, field, ...route]) => ({ file: `Game/Item/${id}.txt`, field: `item.${id}.${field}`,
      route: ["Data", "value", ...route] })) });
});

test("reject unsupported or disabled item description slots before writing", options, async t => {
  const disabled = "Game/Item/720919.txt";
  const { parent, paths, project, snapshots } = await fixture(t, [disabled]);
  const fields = itemDefinitions(snapshots.get(disabled).toString("utf8")).fields;
  for (const kind of ["equipConfirm", "throwDescription", "useDescription.0"]) {
    const field = `item.720919.${kind}`;
    assert.ok(!fields.some(row => row.field === field));
    await assert.rejects(planItemFields(parent, paths, [{ field, expectedValue: "", newValue: "不可编辑" }]), /ITEM_FIELD_NOT_FOUND/u);
  }
  assert.deepEqual(await readFile(join(project, config, disabled)), snapshots.get(disabled));
});
