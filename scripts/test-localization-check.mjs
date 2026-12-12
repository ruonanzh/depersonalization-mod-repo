import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { checkLocalization, InvalidLocalizationFile } = await import("../.pi/lib/localization-check.ts");
const { inputTextKey } = await import("../.pi/lib/ending-localization.ts");
const { configDir, projectTree } = await import("../.pi/lib/native-project.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
hooks.deregister();

const profile = "Game/Charator/937105.txt";
const notebook = "Game/Item/937106.txt";
const wick = "Game/Item/937107.txt";
const authoredPaths = [profile, notebook, wick];
const workbook = "GameModules/Localization_Regression.xlsx";
const slot = (InputText, TarKey = "", Characteristic = null) => ({ InputText, TarKey, SheetKey: "", Characteristic });
const table = fields => JSON.stringify({ Data: { value: fields } });
const authored = {
  [profile]: { CharacterName: slot("林管理员"), CharacterDes: slot("夜里值守潮标台。", "lin-desc") },
  [notebook]: { ItemName: slot("巡检记录册"), ItemDes: slot("记录每次亮灯。", "notebook-desc", "logbook") },
  [wick]: { ItemName: slot("备用灯芯"), ItemDes: slot("裹在油纸里。") },
};
const fields = file => Object.keys(authored[file]).map(field => `Data.value.${field}`);

async function fixture(t) {
  const parent = await mkdtemp(join(tmpdir(), "dp-l10n-check-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal", configDir);
  async function write(relative, content) {
    const file = join(root, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  for (const [path, record] of Object.entries(authored)) await write(path, table(record));
  return { write, check: async paths => checkLocalization(parent, await projectTree(parent), paths) };
}

test("reports the six missing fields by their requested records only", async t => {
  const f = await fixture(t);
  await f.write("Game/Item/8.txt", table({ ItemName: slot("原样保留") }));
  assert.deepEqual(await f.check([...authoredPaths, profile]), {
    missing: authoredPaths.map(file => ({ file, fields: fields(file) })), unverified: [],
  });
});

test("reads an explicit key, a generated key, and the characteristic without requiring source equality", async t => {
  const f = await fixture(t);
  const rows = Object.values(authored).flatMap(record => Object.values(record)).map(({ TarKey, InputText, Characteristic }) => [
    TarKey || inputTextKey(InputText), Characteristic ?? "", InputText + "译", "English",
  ]);
  await f.write(workbook, profileLocalizationWorkbook([["Key", "Characteristic", "中文", "English"], ...rows]));
  assert.deepEqual(await f.check(authoredPaths), { missing: [], unverified: [] });
  rows.find(row => row[0] === "notebook-desc")[1] = "wrong characteristic";
  rows.find(row => row[0] === "lin-desc")[2] = " ";
  await f.write(workbook, profileLocalizationWorkbook([["Key", "Characteristic", "中文", "English"], ...rows]));
  assert.deepEqual((await f.check(authoredPaths)).missing, [
    { file: profile, fields: ["Data.value.CharacterDes"] }, { file: notebook, fields: ["Data.value.ItemDes"] },
  ]);
});

test("uses the active game cache and separates unreadable data from a missing translation", async t => {
  const f = await fixture(t);
  const key = inputTextKey("备用灯芯");
  await f.write(workbook, profileLocalizationWorkbook([["Key", "Chinese"], [key, "备用灯芯"]]));
  const cache = workbook.replace(/\.xlsx$/, "_OnlyLoad.txt");
  await f.write(cache, JSON.stringify({ LocalizationData: { value: [] } }));
  assert.deepEqual((await f.check([wick])).missing, [{ file: wick, fields: fields(wick) }]);
  await f.write(cache, "invalid");
  assert.deepEqual(await f.check([wick]), { missing: [], unverified: [`${configDir}/${cache}`] });
});

test("ignores empty source slots; rejects external, missing or non-configuration selections", async t => {
  const f = await fixture(t);
  await f.write("Game/Item/9.txt", table({ ItemName: slot(""), ItemDes: slot(null), Plain: { InputText: "自由文字" } }));
  assert.deepEqual(await f.check(["Game\\Item\\9.txt"]), { missing: [], unverified: [] });
  for (const invalid of ["../Other/9.txt", "D:/test/9.txt", "Game/Item/31.txt", workbook]) {
    await assert.rejects(f.check([invalid]), InvalidLocalizationFile);
  }
});
