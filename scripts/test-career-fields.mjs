import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const career = `${config}/Game/Career/720002.txt`;
const mod = "your_mods/Career Test";
const pageName = "career.modpage.html";
const overview = `${mod}/.preview/overview.modpage.html`;
const careerPage = `${mod}/.preview/${pageName}`;
const sharedWorkbook = "GameModules/Localization_CareerDataKey.xlsx";
const editWorkbook = `${config}/GameModules/Localization_Career_720002.xlsx`;
const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const builtIn = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
const field = key => `career.720002.${key}`;
const change = (key, expectedValue, newValue) => ({ field: field(key), expectedValue, newValue });
const loc = (InputText, TarKey = "") => ({ InputText, TarKey, SheetKey: "", Characteristic: null });
const receipt = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

async function put(dir, name, content) {
  const file = join(dir, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content));
}

async function fixture(t, authentic) {
  const cwd = await mkdtemp(join(tmpdir(), "dp-career-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, mod, "Project_Depersonal");
  const game = join(cwd, "fixture-game"), mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  const assets = join(game, data, "StreamingAssets");
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  await mkdir(join(assets, "GameModules"), { recursive: true });
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url)));
  await put(cwd, careerPage, '<body><a href="overview.modpage.html">返回总页</a></body>');
  const originalFiles = new Map();
  if (authentic) {
    for (const name of ["Game/Career/720002.txt", "Game/Item/720918.txt", "Game/Item/720919.txt", sharedWorkbook]) {
      const original = await readFile(join(workshop, name));
      await put(root, `${config}/${name}`, original);
      originalFiles.set(name, original);
    }
    await put(assets, "Game/Item/1002.txt", await readFile(join(builtIn, "Game/Item/1002.txt")));
  } else {
    await put(root, career, { Data: { value: { __type: "MOD.CareerData,Assembly-CSharp", Id: 720002,
      Name: loc("黑客", "black-hat"), Des: loc("行走于赛博空间\n栖息在绝对灰度"), BaseItems: [720918, 720919],
      SkillIdsAtLeast: [203], SkillIdsAtMost: [203, 501], SkillPointAlgorithm: null, BaseGold: 1000 } } });
    for (const [dir, path, id] of [[root, config, 720918], [root, config, 720919], [assets, "", 1002]]) {
      await put(dir, join(path, `Game/Item/${id}.txt`), { Data: { value: { __type: "MOD.ItemData,Assembly-CSharp", ItemId: id } } });
    }
  }
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  const save = async (id, changes) => {
    const request = { id, sourcePage: pageName, changes };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script>`);
    await applyFieldPage(cwd, bind, `${overview} ${id}`);
    return receipt(await readFile(join(cwd, overview), "utf8"));
  };
  const read = name => readFile(join(root, name));
  const assertOriginals = async () => {
    for (const [name, bytes] of originalFiles) {
      assert.deepEqual(await readFile(join(workshop, name)), bytes);
      if (name !== "Game/Career/720002.txt") assert.deepEqual(await read(`${config}/${name}`), bytes);
    }
  };
  return { cwd, root, read, save, assertOriginals };
}

for (const authentic of [false, true]) test(authentic ? "Reverse Summon hacker round-trips all career fields and rejects an unknown item"
  : "career applies text and item edits through the overview without rewriting unrelated fields", async t => {
  if (!['win32', 'darwin'].includes(process.platform)) return t.skip("Desktop game path fixture");
  if (authentic && (!workshop || !builtIn)) return t.skip("Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.");
  const { cwd, root, read, save, assertOriginals } = await fixture(t, authentic);
  const original = parseEs3((await read(career)).toString()).Data.value;
  if (authentic) {
    const cli = fileURLToPath(new URL("../tools/list-career-fields.mjs", import.meta.url));
    const listed = JSON.parse(execFileSync(process.execPath, [cli, join(root, career), builtIn, "1002"], { encoding: "utf8" }));
    assert.deepEqual(listed.itemOptions, [{ id: 720918, name: "破译算法", source: "project" },
      { id: 720919, name: "泰瑟枪", source: "project" }, { id: 1002, name: "螺丝刀", source: "game" }]);
    assert.equal(listed.skillMinimums[0].name, "隐匿");
    assert.deepEqual(listed.fields.map(row => row.field), ["name", "description", "baseItems", ...[1, 2, 3].flatMap(index =>
      ["Condition", "Effect", "AdvancedEffect"].map(kind => `focus${index}${kind}`))].map(field));
  }
  const name = "夜班黑客", description = "  先核对〈潮标〉。\n再检查记录与 <图例>。  ";
  const edits = [change("name", original.Name.InputText, name), change("description", original.Des.InputText, description),
    change("baseItems", "[720918,720919]", "[720918,1002]")];
  const applied = await save("career", edits);
  assert.equal(applied.result.status, "saved", applied.result.message);
  const expected = Object.fromEntries(edits.map(({ field, newValue }) => [field, newValue]));
  assert.deepEqual(applied.saved, expected);
  const savedPage = await readFile(join(cwd, careerPage), "utf8");
  assert.deepEqual(receipt(savedPage).saved, expected);
  const saved = await read(career), workbook = await read(editWorkbook);
  const actual = parseEs3(saved.toString()).Data.value;
  assert.equal(actual.Name.InputText, name);
  assert.notEqual(actual.Name.TarKey, original.Name.TarKey);
  assert.equal(actual.Des.InputText, description);
  assert.deepEqual(actual, { ...original, Name: actual.Name, Des: actual.Des, BaseItems: [720918, 1002] });
  const byKey = new Map((await readEndingWorkbook(join(root, editWorkbook))).slice(1));
  assert.equal(byKey.get(actual.Name.TarKey), name);
  assert.equal(byKey.get(actual.Des.TarKey), description);
  const missing = await save("missing", [change("name", name, "不应写入"), change("baseItems", "[720918,1002]", "[720918,2147483647]")]);
  assert.equal(missing.result.status, "error");
  assert.match(missing.result.message, /BaseItems\[1\].*2147483647/);
  const stale = await save("stale", [change("baseItems", "[720918,720919]", "[]")]);
  assert.equal(stale.result.status, "error");
  assert.match(stale.result.message, /CAREER_FIELD_CONFLICT/);
  assert.deepEqual(await read(career), saved);
  assert.deepEqual(await read(editWorkbook), workbook);
  assert.equal(await readFile(join(cwd, careerPage), "utf8"), savedPage);
  assert.equal((await save("remove", [change("baseItems", "[720918,1002]", "[]")])).result.status, "saved");
  assert.deepEqual(parseEs3((await read(career)).toString()).Data.value.BaseItems, []);
  assert.equal((await save("restore", [change("baseItems", "[]", "[720918,720919]")])).result.status, "saved");
  assert.deepEqual(parseEs3((await read(career)).toString()).Data.value.BaseItems, [720918, 720919]);
  await assertOriginals();
});
