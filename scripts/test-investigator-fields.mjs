import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseEs3 } from "../.pi/lib/es3.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts"))
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
hooks.deregister();

function es3(value) {
  return JSON.stringify({ Data: { __type: "BaseSheetData,Assembly-CSharp", value } }, null, 2);
}

test("investigator saves keep Index, portrait type and model storage mode while rejecting missing assets", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-investigator-fields-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Investigator Test";
  const parent = join(cwd, modDir);
  const resourceConfig = join(parent, "Project_Depersonal/Assets/Resources/Config");
  const table = join(resourceConfig, "Game/CharacterCreation");
  const modelTable = join(resourceConfig, "Game/RoleModel");
  const pagePath = modDir + "/.preview/investigators.modpage.html";
  const page = join(cwd, pagePath);
  await cp(new URL("../reference/old_tailor_shop/Project_Depersonal/", import.meta.url), join(parent, "Project_Depersonal"), { recursive: true });
  for (const folder of [table, modelTable, join(parent, ".preview")]) await mkdir(folder, { recursive: true });
  const make = (Index, Name, portrait, modelName, modelKey) => es3({
    __type: "CharacterCreationData,Assembly-CSharp", Index, Name, FormUGC: false,
    RoleModelName: modelName, RoleModelReference: { ReferenceType: 10002, Key: modelKey },
    HeadIcon: null, HeadIconReferenece: { ReferenceType: 1001, Key: portrait },
  });
  const first = join(table, "420.txt");
  const second = join(table, "421.txt");
  const third = join(table, "422.txt");
  const original = make(420, "形象甲", "portrait-a", "NamedModelA", null);
  const neighbor = make(421, "形象乙", "portrait-b", "NamedModelA", null);
  const referenceModel = make(422, "形象丙", "portrait-a", null, "prefab-a");
  await writeFile(first, original);
  await writeFile(second, neighbor);
  await writeFile(third, referenceModel);
  await writeFile(join(modelTable, "NamedModelB.txt"), es3({ __type: "RoleModelData,Assembly-CSharp", ModelName: "NamedModelB" }));
  const registry = join(resourceConfig, "InternalConfigure.txt");
  const registryData = JSON.parse(await readFile(registry, "utf8"));
  const resources = registryData.ResourceReferenceConfigure.value;
  resources.HeadIconResUnitDatas = ["portrait-a", "portrait-b"].map(Key => ({ Key, Path: `Resources/Texture/HeadIcon/${Key}` }));
  resources.RoleModelUnitDatas = [{ Key: "prefab-b", Path: "Resources/Prefabs/RoleModel/prefab-b" }];
  const registrations = JSON.stringify(registryData);
  await writeFile(registry, registrations);
  const binding = { type: "custom", customType: "mod", data: { modPath: modDir } };
  const apply = async (id, field, expectedValue, newValue) => {
    const state = { version: 1, request: { id, changes: [{ field, expectedValue, newValue }] } };
    await writeFile(page, `<script type="application/json" id="pi-field-edits">${JSON.stringify(state)}</script>`);
    await applyFieldPage(cwd, [binding], `${pagePath} ${id}`);
    return JSON.parse((await readFile(page, "utf8")).match(/>([^<]*)</)[1]).result;
  };
  assert.equal((await apply("portrait", "investigator.420.portrait", "portrait-a", "portrait-b")).status, "saved");
  assert.equal(await readFile(first, "utf8"), original.replace('"portrait-a"', '"portrait-b"'));
  assert.equal(await readFile(second, "utf8"), neighbor);
  assert.equal((await apply("name", "investigator.420.name", "形象甲", '另一形象 & "甲"')).status, "saved");
  assert.equal((await apply("model", "investigator.420.model", "NamedModelA", "NamedModelB")).status, "saved");
  const saved = await readFile(first, "utf8");
  assert.deepEqual(JSON.parse(saved).Data.value, {
    ...JSON.parse(original).Data.value, Name: '另一形象 & "甲"', RoleModelName: "NamedModelB",
    HeadIconReferenece: { ReferenceType: 1001, Key: "portrait-b" },
  });
  assert.equal((await apply("prefab", "investigator.422.model", "prefab-a", "prefab-b")).status, "saved");
  assert.equal(await readFile(third, "utf8"), referenceModel.replace('"prefab-a"', '"prefab-b"'));
  assert.equal((await apply("missing", "investigator.420.portrait", "portrait-b", "no-such-portrait")).status, "error");
  assert.equal((await apply("stale", "investigator.420.name", "形象甲", "不应保存")).status, "error");
  assert.equal(await readFile(first, "utf8"), saved);
  assert.equal(await readFile(second, "utf8"), neighbor);
  assert.equal(await readFile(registry, "utf8"), registrations);

  const referenceRoot = process.env.DP_INVESTIGATOR_REFERENCE;
  if (referenceRoot) await t.test("Reverse Summon 420 and 421 have separate portraits on the shared model", async () => {
    const referenceTable = join(referenceRoot, "Game/CharacterCreation");
    const reference420 = await readFile(join(referenceTable, "420.txt"), "utf8");
    const reference421 = await readFile(join(referenceTable, "421.txt"), "utf8");
    const raven = parseEs3(reference420).Data.value;
    const dove = parseEs3(reference421).Data.value;
    assert.equal(raven.RoleModelName, dove.RoleModelName);
    assert.notEqual(raven.HeadIconReferenece.Key, dove.HeadIconReferenece.Key);
    const originalKey = raven.HeadIconReferenece.Key;
    const replacementKey = dove.HeadIconReferenece.Key;
    const sourceRegistry = parseEs3(await readFile(join(referenceRoot, "InternalConfigure.txt"), "utf8"));
    const sourceResources = sourceRegistry.ResourceReferenceConfigure.value;
    resources.HeadIconResUnitDatas = (sourceResources.ResourceMap?.[1001] ?? sourceResources.HeadIconResUnitDatas)
      .filter(entry => entry.Key === originalKey || entry.Key === replacementKey);
    assert.equal(resources.HeadIconResUnitDatas.length, 2);
    await writeFile(registry, JSON.stringify(registryData));
    await writeFile(first, reference420);
    await writeFile(second, reference421);
    assert.equal((await apply("workshop-raven", "investigator.420.portrait", originalKey, replacementKey)).status, "saved");
    assert.equal(await readFile(first, "utf8"), reference420.replace(JSON.stringify(originalKey), JSON.stringify(replacementKey)));
    assert.equal(await readFile(second, "utf8"), reference421);
    assert.equal((await apply("restore", "investigator.420.portrait", replacementKey, originalKey)).status, "saved");
    assert.equal(await readFile(first, "utf8"), reference420);
  });
});
