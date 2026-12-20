import test from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { mkdtempSync, readdirSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { roomIndex } from "../tools/room-search-index.ts";
import { findCharacterItem } from "../tools/find-character-item.ts";
import { readAssetConfig } from "../.pi/lib/editor-assets.ts";
import { shippedConfigs } from "../tools/shipped-configs.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-compatible-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(path, text) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return { root, write };
}

test("DLC item matches retain their owning registration and quoted names", async t => {
  const { root, write } = fixture(t);
  const project = "DLCUGCProject/New/Project_Depersonal/Assets/Resources/";
  write(project + "Config/Game/Item/12.txt", '{"Data":{"value":{"ItemId":12,"ItemName":{"InputText":"“月”晶"},"IconPathReference":{"ReferenceType":1004,"Key":"“月”晶"}}}}');
  write(project + "Config/InternalConfigure.txt", '{"ResourceReferenceConfigure":{"value":{"ResourceMap":{1004:[{"Key":"“月”晶","Path":"Resources/Texture/Item/gem","Ext":".png"}]}}}}');
  write(project + "Texture/Item/gem.png", "");
  const result = await findCharacterItem(root, "item", ["“月”晶"]);
  assert.deepEqual(result.unreadable, []);
  assert.equal(result.candidates[0].id, 12);
  assert.equal(result.assetMatches[0].sourceType, "bundled_project");
  assert.deepEqual(result.assetMatches[0].reference, { ReferenceType: 1004, Key: "“月”晶" });
});

test("room index supports modern text and legacy delimiters in small and streamed rooms", async t => {
  const { root, write } = fixture(t);
  for (const [label, delimiter] of [['"船上“夜”"', '"'], ['“旧船”', '“']]) {
    const close = delimiter === '"' ? '"' : '”';
    const key = s => delimiter + s + close;
    for (const large of [true, false]) {
      const id = (delimiter === '"' ? "new" : "old") + large;
      write("GameModules/Test/Room/" + id + ".txt", [
        "{", "  " + key("Room") + ": {",
        '    "value": {"__type":"ExploreRoomConfig,Assembly-CSharp","RoomKey":"' + id + '","Localization_RoomName":{"InputText":' + label + '}}',
        "  },", '  "Design":{"value":{', "    " + key("name") + ": " + label,
        '  }},', '  "padding":"' + "x".repeat(large ? 140000 : 0) + '"', "}",
      ].join("\n"));
    }
  }
  const index = await roomIndex(root);
  assert.deepEqual(index.unreadable, []);
  assert.equal(index.entries.length, 4);
  for (const entry of index.entries) {
    const label = entry.key.startsWith("new") ? "船上“夜”" : "旧船";
    assert.equal(entry.label, label);
    assert.ok(entry.objects.includes(label));
  }
});

const assets = process.env.DP_OFFLINE_27502592;
test("27502592 installed game and DLC files are readable without conversion", { skip: !assets }, async t => {
  const counts = [];
  for (const root of shippedConfigs(assets).filter(path => path === assets || path.endsWith(join("MDJX","Project_Depersonal","Assets","Resources","Config")))) {
    let count = 0;
    for (const group of ["Game", "GameModules"]) {
      const base = join(root, group);
      for (const rel of readdirSync(base, { recursive: true })) {
        if (!rel.endsWith(".txt")) continue;
        assert.ok(await readAssetConfig(join(base, rel)), rel);
        count++;
      }
    }
    counts.push(count);
  }
  t.diagnostic(JSON.stringify(counts));
  assert.deepEqual(counts, [3432, 471]);
});

test("item edits round-trip modern and legacy text without rewriting other tokens", async t => {
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(?:ts|cjs)$/.test(specifier)
      ? specifier + ".ts" : specifier, context);
  } });
  t.after(() => hooks.deregister());
  const { itemDefinitions, planItemFields } = await import("../.pi/lib/apply-item-fields.ts");
  const { readFileSync } = await import("node:fs");
  const { root, write } = fixture(t);
  const paths = new Set(), changes = [];
  for (const [id, old, raw] of [[1, "旧铁锤", "“旧铁锤”"], [2, "林间“木棍”", '"林间“木棍”"']]) {
    const file = "Assets/Resources/Config/Game/Item/" + id + ".txt";
    const source = '{"Data":{"value":{"__type":"MOD.ItemData,Assembly-CSharp","ItemId":' + id +
      ',"ItemName":{"InputText":' + raw + '},"keep":' + raw + ',"other":"raw\\/path","stamp":9223372036854775807}}}';
    write(join("Project_Depersonal", file), source);
    paths.add(file);
    const field = itemDefinitions(source).fields.find(f => f.field.endsWith(".name"));
    assert.equal(field.value, old);
    changes.push({ field: field.field, expectedValue: old, newValue: old + "“改”" });
  }
  const result = await planItemFields(root, paths, changes);
  for (const patch of result.writes.filter(w => w.file.endsWith(".txt"))) writeFileSync(patch.file, patch.bytes);
  for (const file of paths) {
    const saved = readFileSync(join(root, "Project_Depersonal", file), "utf8");
    const field = itemDefinitions(saved).fields.find(f => f.field.endsWith(".name"));
    assert.equal(field.value, changes.find(c => c.field === field.field).newValue);
    assert.ok(saved.endsWith(',"other":"raw\\/path","stamp":9223372036854775807}}}'));
    assert.ok(saved.includes(file.endsWith("1.txt") ? '"keep":“旧铁锤”' : '"keep":"林间“木棍”"'));
  }
});
