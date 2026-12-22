import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { crc32 } from "node:zlib";
import { dirname, join } from "node:path";
import { saveOnPage } from "./field-page-test-helper.mjs";

const hook = registerHooks({ resolve(s, c, next) {
  return next(c.parentURL?.includes("/.pi/") && s.startsWith(".") && !s.endsWith(".ts") ? s + ".ts" : s, c);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { areaMapContext } = await import("../.pi/lib/apply-area-map-fields.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { gameTypeName } = await import("../.pi/lib/editor-types.ts");
hook.deregister();

function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), "dp-edit-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const mod = "your_mods/Edit", page = mod + "/.preview/item.modpage.html";
  const cfg = join(tmp, mod, "Project_Depersonal/Assets/Resources/Config");
  const modules = join(cfg, "GameModules");
  const loc = join(modules, "Localization_Item_12345.xlsx");
  const item = join(cfg, "Game/Item/12345.txt");
  function put(path, body) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
  }
  copyFileSync(new URL("../mod-repo.json", import.meta.url), join(tmp, "mod-repo.json"));
  put(join(tmp, page), "<body>Test</body>");
  put(item, JSON.stringify({ Data: { __type: "MOD.ItemData,Assembly-CSharp", value: {
    ItemId: 12345, ItemName: { InputText: "before", TarKey: "", SheetKey: "", Characteristic: null }
  } } }));
  let i = 0;
  async function save(before, after) {
    const { result } = await saveOnPage(applyFieldPage, tmp,
      [{ type: "custom", customType: "mod", data: { modPath: mod } }], page, "item-test-" + (++i),
      [{ field: "item.12345.name", expectedValue: before, newValue: after }]);
    assert.equal(result.status, "saved", result.message);
    assert.equal(JSON.parse(readFileSync(item)).Data.value.ItemName.InputText, after);
  }
  return { cfg, modules, loc, item, put, save };
}

test("item saves tolerate ZIP timestamps and preserve existing localization rows", async t => {
  const { save, loc, put } = fixture(t);
  await save("before", "first");
  const bytes = readFileSync(loc), rows = await readEndingWorkbook(loc);
  bytes.writeUInt16LE(0x1200, 10);
  bytes.writeUInt16LE(0x1200, bytes.indexOf(Buffer.from([80,75,1,2])) + 12);
  put(loc, bytes);
  assert.deepEqual(await readEndingWorkbook(loc), rows);
  await save("first", "second");
  assert.deepEqual((await readEndingWorkbook(loc)).map(row => row[1]), ["Chinese", "first", "second"]);
});

test("an external worksheet name survives later edits without overwriting the workbook", async t => {
  const { save, loc, put } = fixture(t);
  await save("before", "first");
  const bytes = readFileSync(loc);
  const name = bytes.indexOf('name="Chinese"');
  assert.ok(name > 0);
  const local = bytes.lastIndexOf(Buffer.from([80,75,3,4]), name);
  const start = local + 30 + bytes.readUInt16LE(local + 26);
  const end = start + bytes.readUInt32LE(local + 18);
  const central = bytes.lastIndexOf("xl/workbook.xml") - 46;
  bytes.write('name="MySheet"', name);
  const crc = crc32(bytes.subarray(start, end));
  bytes.writeUInt32LE(crc, local + 14);
  bytes.writeUInt32LE(crc, central + 16);
  put(loc, bytes);
  await save("first", "second");
  assert.deepEqual(readFileSync(loc), bytes);
  const rows = await readEndingWorkbook(loc.replace(".xlsx", "_Edits1.xlsx"));
  assert.equal(rows[1][1], "second");
});

test("a cached workbook stays untouched and later saves reuse the companion sheet", async t => {
  const { save, loc, put } = fixture(t);
  await save("before", "first");
  const bytes = readFileSync(loc);
  put(loc.replace(".xlsx", "_OnlyLoad.txt"), "{}");
  await save("first", "second");
  await save("second", "third");
  assert.deepEqual(readFileSync(loc), bytes);
  const rows = await readEndingWorkbook(loc.replace(".xlsx", "_Edits1.xlsx"));
  assert.deepEqual(rows.map(row => row[1]), ["Chinese", "second", "third"]);
});

for (const other of ["GameModules/Localization_Elsewhere.xlsx", "Game/Item/56789.txt"]) {
  test("editing a valid item leaves unrelated invalid " + other + " alone", async t => {
    const { save, cfg, put } = fixture(t);
    const file = join(cfg, other);
    put(file, "{");
    await save("before", "first");
    await save("first", "second");
    assert.equal(readFileSync(file, "utf8"), "{");
  });
}

test("resolve an existing Chinese room by its unique registered key without a dictionary", async t => {
  const { cfg, modules, put } = fixture(t);
  const dir = join(modules, "Test");
  put(join(dir, "ModuleForm.txt"), JSON.stringify({ Module: { value: {
    ModuleKey: "Test", Stages: [{ Rooms: [{ DataKey: "A" }, { DataKey: "医生" }] }]
  } } }));
  const data = JSON.stringify({ Room: { value: { RoomKey: "医生", ModuleKey: "Test" } } });
  put(join(dir, "Room/YISHENG.txt"), data);
  const target = async () => (await areaMapContext(cfg, "Test", "A")).target("医生");
  assert.equal((await target())?.filename, "YISHENG.txt");
  put(join(dir, "Room/Other.txt"), data);
  assert.equal(await target(), undefined);
});

test("editor accepts assembly whitespace without accepting unrelated types", () => {
  assert.equal(gameTypeName("MOD.ItemData, Project.Scripts.Runtime "), "MOD.ItemData");
  assert.equal(gameTypeName("MOD.ItemData, Other"), undefined);
});
