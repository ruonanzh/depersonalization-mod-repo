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
const { itemDefinitions, planItemFields } = await import("../.pi/lib/apply-item-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
const mod = "your_mods/Item Test";
const itemPage = `${mod}/.preview/item.modpage.html`;
const overview = `${mod}/.preview/overview.modpage.html`;
const table = id => `Game/Item/${id}.txt`;
const workbook = id => `GameModules/Localization_Item_${id}.xlsx`;
const change = (id, field, expectedValue, newValue) => ({ field: `item.${id}.${field}`, expectedValue, newValue });
const receipt = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK2UAAAAASUVORK5CYII=", "base64");
const icons = ["Texture/Item/hacker_PoYiSuanFa.png", "Texture/Item/hacker_TaSeQia.png", "Texture/MythologicalObj/icon_GJH_25.png", "Texture/MythologicalObj/icon_GJH_100.png"];
const keys = ["hacker_PoYiSuanFa", "hacker_TaSeQia", "icon_GJH_25", "icon_GJH_100"];
const iconRows = icons.map((path, index) => ({ Key: keys[index], Path: `Resources/${path.slice(0, -4)}`, Ext: ".png" }));

async function put(dir, name, content) {
  const file = join(dir, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content));
}

test("the silver thimble field list resolves the registered game icon to a PNG", { skip: !assets }, async () => {
  const cli = fileURLToPath(new URL("../tools/list-item-fields.mjs", import.meta.url));
  const path = fileURLToPath(new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/Game/Item/906001.txt", import.meta.url));
  const list = JSON.parse(execFileSync(process.execPath, [cli, path, assets, "__unknown_icon__"], { encoding: "utf8" }));
  const [current, missing] = list.icons;
  assert.equal(current.key, "icon_item_xiongzhen");
  assert.equal(current.source, "game");
  const bytes = await readFile(current.previewFile);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [25, 25]);
  assert.deepEqual(missing, { key: "__unknown_icon__", source: null, previewFile: null });
});

test("the base screwdriver field list resolves its icon without a project texture", { skip: !assets }, async () => {
  const cli = fileURLToPath(new URL("../tools/list-item-fields.mjs", import.meta.url));
  const path = join(assets, table(1002));
  const list = JSON.parse(execFileSync(process.execPath, [cli, path, assets, "icon_item_luosidao", "__unknown_icon__"], { encoding: "utf8" }));
  assert.equal(list.id, 1002);
  const [current, missing] = list.icons;
  assert.equal(current.key, "icon_item_luosidao");
  assert.equal(current.source, "game");
  assert.equal((await readFile(current.previewFile)).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual(missing, { key: "__unknown_icon__", source: null, previewFile: null });
});

test("edit the enabled machine gun description while preserving equipment rules", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-item-effect-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal", "Assets", "Resources", "Config");
  const files = [table(720834), table(720919), "GameModules/Localization_ItemKey.xlsx"];
  for (const file of files) await put(root, file, await readFile(join(workshop, file)));
  const raw = await readFile(join(root, files[0]), "utf8");
  const before = parseEs3(raw);
  const { OverrideDesc } = before.Data.value.EquipmentConfigData;
  const field = itemDefinitions(raw).fields.find(row => row.field === "item.720834.effectDescription");
  assert.equal(field?.value, OverrideDesc.InputText);
  assert.match(field.value, /过热/);
  const newValue = field.value.replace("装备：", "过热说明：");
  const paths = new Set(files.map(file => `Assets/Resources/Config/${file}`));
  const plan = await planItemFields(parent, paths, [change(720834, "effectDescription", field.value, newValue)]);
  assert.equal(plan.writes.length, 2);
  const after = parseEs3(plan.writes[0].bytes.toString());
  const slot = after.Data.value.EquipmentConfigData.OverrideDesc;
  assert.equal(slot.InputText, newValue);
  assert.deepEqual(plan.workbookChecks[0].rows.map(row => row.slice(0, 2)), [["Key", "Chinese"], [slot.TarKey, newValue]]);
  Object.assign(OverrideDesc, slot);
  assert.deepEqual(after, before);
  assert(!itemDefinitions(await readFile(join(root, files[1]), "utf8")).fields.some(row => row.field.endsWith(".effectDescription")));
  await assert.rejects(planItemFields(parent, paths, [change(720919, "effectDescription", "", "不能保存")]), /ITEM_FIELD_NOT_FOUND/);
  await writeFile(join(root, files[0]), plan.writes[0].bytes);
  await assert.rejects(planItemFields(parent, paths, [change(720834, "effectDescription", field.value, newValue)]), /ITEM_FIELD_CONFLICT/);
});

for (const authentic of [false, true]) test(authentic ? "Reverse Summon equipment, weapon and mythical item save display fields only"
  : "item saves supported bindings and rolls back invalid icon and read-only field requests", async t => {
  if (!["win32", "darwin"].includes(process.platform)) return t.skip("Desktop game path fixture");
  if (authentic && (!workshop || !assets)) return t.skip("Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.");
  const cwd = await mkdtemp(join(tmpdir(), "dp-item-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const resources = join(cwd, mod, "Project_Depersonal/Assets/Resources"), config = join(resources, "Config");
  const game = join(cwd, "fixture-game"), mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  const streaming = join(game, data, "StreamingAssets");
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  for (const path of ["Game", "GameModules"]) await mkdir(join(streaming, path), { recursive: true });
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url)));
  await put(cwd, itemPage, '<body><a href="overview.modpage.html">返回总页</a></body>');
  const loc = (InputText, TarKey = "") => ({ InputText, TarKey, SheetKey: "", Characteristic: null });
  const registry = (rows, mythical = []) => ({ ResourceReferenceConfigure: { value: authentic
    ? { ResourceMap: { 1004: rows, 1005: mythical } } : { ItemIconResUnitDaras: rows, MythologicalResUnitDatas: mythical } } });
  const missingRow = { Key: "missing-png", Path: "Resources/Texture/Item/no-file", Ext: ".png" };
  await put(config, "InternalConfigure.txt", registry([...iconRows.slice(0, 2), missingRow], [...iconRows.slice(2), missingRow]));
  await put(streaming, "InternalConfigure.txt", authentic ? await readFile(join(assets, "InternalConfigure.txt"))
    : registry([{ Key: "icon_item_luosidao", Path: "UI/Textures/Icon/Item/icon_item_luosidao" }]));
  const originals = new Map();
  const fixture = async (file, example) => {
    const original = authentic ? await readFile(join(workshop, file)) : example;
    if (authentic) originals.set(file, original);
    await put(config, file, original);
  };
  const cases = [[720918, "破译算法", 3, [6, 7], 0], [720919, "泰瑟枪", 2, [7], 0], [720830, "冠军侯级动力甲", 3, [3, 6], 420]];
  for (const [index, [id, name, ItemType, ItemAttrValue, MythicalId]] of cases.entries()) {
    const __type = "MOD.ItemData,Assembly-CSharp";
    // Cover both the base-file ES3 wrapper and the polymorphic workshop wrapper.
    await fixture(table(id), { Data: { __type, value: { ItemId: id, ItemName: loc(name, `shared_${id}`), ItemDes: loc(null),
      IconPathReference: { ReferenceType: MythicalId ? 1005 : 1004, Key: keys[index] }, ItemType, ItemAttrValue, MythicalId,
      EquipmentConfigData: { __type: `MOD.${ItemType === 2 ? "Weapon" : "Equip"}ConfigData,Assembly-CSharp` } } } });
    await put(resources, icons[index], authentic ? await readFile(join(dirname(workshop), icons[index])) : png);
  }
  await put(resources, icons[3], authentic ? await readFile(join(dirname(workshop), icons[3])) : png);
  const career = "Game/Career/720002.txt";
  await fixture(career, { Data: { value: { __type: "MOD.CareerData,Assembly-CSharp", Id: 720002, BaseItems: [720918, 720919] } } });
  if (authentic) {
    await fixture("GameModules/Localization_ItemKey.xlsx");
    await fixture("Game/MythicalItem/420.txt");
  }
  const read = file => readFile(join(config, file));
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  const save = async (id, changes) => {
    const request = { id, sourcePage: "item.modpage.html", changes };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script>`);
    await applyFieldPage(cwd, bind, `${overview} ${id}`);
    return receipt(await readFile(join(cwd, overview), "utf8"));
  };
  const reference = await read(career);
  for (const [index, [id, name, itemType, attrs, mythicalId]] of cases.entries()) {
    const original = parseEs3((await read(table(id))).toString()).Data.value;
    const afterName = `${name}「修订」`, afterDes = "  保留两行。\n符号 <图例> 和 &。  ";
    const icon = ["hacker_TaSeQia", "icon_item_luosidao", "icon_GJH_100"][index];
    const candidate = mythicalId ? "icon_GJH_25" : "hacker_PoYiSuanFa";
    const allowed = [change(id, "name", name, afterName), change(id, "description", original.ItemDes.InputText ?? "", afterDes),
      change(id, "icon", keys[index], icon)];
    const saved = await save(`item-${id}`, allowed);
    assert.equal(saved.result.status, "saved", saved.result.message);
    assert.deepEqual(receipt(await readFile(join(cwd, itemPage), "utf8")).saved[`item.${id}.icon`], icon);
    const after = await read(table(id)), sheet = await read(workbook(id));
    const record = parseEs3(after.toString()).Data.value;
    assert.equal(record.ItemName.InputText, afterName);
    assert.notEqual(record.ItemName.TarKey, original.ItemName.TarKey);
    assert.equal(record.ItemDes.InputText, afterDes);
    assert.deepEqual(record, { ...original, ItemName: record.ItemName, ItemDes: record.ItemDes, IconPathReference: { ...original.IconPathReference, Key: icon } });
    assert.deepEqual([record.ItemType, record.ItemAttrValue, record.MythicalId], [itemType, attrs, mythicalId]);
    const strings = new Map((await readEndingWorkbook(join(config, workbook(id)))).slice(1));
    assert.equal(strings.get(record.ItemName.TarKey), afterName);
    assert.equal(strings.get(record.ItemDes.TarKey), afterDes);
    const previousPage = await readFile(join(cwd, itemPage), "utf8");
    const rejected = await save(`bad-icon-${id}`, [change(id, "name", afterName, "不应写入"), change(id, "icon", icon, "unknown-item-icon")]);
    assert.equal(rejected.result.status, "error");
    assert.match(rejected.result.message, /ITEM_ICON_NOT_FOUND.*unknown-item-icon/);
    const missing = await save(`missing-png-${id}`, [change(id, "icon", icon, "missing-png")]);
    assert.equal(missing.result.status, "error");
    assert.match(missing.result.message, /missing-png/);
    const wrongRegistry = await save(`wrong-type-${id}`, [change(id, "icon", icon, mythicalId ? "hacker_TaSeQia" : "icon_GJH_25")]);
    assert.match(wrongRegistry.result.message, /ITEM_ICON_NOT_FOUND/);
    const readOnly = await save(`readonly-${id}`, [change(id, "itemType", String(itemType), "1")]);
    assert.equal(readOnly.result.status, "error");
    const stale = await save(`stale-${id}`, [change(id, "name", name, "未应用")]);
    assert.match(stale.result.message, /ITEM_FIELD_CONFLICT/);
    assert.deepEqual(await read(table(id)), after);
    assert.deepEqual(await read(workbook(id)), sheet);
    assert.equal(await readFile(join(cwd, itemPage), "utf8"), previousPage);
    const cli = fileURLToPath(new URL("../tools/list-item-fields.mjs", import.meta.url));
    const listing = JSON.parse(execFileSync(process.execPath, [cli, join(config, table(id)), streaming, candidate], { encoding: "utf8" }));
    assert.deepEqual([listing.id, listing.itemType, listing.mythical, listing.mythicalId], [id, itemType, mythicalId > 0, mythicalId]);
    assert.equal(listing.iconType, original.IconPathReference.ReferenceType);
    assert.deepEqual(listing.equipment, original.EquipmentConfigData);
    assert.equal(listing.icons.find(row => row.key === candidate).source, "project");
    assert.equal(listing.fields.find(row => row.field.endsWith(".icon")).value, icon);
  }
  assert.deepEqual(await read(career), reference);
  for (const [file, bytes] of originals) {
    assert.deepEqual(await readFile(join(workshop, file)), bytes);
    if (!file.startsWith("Game/Item/")) assert.deepEqual(await read(file), bytes);
  }
});
