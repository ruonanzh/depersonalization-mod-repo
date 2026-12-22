import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function skill(name) {
  return readFileSync(new URL(`../.pi/skills/${name}/SKILL.md`, import.meta.url), "utf8");
}

test("creator separates asset discovery, record checks and runtime behavior", () => {
  const research = skill("mod-creator").split("### 查资料")[1].split("查模块或房间时")[0];
  assert.match(research, /已安装 DLC.*现有资源.*`find_game_asset`.*近义词.*资源键.*名称、来源和匹配字段.*同音词.*更具体的关键词/);
  assert.match(research, /原版记录和实际引用.*`inspect_game_data`.*先读.*game-inspector\/SKILL\.md/);
});

test("workspace map and creator point to the same vendored skill", () => {
  for (const path of ["AGENTS.md", ".pi/skills/mod-creator/SKILL.md"]) {
    const url = new URL("../" + path, import.meta.url);
    const link = readFileSync(url, "utf8").match(/\[game-inspector\]\(([^)]+)\)/);
    assert.ok(link, path);
    assert.equal(new URL(link[1], url).href, new URL("../.pi/skills/game-inspector/SKILL.md", import.meta.url).href);
  }
  const inspector = skill("game-inspector");
  for (const action of ["search", "members", "references", "decompile", "il", "callees", "derived"]) {
    assert.ok(inspector.includes(action), action);
  }
});

test("inspector prioritizes targeted API queries and explains cold source queries", () => {
  const guidance = skill("game-inspector").replace(/\s+/g, " ");
  assert.match(guidance, /prefer `inspect_game_api` for targeted inspection/i);
  assert.match(guidance, /`inspect_game_code` for cross-file source searches[^.]*current dump/i);
  assert.match(guidance, /missing or stale dump[^.]*full rebuild[^.]*first source query/i);
});

test("setup checks the bundled runtime and probe without SDK installation", () => {
  const setup = skill("setup-workspace");
  assert.match(setup, /`check_runtime`.*运行时.*探针/);
  assert.match(setup, /`install_runtime`.*修复.*不下载/);
  assert.doesNotMatch(setup, /runtime\.dotnet|SDK [0-9]|编译并运行/);
});

for (const name of ["room-design", "room-art-design"]) {
  test(name + " requests room details by ID alone and locates objects in records", () => {
    const text = skill(name);
    if (name === "room-design") {
      assert.match(text, /`find_game_asset`.*`kind="room"` 和 `keywords`.*再只传/);
      assert.doesNotMatch(text, /看候选房间的全景/);
    }
    assert.match(text, /只传 `kind="room"` 和返回的 `roomId`.*`roomStructure`.*`roomRecords`.*定位物件/);
  });
}

test("creator lists every registered asset kind exactly once", async () => {
  const { createRequire } = await import("node:module");
  const { resolve } = await import("node:path");
  const require = createRequire(resolve(process.env.PI_DESKTOP_DIR ?? resolve(import.meta.dirname, "../../pi-desktop"), "package.json"));
  const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
  const extension = await jiti.import(resolve(import.meta.dirname, "../.pi/extensions/find-game-asset.ts"));
  let kinds;
  extension.default({ registerTool: tool => { kinds = tool.parameters.properties.kind.anyOf.map(x => x.const); } });
  const table = skill("mod-creator").split(/\|\s*要查什么\s*\|\s*`?kind`?\s*\|/)[1]?.split(/\r?\n\r?\n/)[0] ?? "";
  const rows = [...table.matchAll(/\|\s*`(\w+)`\s*\|/g)].map(row => row[1]);
  assert.deepEqual(rows.sort(), kinds.sort());
});

test("creator distinguishes direct references, name conflicts and DLC dependencies", () => {
  assert.match(skill("mod-creator"), /原版已登记资源.*`reference`.*类型匹配.*无需提取或重新登记.*同名资源.*DLC.*依赖/);
});

for (const [name, examples, guidance] of [
  ["room-design", { music: "battle_lvl3", sound: "Wood_Boards_Walk" }, /ReferenceType=1.*ReferenceType=2.*AudioRes.*优先加载.*探索和战斗/],
  ["role-model-design", { animation: "Model_NPC_744_SP_2" }, /SpineAnimConfigName.*SpineAnimationList.*大小写.*不能证明动画可以播放/],
  ["magic-design", { magic: "枯萎术" }, /候选 ID.*inspect_game_data.*record.*Magic/],
  ["item-design", {}, /find_game_asset.*kind=item.*kind=mythicalItem.*Index.*ItemId/],
  ["battle-design", {}, /find_game_asset.*`kind` 设为 `effect`.*ReferenceType=10001.*CommonEffectId.*EffectName/],
]) {
  test(name + " routes asset searches and checks the target fields", () => {
    const doc = skill(name);
    const calls = [...doc.matchAll(/find_game_asset\((\{.*?\})\)/g)].map(m => JSON.parse(m[1]));
    for (const [kind, term] of Object.entries(examples)) {
      assert.deepEqual(calls.find(c => c.kind === kind), { kind, keywords: [term] });
    }
    assert.match(doc, guidance);
  });
}
