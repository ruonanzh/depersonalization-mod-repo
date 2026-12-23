import test from "node:test";
import assert from "node:assert/strict";
import { createCharacterBook } from "./character-fields.mjs";

const { columns, fields, field, validate, candidates, target, locked } =
  createCharacterBook({ 101: "测试" });
test("all observed paths have eight documented properties and an executable control", () => {
  assert.deepEqual(Object.keys(columns), [
    "path",
    "name",
    "help",
    "widget",
    "scope",
    "from",
    "check",
    "reset",
  ]);
  assert.equal(new Set(fields.map((f) => f.path)).size, 355);
  for (const f of fields) {
    for (const key of Object.keys(columns))
      assert.ok(
        f[key]?.trim() && !f[key].includes("undefined"),
        f.path + " " + key,
      );
    assert.equal(field(f.path), f);
    assert.ok(["Both", "Mod", "游戏本体", "无", "待核"].includes(f.scope));
    assert.ok(f.control, f.path);
    if (f.type.includes("object"))
      assert.ok(["group", "readonly"].includes(f.control), f.path);
    if (f.type.includes("array"))
      assert.ok(["list", "readonly"].includes(f.control), f.path);
    if (f.control === "reference")
      assert.ok(target(f, { Type: 6, IsMonster: true }), f.path);
  }
  assert.equal(
    field("Data.value.MonsterSkillList.Ids[12]").control,
    "reference",
  );
  assert.equal(field("CharacterDes.InputText").control, "textarea");
  assert.equal(field("CharacterType").control, "enum");
  assert.equal(field("WalkSpeed").control, "decimal");
  assert.equal(field("Strength").control, "integer");
  assert.equal(field("UseNamePool").control, "toggle");
  assert.match(field("UseNamePool").help, /随机.*关闭/);
  assert.match(field("CharacterNamePool").help, /添加/);
  assert.equal(field("CharacterName.TarKey").control, "textKey");
  assert.equal(field("AI.Strategys[0].Actions[1].Id").readOnly, true);
  assert.equal(field("Unknown"), undefined);
});
test("typed navigation distinguishes explicit models, resources, module clues and conditional targets", () => {
  const ref = (p, parent) => target(field(p), parent);
  assert.equal(ref("RoleModeName").page, "RoleModel");
  assert.equal(ref("ModelPathReference.Key").resource, 10002);
  assert.equal(ref("CharacterIconReference.Key").resource, 1001);
  assert.equal(ref("MonsterSkillList.Ids[0]").page, "MonsterBattleSkill");
  assert.equal(ref("BattleClueOption.ClueKey").page, "Module");
  assert.equal(field("BattleClueOption.ClueKey").scope, "Mod");
  assert.equal(ref("CharacterType"), undefined);
  const p = "AI.CommonActions[2].PreferData.Ids[0]";
  assert.equal(ref(p, { Type: 5 }).page, "Item");
  assert.equal(ref(p, { Type: 6 }).page, "Charator");
  assert.equal(ref(p, { Type: 7 }), undefined);
  assert.ok(locked(field(p), { Type: 7 }));
  const a = "AI.CommonActions[2].Id";
  assert.equal(ref(a, { IsMonster: true, IsMagic: true }).page, "Magic");
  assert.equal(ref(a, { IsMonster: true }).page, "MonsterBattleSkill");
  assert.equal(ref(a, { IsItemUsage: true }), undefined);
  assert.ok(
    locked(field("CharacterIconReference.Key"), { ReferenceType: 888 }),
  );
  assert.equal(
    locked(field("CharacterIconReference.Key"), { ReferenceType: 0 }),
    false,
  );
});
test("source selection respects Mod scope, table, resource and filename precedence and AI ownership", () => {
  const values = (name) => ({
    skill: [
      [7, name],
      [8, "other"],
    ],
    battle: [[7, "normal"]],
    person: [[7, name]],
    portrait: [
      ["a", name],
      ["b", name],
    ],
    clue: [["x", name]],
  });
  const local = values("Mod");
  local.portrait.pop();
  const c = candidates(
    { base: { values: values("base") }, MDJX: { values: values("MDJX") } },
    local,
  );
  const origins = (kind, k) => c.matches(kind, k).map((r) => r.source);
  assert.deepEqual(origins("skill", 7), ["Mod", "base", "MDJX"]);
  assert.equal(c.options("skill")[0][2], "当前 Mod / 游戏本体 / MDJX");
  assert.deepEqual(origins("portrait", "b"), ["MDJX", "base"]);
  assert.deepEqual(origins("person", 7), ["base", "MDJX", "Mod"]);
  assert.deepEqual(origins("clue", "x"), ["Mod"]);
  assert.deepEqual(
    c.options("own", { MonsterSkillList: { Ids: [7, 123] } }).map((x) => x[0]),
    ["skill:7"],
  );
  assert.equal(c.options("skill").length, 2);
  assert.equal(
    c.options("own", { MonsterSkillList: { Ids: [7] } })[0][1],
    "Mod",
  );
  assert.equal(c.options("explore").find((x) => x[0] === 101)[1], "测试");
});
test("reject invalid input only, preserve previous value, unknown references, null and old enums", () => {
  const check = (p, raw, previous = 55, options) =>
    validate(field(p), raw, previous, options);
  for (const x of [
    "",
    "1.2",
    "1e2",
    "2147483648",
    "-2147483649",
    "0xff",
    "NaN",
  ]) {
    const r = check("Strength", x);
    assert.equal(r.level, "error", x);
    assert.equal(r.value, 55);
  }
  assert.equal(check("Strength", "-2147483648").value, -2147483648);
  assert.equal(check("WalkSpeed", "1.25").value, 1.25);
  assert.equal(check("WalkSpeed", "Infinity").level, "error");
  assert.equal(check("CharacterType", "99", 99).level, "warning");
  assert.equal(check("DB_Extra", "", null).value, null);
  assert.equal(check("DB_Extra", "", "").value, "");
  assert.equal(check("DB_Extra", "bad dice").level, "warning");
  assert.equal(check("CharacterName.InputText", "", null).value, null);
  assert.equal(check("RoleModeName", "", null).value, null);
  const c = candidates(
    { base: { values: {} }, MDJX: { values: { skill: [[12, "skill"]] } } },
    {},
  );
  const skill = (x) => check("MonsterSkillList.Ids[0]", x, 12, { catalog: c });
  assert.equal(skill("13").level, "warning");
  assert.equal(skill("13").value, 13);
  assert.match(skill("12").message, /MDJX/);
  assert.equal(skill("x").value, 12);
});
test("selection applies only the fields owned by the chosen reference", () => {
  const b = createCharacterBook();
  const catalog = candidates(
    { base: { values: {} }, MDJX: { values: {} } },
    { skill: [[8, "出招"]], portrait: [["a", "头像"]] },
  );
  const choose = (path, key, owner) =>
    b.select(field(path), key, {
      owner,
      character: { MonsterSkillList: { Ids: [8] } },
      catalog,
    });
  const action = "AI.CommonActions[1].Id";
  assert.deepEqual(choose(action, "skill:8", {}), {
    value: 8,
    patch: { Name: "出招", IsMonster: true, IsMagic: false },
  });
  assert.equal(choose(action, "battle:8", {}), undefined);
  assert.equal(choose(action, "skill:8", { IsThrowItem: true }), undefined);
  assert.deepEqual(
    choose("CharacterIconReference.Key", "a", { ReferenceType: 0 }),
    { value: "a", patch: { ReferenceType: 1001 } },
  );
  assert.equal(
    choose("CharacterIconReference.Key", "a", { ReferenceType: 9 }),
    undefined,
  );
  assert.equal(choose("CharacterType", "87", {}), undefined);
  assert.deepEqual(choose("CharacterType", "0", {}), { value: 0 });
});
test("offline projection navigates to actual snapshot files and registrations", async () => {
  const { characterSnapshot } = await import("./character-candidates.mjs");
  const snapshot = characterSnapshot();
  const c = candidates(snapshot, {});
  assert.equal(c.matches("skill", 458488900)[0].title, "洞悉");
  assert.equal(c.matches("skill", 458488900)[0].source, "MDJX");
  assert.match(
    snapshot.MDJX.files.model["靶场警员"],
    /Game\/RoleModel\/BACHANGJINGYUAN\.txt$/,
  );
  assert.match(snapshot.MDJX.files.portrait["t-1-正常"], /HeadIcon\/t-1-正常$/);
  assert.deepEqual(
    c.matches("person", 99999).map((h) => h.source),
    ["base", "MDJX"],
  );
  assert.equal(c.options("clue").length, 0);
});
