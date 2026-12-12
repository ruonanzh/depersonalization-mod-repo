import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
const { projectTree, validateProject } = await import("../.pi/lib/native-project.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const frostReference = process.env.DP_BAD_FROST_REFERENCE;
const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
const mod = "your_mods/Magic Test";
const overview = `${mod}/.preview/overview.modpage.html`;
const page = `${mod}/.preview/fireball.modpage.html`;
const fireball = "Game/Magic/720401.txt";
const thunder = "Game/Magic/720405.txt";
const frost = "Game/Magic/9001.txt";
const workbook = "GameModules/Localization_Magic_720401.xlsx";
const originalSheet = "GameModules/Localization_Magic.xlsx";
const registry = "InternalConfigure.txt";
const props = { name: "Name", description: "MagicDesc", effectDescription: "EffectDesc" };
const change = (field, expectedValue, newValue) => ({ field: `magic.720401.${field}`, expectedValue, newValue });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK2UAAAAASUVORK5CYII=", "base64");
const sheet = (Id, name, key) => ({ Data: { __type: "BaseSheetData,Assembly-CSharp", value: {
  __type: "MOD.MagicData,Assembly-CSharp", Id, Name: { InputText: name, TarKey: "old-name", SheetKey: "", Characteristic: null },
  MagicDesc: { InputText: "原说明" }, EffectDesc: { InputText: "原效果" }, SpritePathReference: { ReferenceType: 1008, Key: key },
  TargetSelectDatas: [{ TargetType: 3 }], Costs: [{ Count: "1" }], CostRound: 1, NeedDice: true,
  DiceConfig: { SelfDiceData: { Skill: 502 } }, BuffsLink: [42],
  MagicEffectList: [{ EffectOption: [{ __type: "BattleSkillEvent.DirectDamageOption,Assembly-CSharp", DamageRatio: 1 }] }],
} } });
const receipt = source => JSON.parse(source.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

async function put(root, relative, value) {
  const file = join(root, relative);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value));
}

test("the base Wither icon has a PNG preview in both base and project spell reports", { skip: !assets }, async t => {
  const cli = fileURLToPath(new URL("../tools/list-magic-fields.mjs", import.meta.url));
  const file = "Game/Magic/1.txt";
  const direct = join(assets, file);
  const temp = await mkdtemp(join(tmpdir(), "dp-wither-preview-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const projectConfig = join(temp, "Project_Depersonal/Assets/Resources/Config");
  await put(projectConfig, file, await readFile(direct));
  const reports = [direct, join(projectConfig, file)].map(path => JSON.parse(execFileSync(process.execPath,
    [cli, path, assets, "icon_magic_kuweishu", "__unknown_icon__"], { encoding: "utf8" })));
  for (const list of reports) {
    assert.equal(list.id, 1);
    assert.equal(list.icons.length, 2);
    const [current, missing] = list.icons;
    assert.equal(current.key, "icon_magic_kuweishu");
    assert.equal(current.source, "game");
    assert.equal((await readFile(current.previewFile)).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.deepEqual(missing, { key: "__unknown_icon__", source: null, previewFile: null });
  }
  assert.deepEqual(reports[0].icons, reports[1].icons);
});

for (const authentic of [false, true]) test(authentic ? "Reverse Summon Fireball and Thunder retain their spell rules and localization"
  : "spell saves supported fields and rejects invalid icon and load key atomically", async t => {
  if (authentic && !workshop) return t.skip("Set DP_INVESTIGATOR_REFERENCE.");
  const cwd = await mkdtemp(join(tmpdir(), "dp-magic-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const resources = join(cwd, mod, "Project_Depersonal/Assets/Resources");
  const config = join(resources, "Config");
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url)));
  const supplied = new Map();
  for (const [file, stub] of [
    [fireball, sheet(720401, "火球术", "huoqiushu")],
    [thunder, sheet(720405, "召雷术", "zhaoleishu")],
    [originalSheet, profileLocalizationWorkbook([["Key", "Chinese", "English"], ["old-name", "火球术", "Fireball"]])],
  ]) {
    const bytes = authentic ? await readFile(join(workshop, file)) : stub;
    supplied.set(file, bytes);
    await put(config, file, bytes);
  }
  if (authentic) await put(config, "Game/Item/720902.txt", await readFile(join(workshop, "Game/Item/720902.txt")));
  const rows = ["huoqiushu", "zhaoleishu", "missing-png"].map(Key => ({ Key, Path: `Resources/Texture/MagicCard/${Key}`, Ext: ".png" }));
  await put(config, registry, { ResourceReferenceConfigure: { value: { ResourceMap: {
    1008: rows, 1004: [{ ...rows[0], Key: "item-only" }],
  } } } });
  for (const key of ["huoqiushu", "zhaoleishu"]) {
    const file = `Texture/MagicCard/${key}.png`;
    await put(resources, file, authentic ? await readFile(join(dirname(workshop), file)) : png);
  }
  await put(cwd, page, '<body><a href="overview.modpage.html">返回总页</a></body>');
  const read = (file, encoding) => readFile(join(config, file), encoding);
  const save = async (id, changes) => {
    const payload = JSON.stringify({ version: 1, request: { id, sourcePage: "fireball.modpage.html", changes } }).replaceAll("<", "\\u003c");
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${payload}</script>`);
    await applyFieldPage(cwd, [{ type: "custom", customType: "mod", data: { modPath: mod } }], `${overview} ${id}`);
    return receipt(await readFile(join(cwd, overview), "utf8"));
  };
  const before = parseEs3(await read(fireball, "utf8")).Data.value;
  const values = { name: "余烬火球", description: "  第一行\n 第二行 <火> & 「余烬」  ", effectDescription: "保留原检定和伤害配置。" };
  const changes = Object.entries(values).map(([key, value]) => change(key, before[props[key]].InputText, value));
  changes.push(change("icon", "huoqiushu", "zhaoleishu"));
  const saved = await save("success", changes);
  assert.equal(saved.result.status, "saved", saved.result.message);
  const originalPage = await readFile(join(cwd, page), "utf8");
  assert.equal(receipt(originalPage).saved["magic.720401.icon"], "zhaoleishu");
  const spellBytes = await read(fireball), workbookBytes = await read(workbook);
  const actual = parseEs3(spellBytes.toString()).Data.value;
  const textUpdates = {};
  const rowsAfter = new Map((await readEndingWorkbook(join(config, workbook))).slice(1));
  for (const [key, value] of Object.entries(values)) {
    const property = props[key], row = actual[property];
    assert.equal(row.InputText, value);
    assert.notEqual(row.TarKey, before[property].TarKey);
    assert.equal(rowsAfter.get(row.TarKey), value);
    textUpdates[property] = { ...before[property], InputText: value, TarKey: row.TarKey };
  }
  if (!authentic) {
    const [header, ...translations] = await readEndingWorkbook(join(config, workbook));
    assert.equal(translations.find(row => row[0] === actual.Name.TarKey)[header.indexOf("English")], "Fireball");
  }
  assert.deepEqual(actual, { ...before, ...textUpdates, SpritePathReference: { ...before.SpritePathReference, Key: "zhaoleishu" } });
  for (const key of ["unknown-spell-icon", "missing-png", "item-only"]) {
    const result = await save(`bad-${key}`, [change("name", values.name, "不应写入"), change("icon", "zhaoleishu", key)]);
    assert.equal(result.result.status, "error");
    assert.match(result.result.message, /MAGIC_ICON_NOT_FOUND/);
    assert.ok(result.result.message.includes(key));
  }
  assert.match((await save("read-only", [change("costRound", "1", "2")])).result.message, /MAGIC_FIELDS_INVALID/);
  assert.match((await save("stale", [change("name", before.Name.InputText, "过期页面")])).result.message, /MAGIC_FIELD_CONFLICT/);
  const badFrost = authentic && frostReference ? await readFile(frostReference) : sheet(9001, "寒霜术", "huoqiushu").Data;
  await put(config, frost, badFrost);
  const parent = join(cwd, mod);
  const staticReport = await validateProject(parent, await projectTree(parent));
  assert.ok(staticReport.errors.some(error => /Game\/Magic\/9001\.txt: missing required ES3 load key Data/.test(error)));
  const badLoad = await save("bad-loading-key", [change("name", values.name, "不应写入")]);
  assert.equal(badLoad.result.status, "error");
  assert.match(badLoad.result.message, /Game\/Magic\/9001\.txt: missing required ES3 load key Data/);
  assert.deepEqual(await read(fireball), spellBytes);
  assert.deepEqual(await read(workbook), workbookBytes);
  assert.equal(await readFile(join(cwd, page), "utf8"), originalPage);
  await put(config, frost, { Data: Buffer.isBuffer(badFrost) ? parseEs3(badFrost.toString()) : badFrost });
  assert.equal((await save("restore-load-key", [change("name", values.name, values.name)])).result.status, "saved");
  const cli = fileURLToPath(new URL("../tools/list-magic-fields.mjs", import.meta.url));
  const listing = JSON.parse(execFileSync(process.execPath, [cli, join(config, fireball), "", "huoqiushu", "unknown-spell-icon"], { encoding: "utf8" }));
  assert.equal(listing.id, 720401);
  assert.deepEqual(listing.targets, before.TargetSelectDatas);
  assert.deepEqual(listing.costs, before.Costs);
  assert.deepEqual(listing.dice.config, before.DiceConfig);
  assert.deepEqual(listing.effects.rows, before.MagicEffectList);
  assert.deepEqual(listing.detailLinks, before.BuffsLink);
  const fireballIcon = listing.icons.find(icon => icon.key === "huoqiushu");
  assert.equal(fireballIcon.source, "project");
  assert.deepEqual(await readFile(fireballIcon.previewFile), await readFile(join(resources, "Texture/MagicCard/huoqiushu.png")));
  assert.equal(listing.icons.find(icon => icon.key === "unknown-spell-icon").source, null);
  assert.deepEqual(await read(thunder), Buffer.isBuffer(supplied.get(thunder)) ? supplied.get(thunder) : Buffer.from(JSON.stringify(supplied.get(thunder))));
  assert.deepEqual(await read(originalSheet), supplied.get(originalSheet));
  if (authentic) for (const [file, bytes] of supplied) assert.deepEqual(await readFile(join(workshop, file)), bytes);
});
