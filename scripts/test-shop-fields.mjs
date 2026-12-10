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
const { planShopFields } = await import("../.pi/lib/apply-shop-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const directory = "NIZHUAISHAOHUAN";
const parent = "your_mods/Shop Test";
const config = "Assets/Resources/Config";
const formPath = `${config}/GameModules/${directory}/ModuleForm.txt`;
const overview = `${parent}/.preview/overview.modpage.html`;
const pageName = "coffee.modpage.html";
const page = `${parent}/.preview/${pageName}`;
const cafe = "咖啡馆", weapon = "武器店";
const field = suffix => `shop/${directory}/${encodeURIComponent(cafe)}/${suffix}`;
const change = (suffix, expectedValue, newValue) => ({ field: field(suffix), expectedValue, newValue });
const price = "item/1/720846/price", count = "item/1/720846/count";
const receipt = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);
const extra = { TaskChainConfigs: [{ ChainKey: "Order", ChainName: { InputText: "取餐" }, Nodes: [{ NodeKey: "Ready", IsEndpoint: true }] }],
  EndingConfig: [{ Key: "AfterCoffee", Name: { InputText: "喝完了" } }] };
const shelf = [{ ShopKey: cafe, ShopMoney: 500, ShopItemData: [{ ItemId: 720833, Price: 5, Count: 7 },
  { ItemId: 720846, Price: 5, Count: 5 }, { ItemId: 10001, Price: 5, Count: 5 }] },
{ ShopKey: weapon, ShopMoney: 10000, ShopItemData: [{ ItemId: 30002, Price: 500, Count: 100 }], OverridePriceConfig: true }];

async function put(dir, file, content) {
  const target = join(dir, file);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2));
}

test("shop page applies only three scalars and rejects stale and invalid shelf edits atomically", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-shop-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const project = join(cwd, parent, "Project_Depersonal");
  const form = { Module: { value: { ModuleKey: directory, Shop: shelf } }, ModuleRecord: { value: extra } };
  const original = JSON.stringify(form, null, 2);
  await put(project, formPath, original);
  const item = `${config}/Game/Item/720846.txt`;
  await put(project, item, { Data: { value: { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 720846, Price: 10 } } });
  await put(cwd, page, '<body><a href="overview.modpage.html">返回</a></body>');
  const entries = [{ type: "custom", customType: "mod", data: { modPath: parent } }];
  async function apply(id, changes) {
    const request = { id, sourcePage: pageName, changes };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request })}</script>`);
    await applyFieldPage(cwd, entries, `${overview} ${id}`);
    return receipt(await readFile(join(cwd, overview), "utf8"));
  }
  const beforeItem = await readFile(join(project, item));
  const edits = [change(price, "5", "7"), change(count, "5", "3"), change("money", "500", "650")];
  const result = await apply("valid", edits);
  assert.equal(result.result.status, "saved", result.result.message);
  const saved = await readFile(join(project, formPath), "utf8");
  const expected = structuredClone(form);
  expected.Module.value.Shop[0].ShopMoney = 650;
  Object.assign(expected.Module.value.Shop[0].ShopItemData[1], { Price: 7, Count: 3 });
  assert.equal(saved, JSON.stringify(expected, null, 2));
  assert.deepEqual(receipt(await readFile(join(cwd, page), "utf8")).saved, Object.fromEntries(edits.map(({ field, newValue }) => [field, newValue])));
  const pageSaved = await readFile(join(cwd, page));
  const bad = await apply("decimal-stock", [change(price, "7", "8"), change(count, "3", "2.5")]);
  assert.equal(bad.result.status, "error");
  assert.match(bad.result.message, /SHOP_FIELD_INVALID.*\/count/);
  const overflow = await apply("overflow-price", [change(price, "7", "2147483648")]);
  assert.match(overflow.result.message, /SHOP_FIELD_INVALID.*\/price/);
  const stale = await apply("stale", [change(price, "5", "8")]);
  assert.match(stale.result.message, /SHOP_FIELD_CONFLICT/);
  const wrongRow = await apply("wrong-item", [change("item/1/10001/count", "3", "0")]);
  assert.match(wrongRow.result.message, /SHOP_FIELD_NOT_FOUND/);
  assert.equal(await readFile(join(project, formPath), "utf8"), saved);
  assert.deepEqual(await readFile(join(cwd, page)), pageSaved);
  assert.deepEqual(await readFile(join(project, item)), beforeItem);
  const zero = await apply("zero-stock", [change(count, "3", "0")]);
  assert.equal(zero.result.status, "saved", zero.result.message);
  assert.equal(parseEs3(await readFile(join(project, formPath), "utf8")).Module.value.Shop[0].ShopItemData[1].Count, 0);
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
test("Reverse Summon cafe keeps the authentic weapon shop, task chains, endings and opening action", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-shop-workshop-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const src = join(workshop, "GameModules", directory);
  const original = await readFile(join(src, "ModuleForm.txt"), "utf8");
  const room = await readFile(join(src, "Room/GAFEIGUAN.txt"));
  const project = join(cwd, "Project_Depersonal");
  await put(project, formPath, original);
  await put(project, `${config}/GameModules/${directory}/Room/GAFEIGUAN.txt`, room);
  const cli = fileURLToPath(new URL("../tools/list-shop-fields.mjs", import.meta.url));
  const listed = JSON.parse(execFileSync(process.execPath, [cli, join(project, formPath), cafe], { encoding: "utf8" }));
  assert.deepEqual(listed.shops.map(shop => shop.key), [cafe]);
  assert(listed.shops[0].entrances.some(entry => entry.file === "Room/GAFEIGUAN.txt"));
  assert(listed.shops[0].fields.some(entry => entry.field === field(price) && entry.value === "5"));
  const plan = await planShopFields(cwd, new Set([formPath]), [change(price, "5", "7"), change(count, "5", "3"), change("money", "500", "650")]);
  assert.equal(plan.writes.length, 1);
  const expected = parseEs3(original);
  const target = expected.Module.value.Shop.find(shop => shop.ShopKey === cafe);
  assert(expected.Module.value.Shop.find(shop => shop.ShopKey === weapon).OverridePriceConfig);
  assert(expected.ModuleRecord.value.TaskChainConfigs.length);
  assert(expected.ModuleRecord.value.EndingConfig.length);
  target.ShopMoney = 650;
  Object.assign(target.ShopItemData[1], { Price: 7, Count: 3 });
  assert.deepEqual(parseEs3(plan.writes[0].bytes.toString()), expected);
  await assert.rejects(planShopFields(cwd, new Set([formPath]), [change(count, "5", "-1")]), /SHOP_FIELD_INVALID/);
  assert.equal(await readFile(join(src, "ModuleForm.txt"), "utf8"), original);
  assert.deepEqual(await readFile(join(project, `${config}/GameModules/${directory}/Room/GAFEIGUAN.txt`)), room);
});
