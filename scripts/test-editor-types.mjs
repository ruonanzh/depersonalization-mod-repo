import assert from "node:assert/strict";
import test from "node:test";

test("editor types require the exact class and a recognized assembly", async () => {
  const { gameTypeName, isGameType } = await import("../.pi/lib/editor-types.ts");
  for (const assembly of ["Assembly-CSharp", "Project.Scripts.Runtime"]) {
    const tag = "MOD.ItemData," + assembly;
    assert.equal(gameTypeName(tag), "MOD.ItemData");
    assert.ok(isGameType(tag, "MOD.ItemData"));
    assert.ok(!isGameType(tag, "ItemData"));
    assert.ok(!isGameType(tag, "MOD.MagicData"));
  }
  for (const tag of [undefined, null, 3, {}, "", "MOD.ItemData", ",Assembly-CSharp",
    "MOD.ItemData,UnknownAssembly", "MOD.ItemData,Assembly-CSharp,Project.Scripts.Runtime"]) {
    assert.equal(gameTypeName(tag), undefined);
    assert.ok(!isGameType(tag, "MOD.ItemData"));
  }
});

const assets = process.env.DP_OFFLINE_27502592;
test("27502592 original records and supported rooms expose editor fields", { skip: !assets }, async t => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(ts|cjs)$/.test(specifier)
      ? specifier + ".ts" : specifier, context);
  } });
  t.after(() => hooks.deregister());
  const { parseEs3 } = await import("../.pi/lib/es3.ts");
  const { itemDefinitions } = await import("../.pi/lib/apply-item-fields.ts");
  const { magicDefinitions } = await import("../.pi/lib/apply-magic-fields.ts");
  const { traitDefinitions } = await import("../.pi/lib/apply-trait-fields.ts");
  const { catalogTextFields } = await import("../.pi/lib/apply-catalog-text-fields.ts");
  const { textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
  const counts = {};
  const failures = [];
  for (const table of ["Item", "Magic", "Buff", "Trait", "BattleSkill", "MythicalItem", "MonsterBattleSkill"]) {
    const root = join(assets, "Game", table);
    counts[table] = 0;
    for (const file of readdirSync(root).filter(name => name.endsWith(".txt"))) {
      const source = readFileSync(join(root, file), "utf8");
      const data = parseEs3(source)?.Data;
      const tag = data?.value?.__type ?? data?.__type;
      if (!tag?.endsWith(",Project.Scripts.Runtime") && !tag?.startsWith("MOD.MonsterBattleSkillTableData,")) continue;
      try {
        const record = table === "Item" ? itemDefinitions(source) : table === "Magic" ? magicDefinitions(source)
          : table === "Buff" || table === "Trait" ? traitDefinitions(source, table.toLowerCase())
          : catalogTextFields(source, table);
        assert.equal(record.id, Number(file.slice(0, -4)));
        counts[table]++;
      } catch (error) { failures.push([table, file, error.message]); }
    }
  }
  counts.rooms = 0;
  const root = join(assets, "GameModules");
  for (const module of readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory())) {
    const dir = join(root, module.name, "Room");
    if (!readdirSync(join(root, module.name)).includes("Room")) continue;
    for (const file of readdirSync(dir).filter(name => name.endsWith(".txt"))) {
      const data = parseEs3(readFileSync(join(dir, file), "utf8"));
      if (!/^(Text|Map|Explore)RoomConfig,Project\.Scripts\.Runtime$/.test(data?.Room?.value?.__type)) continue;
      try {
        textRoomFields(data, module.name, file.slice(0, -4));
        counts.rooms++;
      } catch (error) { failures.push([module.name, file, error.message]); }
    }
  }
  t.diagnostic(JSON.stringify(counts));
  assert.deepEqual(failures.slice(0, 3), []);
  assert.deepEqual(counts, { Item: 42, Magic: 6, Buff: 98, Trait: 5, BattleSkill: 4, MythicalItem: 2, MonsterBattleSkill: 73, rooms: 33 });
});
