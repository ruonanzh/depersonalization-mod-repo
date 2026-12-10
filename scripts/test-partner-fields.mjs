import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { readEndingWorkbook } from "../.pi/lib/ending-xlsx.ts";
import { profileLocalizationWorkbook } from "../.pi/lib/profile-localization-workbook.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts"))
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { planProfileFields } = await import("../.pi/lib/apply-profile-fields.ts");
hooks.deregister();

test("partner profile preserves shared translations, stable ID, unlocks and unrelated values", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-partner-fields-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Partner Test";
  const parent = join(cwd, modDir);
  const root = join(parent, "Project_Depersonal");
  const config = join(root, "Assets/Resources/Config");
  const table = join(config, "Game/PartnerData");
  const pagePath = modDir + "/.preview/overview.modpage.html";
  const page = join(cwd, pagePath);
  await cp(new URL("../reference/old_tailor_shop/Project_Depersonal/", import.meta.url), root, { recursive: true });
  await mkdir(table, { recursive: true });
  await mkdir(join(parent, ".preview"));
  const record = join(table, "720103.txt");
  const original = {
    __type: "PartnerData,Assembly-CSharp", PartnerId: 720103, CharacterId: 0, DefaultUnLock: false, EndingKeys: [],
    CharacterName: { InputText: "原名", TarKey: "shared-old", SheetKey: "", Characteristic: null },
    CharacterDes: { InputText: "原简介", TarKey: "", SheetKey: "", Characteristic: null },
    HeadCoverIcon: { Key: "portrait-a", ReferenceType: 1001 }, Strength: 55, ExItems: [906001],
  };
  const recordText = JSON.stringify({ Data: { value: original } }, null, 2);
  await writeFile(record, recordText);
  const oldWorkbook = join(config, "GameModules/Localization_Shared.xlsx");
  const workbook = join(config, "GameModules/Localization_Partner_720103.xlsx");
  const oldRows = profileLocalizationWorkbook([["Key", "Chinese", "English"], ["shared-old", "原名", "Original name"]]);
  await writeFile(oldWorkbook, oldRows);
  const registry = join(config, "InternalConfigure.txt");
  const registryData = JSON.parse(await readFile(registry, "utf8"));
  registryData.ResourceReferenceConfigure.value.HeadIconResUnitDatas = ["portrait-a", "portrait-b"].map(Key => ({
    Key, Path: `Resources/Texture/HeadIcon/${Key}`,
  }));
  await writeFile(registry, JSON.stringify(registryData));
  const binding = { type: "custom", customType: "mod", data: { modPath: modDir } };
  const apply = async (id, field, expectedValue, newValue) => {
    const state = { version: 1, request: { id, changes: [{ field, expectedValue, newValue }] } };
    await writeFile(page, `<script type="application/json" id="pi-field-edits">${JSON.stringify(state)}</script>`);
    await applyFieldPage(cwd, [binding], `${pagePath} ${id}`);
    return JSON.parse((await readFile(page, "utf8")).match(/>([^<]*)</)[1]).result;
  };
  const nameReceipt = await apply("name", "partner.720103.name", "原名", '新&名"字"');
  assert.equal(nameReceipt.status, "saved", nameReceipt.message);
  const actualName = parseEs3(await readFile(record, "utf8")).Data.value.CharacterName;
  assert.equal(actualName.InputText, '新&名"字"');
  assert(actualName.TarKey && actualName.TarKey !== original.CharacterName.TarKey);
  assert.deepEqual(await readEndingWorkbook(workbook), [["Key", "Chinese", "English"], [actualName.TarKey, actualName.InputText, "Original name"]]);
  assert.deepEqual(await readFile(oldWorkbook), oldRows);

  const description = "新的简介\r\n有两行";
  assert.equal((await apply("description", "partner.720103.description", "原简介", description)).status, "saved");
  const descriptionSheet = await readFile(workbook);
  assert.deepEqual((await readEndingWorkbook(workbook)).at(-1).slice(1), [description, ""]);
  assert.equal((await apply("portrait", "partner.720103.portrait", "portrait-a", "portrait-b")).status, "saved");
  assert.deepEqual(await readFile(workbook), descriptionSheet);
  const saved = await readFile(record, "utf8");
  assert.deepEqual(parseEs3(saved).Data.value, {
    ...original, CharacterName: actualName, CharacterDes: { ...original.CharacterDes, InputText: description },
    HeadCoverIcon: { ...original.HeadCoverIcon, Key: "portrait-b" },
  });
  assert.equal((await apply("missing", "partner.720103.portrait", "portrait-b", "invalid-resource")).status, "error");
  assert.equal((await apply("stale", "partner.720103.name", "原名", "不应保存")).status, "error");
  assert.equal(await readFile(record, "utf8"), saved);
  assert.deepEqual(await readFile(oldWorkbook), oldRows);

  const reference = process.env.DP_INVESTIGATOR_REFERENCE;
  if (reference) await t.test("Reverse Summon partner 720103 keeps the original shared name, unlock and recruitment data", async () => {
    const authentic = await readFile(join(reference, "Game/PartnerData/720103.txt"), "utf8");
    const genuine = parseEs3(authentic).Data.value;
    assert(genuine.CharacterName.TarKey && genuine.EndingKeys.length);
    const selected = "Assets/Resources/Config/Game/PartnerData/720103.txt";
    const sourceWorkbooks = await Promise.all(["Localization_CharacterDataKey.xlsx", "Localization_逆转召唤.xlsx"]
      .map(async name => [`Assets/Resources/Config/GameModules/${name}`, await readFile(join(reference, "GameModules", name))]));
    const snapshot = join(cwd, "authentic-slice");
    for (const [file, bytes] of [[selected, authentic], ...sourceWorkbooks]) {
      const target = join(snapshot, "Project_Depersonal", file);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    const nextName = "验收角色新名";
    const plan = await planProfileFields(snapshot, new Set([selected, ...sourceWorkbooks.map(([file]) => file)]), [
      { field: "partner.720103.name", expectedValue: genuine.CharacterName.InputText, newValue: nextName },
    ], "partner");
    assert.equal(plan.writes.length, 2);
    const updated = parseEs3(plan.writes[0].bytes.toString("utf8")).Data.value;
    assert.notEqual(updated.CharacterName.TarKey, genuine.CharacterName.TarKey);
    assert.deepEqual(updated, { ...genuine, CharacterName: { ...genuine.CharacterName, InputText: nextName, TarKey: updated.CharacterName.TarKey } });
    assert.deepEqual(plan.workbookChecks[0].rows, [["Key", "Chinese"], [updated.CharacterName.TarKey, nextName]]);
    for (const [file, bytes] of sourceWorkbooks) assert.deepEqual(await readFile(join(snapshot, "Project_Depersonal", file)), bytes);
  });
});
