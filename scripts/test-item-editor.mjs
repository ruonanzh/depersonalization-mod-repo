import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createItemBook } from "../.pi/lib/item-fields.mjs";
import { openItem, checkItemChanges } from "../.pi/lib/item-document.mjs";
import { itemSnapshot } from "../.pi/lib/item-candidates.mjs";
import { createCharacterBook } from "../.pi/lib/character-fields.mjs";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
const source = readFileSync(
  new URL(
    "../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/Game/Item/906001.txt",
    import.meta.url,
  ),
  "utf8",
);
const data = itemSnapshot(),
  book = createItemBook(data.explore);
test("Item performances can choose sound and character effects from the existing registry", () => {
  for (const [kind, type] of [["sound", 2], ["roleFx", 10001]]) {
    assert.equal(book.types[kind]?.resource, type);
    assert.ok(data.base.values[kind]?.length);
  }
});
test("icon options name the items that use them without changing their keys", () => {
  const icons = new Map(data.base.values.icon);
  assert.match(icons.get("icon_item_yusan"), /雨伞/);
  assert.match(icons.get("icon_item_xiongzhen"), /珊德拉的胸针碎片/);
  assert.equal(new Set(icons.values()).size, icons.size);
  for (const [key, title] of data.base.values.alternateIcon)
    assert.doesNotMatch(title, /图标 \d+$/, key);
});
test("both editors use identical typed validation, choices and eight field columns", () => {
  const character = createCharacterBook();
  assert.deepEqual(book.columns, character.columns);
  for (const r of book.fields)
    for (const col of Object.keys(book.columns))
      assert.ok(r[col], r.short + " " + col);
  for (const key of Object.keys(JSON.parse(source).Data.value))
    assert.ok(book.field(key), key);
  for (const input of ["-1", "1.2", "2147483648", "3", ""])
    assert.deepEqual(
      book.validate(book.field("Price"), input, 7),
      character.validate(character.field("Strength"), input, 7),
    );
  for (const key of ["ItemId", "UniqueKey", "ItemType"])
    assert.equal(book.field(key).readOnly, true);
  assert.equal(book.field("ItemType").scope, "游戏本体");
  assert.equal(book.field("Disassemble.Items.Ids[3]").scope, "Both");
});
test("item reference choices include both offline sources and the mod effective ID", () => {
  const id = itemEffectiveId({ ItemId: 99, UniqueKey: "盐灯💡" });
  const catalog = book.candidates(data, {
    item: [[id, "盐灯", 1]],
    icon: [["lamp", "灯"]],
  });
  const r = book.field("Disassemble.Items.Ids[]");
  assert.equal(
    book.newEntry("Disassemble.Items.Ids", String(id), { catalog }),
    id,
  );
  assert.equal(book.validate(r, 12345678, 0, { catalog }).level, "warning");
  for (const origin of ["base", "MDJX"]) {
    assert.ok(data[origin].values.icon.length);
    assert.ok(data[origin].values.item.length);
  }
  assert.deepEqual(
    book.select(book.field("IconPathReference.Key"), "lamp", {
      owner: { ReferenceType: 0 },
      catalog,
    }),
    { value: "lamp", patch: { ReferenceType: 1004 } },
  );
  assert.equal(
    book.select(book.field("IconPathReference.Key"), "lamp", {
      owner: { ReferenceType: 1001 },
      catalog,
    }),
    undefined,
  );
});
test("icon dropdown follows each record's resource type without changing its registry", () => {
  const catalog = book.candidates(data);
  for (const [type, kind, origin] of [
    [1006, "skillIcon", "base"],
    [1021, "alternateIcon", "MDJX"],
  ]) {
    const owner = { ReferenceType: type },
      r = book.field("IconPathReference.Key");
    const key = data[origin].values[kind][0][0];
    assert.equal(book.target(r, owner).kind, kind);
    assert.deepEqual(book.select(r, key, { owner, catalog }), { value: key });
  }
});
function roundtrip(raw) {
  const model = openItem(raw);
  assert.equal(model.encode(), raw);
  function visit(value, path) {
    const rule = book.field(path);
    assert.ok(rule, path);
    if (rule.readOnly) return;
    if (value && typeof value === "object")
      for (const [k, v] of Object.entries(value))
        visit(v, Array.isArray(value) ? path + "[]" : path + "." + k);
  }
  const v = model.data.Data.value;
  for (const [k, x] of Object.entries(v)) visit(x, k);
  v.Price = 111;
  assert.equal(openItem(model.encode()).data.Data.value.Price, 111);
}
test("reference item containers have named controls or explicit read-only boundaries", () => {
  roundtrip(source);
  roundtrip(
    readFileSync(
      new URL(
        "../reference/lost_and_found/Project_Depersonal/Assets/Resources/Config/Game/Item/888201.txt",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(book.field("ConfigData").fixedOrder, true);
  assert.equal(
    book.field("EquipmentConfigData.Damage.SuckBloodRatio").control,
    "decimal",
  );
  assert.equal(book.field("EquipmentConfigData.Damage.Value").control, "dice");
  assert.equal(
    new Set(book.fields.map((r) => r.short)).size,
    book.fields.length,
  );
});
const root = process.env.DP_OFFLINE_27502592;
test(
  "base and MDJX items round-trip in memory without rewriting any source files",
  { skip: !root },
  () => {
    for (const prefix of [
      "",
      "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config",
    ]) {
      const folder = join(root, prefix, "Game/Item");
      const files = readdirSync(folder).filter((name) => name.endsWith(".txt"));
      assert.ok(files.length);
      for (const file of files)
        roundtrip(readFileSync(join(folder, file), "utf8"));
    }
  },
);
test("optional reference fields accept the unset value without looking up record zero", () => {
  const catalog = book.candidates(data);
  for (const path of ["MythicalId", "ThrowConfigData.TargetFilter.BuffId"]) {
    const r = book.field(path);
    assert.equal(book.validate(r, "0", 3, { catalog }).level, "ok");
    assert.deepEqual(book.select(r, "0", { catalog }), { value: 0 });
    assert.equal(catalog.options(r.lookup, {}, {}, path)[0][0], 0);
  }
  assert.equal(
    book.select(book.field("BuffsLink[]"), "0", { catalog }),
    undefined,
  );
});
test("item edits preserve ES3 tokens, unknown sections, references and IDs", () => {
  const raw = source.replace(
    '"Price": 0',
    '"future": {1: 0, "x": NaN, "id": 9223372036854775807}, "Price": 0',
  );
  const model = openItem(raw);
  assert.equal(model.encode(), raw);
  model.data.Data.value.Price = 12;
  assert.equal(model.encode(), raw.replace('"Price": 0', '"Price": 12'));
  model.data.Data.value.Disassemble.Items.Ids.push(1.5);
  assert.throws(() => model.encode(), /Disassemble\.Items\.Ids\[0\]/);
  const prev = JSON.parse(source),
    bad = structuredClone(prev);
  bad.Data.value.Price = "1";
  assert.throws(() => checkItemChanges(bad, prev), /Price/);
  assert.throws(() =>
    openItem(source.replace("MOD.ItemData", "MOD.CharacterData")),
  );
  assert.throws(() =>
    openItem(source.replace('"ItemId": 906001', '"ItemId": 1.1')),
  );
  assert.equal(
    openItem(source.replace('"UniqueKey": null', '"UniqueKey": "盐灯💡"')).data
      .Data.value.ItemId,
    906001,
  );
});
