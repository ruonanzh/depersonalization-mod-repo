import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
const root = resolve(import.meta.dirname, "..");
const require = createRequire(
  join(
    process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"),
    "package.json",
  ),
);
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const { readEndingWorkbook } = await jiti.import(
  join(root, ".pi/lib/ending-xlsx.ts"),
);
const { profileLocalizationWorkbook } = await jiti.import(
  join(root, ".pi/lib/profile-localization-workbook.ts"),
);
const extension = await jiti.import(
  join(root, ".pi/extensions/dp-apply-fields.ts"),
);
let save;
test("room named .txt saves localized title without changing its room key", async (t) => {
  const modRoot = mkdtempSync(join(tmpdir(), "room-title-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const folder = join(
    modRoot,
    "Project_Depersonal/Assets/Resources/Config/GameModules/M/Room",
  );
  mkdirSync(folder, { recursive: true });
  const filePath = join(folder, ".txt"),
    previous = JSON.stringify({
      Room: {
        value: {
          __type: "TextRoomConfig,Assembly-CSharp",
          RoomKey: "神社",
          ModuleKey: "M",
          Localization_RoomName: { InputText: "Old", TarKey: "" },
        },
      },
    });
  writeFileSync(filePath, previous);
  const saved = JSON.parse(
    await save({
      modRoot,
      filePath,
      previous,
      content: previous.replace("Old", "New"),
    }),
  );
  assert.equal(saved.Room.value.RoomKey, "神社");
  assert.ok(saved.Room.value.Localization_RoomName.TarKey);
  assert.ok(existsSync(join(folder, "../../Localization_TextRoom_M.xlsx")));
});
test("sheet saves ignore unrelated asset links but reject a redirected translation folder", async (t) => {
  const modRoot = mkdtempSync(join(tmpdir(), "sheet-scope-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const project = join(modRoot, "Project_Depersonal"),
    config = join(project, "Assets/Resources/Config"),
    dir = join(config, "Game/Item");
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, "42.txt"),
    previous = JSON.stringify({
      Data: {
        value: { ItemId: 42, ItemName: { InputText: "Old", TarKey: "" } },
      },
    }),
    content = previous.replace("Old", "New");
  writeFileSync(filePath, previous);
  const other = join(modRoot, "other");
  mkdirSync(other);
  const books = join(config, "GameModules");
  symlinkSync(other, books, "junction");
  const request = { modRoot, filePath, previous, content };
  await assert.rejects(save(request), /Link or special file/);
  assert.equal(readFileSync(filePath, "utf8"), previous);
  rmSync(books, { recursive: true });
  symlinkSync(other, join(project, "unrelated-assets"), "junction");
  await save(request);
  assert.ok(existsSync(join(books, "Localization_Item_42.xlsx")));
  assert.match(readFileSync(filePath, "utf8"), /New/);
});
test("nested item text uses the effective ID, respects cached books and preserves other fields", async (t) => {
  const { itemEffectiveId } = await import("../.pi/lib/item-id.ts");
  const modRoot = mkdtempSync(join(tmpdir(), "sheet-item-"));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const root = join(modRoot, "Project_Depersonal/Assets/Resources/Config");
  const dir = join(root, "Game/Item"),
    books = join(root, "GameModules");
  mkdirSync(dir, { recursive: true });
  mkdirSync(books, { recursive: true });
  const filePath = join(dir, "renamed.txt");
  const text = (InputText) => ({ InputText, TarKey: "" });
  const row = {
    ItemId: 1,
    UniqueKey: "盐灯💡",
    ItemDes: text("旧说明"),
    EquipmentConfigData: { ConfirmEquipDesc: text("旧提示") },
    ConfigData: [{ OverrideDesc: text("旧效果") }],
    extra: { InputText: "旧字段" },
  };
  const stem = "Localization_Item_" + itemEffectiveId(row);
  const cache = join(books, stem + "_OnlyLoad.txt");
  writeFileSync(cache, "unmodified");
  const previous = JSON.stringify({ Data: { value: row } });
  writeFileSync(filePath, previous);
  const content = previous.replaceAll("旧", "新");
  const saved = JSON.parse(await save({ modRoot, filePath, previous, content }))
    .Data.value;
  const rows = await readEndingWorkbook(join(books, stem + "_Edits1.xlsx"));
  assert.equal(rows.length, 4);
  for (const slot of [
    saved.ItemDes,
    saved.EquipmentConfigData.ConfirmEquipDesc,
    saved.ConfigData[0].OverrideDesc,
  ]) {
    assert.equal(rows.find((r) => r[0] === slot.TarKey)[1], slot.InputText);
  }
  assert.deepEqual(saved.extra, { InputText: "新字段" });
  assert.equal(readFileSync(cache, "utf8"), "unmodified");
  assert.equal(existsSync(join(books, stem + ".xlsx")), false);
});
extension.default({
  registerCommand(name, options) {
    if (name === "dp-apply-fields")
      save = async (request) => {
        assert.equal(options.saveDocument, undefined);
        assert.equal(options.editorActions.save_document.mode, "write");
        return options.editorActions.save_document.run(request);
      };
  },
});
test("source changes preserve array bindings when reordered and never replace custom keys", async () => {
  const { sheetTextChanges } = await import("../.pi/lib/sheet-document.mjs");
  const a = { TarKey: "a", InputText: "甲" },
    b = { TarKey: "b", InputText: "乙" };
  const prior = { CharacterNamePool: [a, b] };
  assert.equal(
    sheetTextChanges("character", prior, { CharacterNamePool: [b, a] }).length,
    0,
  );
  const edits = sheetTextChanges("character", prior, {
    CharacterNamePool: [{ ...b, InputText: "新乙" }, a],
  });
  assert.equal(edits.length, 1);
  assert.equal(edits[0].previous, b);
  assert.equal(
    sheetTextChanges("item", { ItemName: a }, { ItemName: b })[0].manual,
    true,
  );
});
for (const [table, field, identity, label] of [
  ["Charator", "CharacterName", "CharacterId", "NPC"],
  ["Item", "ItemName", "ItemId", "Item"],
]) {
  test(
    table +
      " synchronizes edited Chinese, preserves shared keys, other languages and original ES3 tokens",
    async (t) => {
      const modRoot = mkdtempSync(join(tmpdir(), "sheet-save-"));
      t.after(() => rmSync(modRoot, { recursive: true, force: true }));
      const config = join(
          modRoot,
          "Project_Depersonal/Assets/Resources/Config",
        ),
        dir = join(config, "Game", table),
        books = join(config, "GameModules");
      mkdirSync(dir, { recursive: true });
      mkdirSync(books, { recursive: true });
      const filePath = join(dir, "42.txt"),
        book = join(books, "Localization_" + label + "_42.xlsx");
      const old = profileLocalizationWorkbook([
        ["Key", "Chinese", "English"],
        ["shared", "原名", "Name"],
      ]);
      writeFileSync(book, old);
      const previous = JSON.stringify(
        {
          Data: {
            value: {
              [identity]: 42,
              [field]: { InputText: "原名", TarKey: "shared", SheetKey: "" },
              unknown: "raw",
              number: 1,
            },
          },
        },
        null,
        2,
      ).replace('"raw"', "9876543210987654321");
      writeFileSync(filePath, previous);
      const content = previous
        .replace("原名", "新名")
        .replace('"number": 1', '"number": 2');
      const request = { modRoot, filePath, previous, content };
      const collision = join(books, "Localization_Other.xlsx");
      writeFileSync(
        collision,
        profileLocalizationWorkbook([
          ["Key", "Chinese"],
          ["shared", "别的名称"],
        ]),
      );
      await assert.rejects(save(request), /LOCALIZATION_CONFLICT/);
      assert.equal(readFileSync(filePath, "utf8"), previous);
      assert.deepEqual(readFileSync(book), old);
      rmSync(collision);
      const saved = await save(request),
        key = JSON.parse(saved).Data.value[field].TarKey;
      assert.notEqual(key, "shared");
      assert.equal(saved, content.replace("shared", key));
      assert.equal(readFileSync(filePath, "utf8"), saved);
      const rows = await readEndingWorkbook(book);
      assert.deepEqual(rows.slice(1), [
        ["shared", "原名", "Name"],
        [key, "新名", "Name"],
      ]);
      const intact = readFileSync(book);
      await assert.rejects(
        save({ ...request, content: content.replace("新名", "过期") }),
        /PROJECT_CHANGED/,
      );
      assert.deepEqual(readFileSync(book), intact);
      const next = saved.replace("新名", "再改");
      await save({ ...request, previous: saved, content: next });
      assert.equal((await readEndingWorkbook(book)).at(-1)[1], "再改");
      const beforeClear = readFileSync(filePath, "utf8");
      const empty = await save({
        ...request,
        previous: beforeClear,
        content: beforeClear.replace("再改", ""),
      });
      assert.equal(JSON.parse(empty).Data.value[field].TarKey, "");
      assert.equal((await readEndingWorkbook(book)).length, 4);
      const custom = empty
        .replace('"SheetKey": ""', '"SheetKey": "custom"')
        .replace('"InputText": ""', '"InputText": "自定义"');
      assert.equal(
        await save({ ...request, previous: empty, content: custom }),
        custom,
      );
      assert.equal((await readEndingWorkbook(book)).length, 4);
      assert.equal(existsSync(join(dir, "41.txt")), false);
      await assert.rejects(
        save({ ...request, filePath: join(modRoot, "unrelated.txt") }),
      );
    },
  );
}
