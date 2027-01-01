import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function skill(name) {
  return readFileSync(new URL(`../.pi/skills/${name}/SKILL.md`, import.meta.url), "utf8");
}

test("workspace map points native ES3 projects to the creator, assets and data", () => {
  const url = new URL("../AGENTS.md", import.meta.url);
  const map = readFileSync(url, "utf8").replace(/\s+/g, " ");
  const link = map.match(/先读\s*\[mod-creator\]\(([^)]+)\)/);
  assert.ok(link, "missing creator entry");
  assert.equal(new URL(link[1], url).href, new URL("../.pi/skills/mod-creator/SKILL.md", import.meta.url).href);
  assert.match(map, /ES3 配置文件/);
  assert.match(map, /原版资源.*`find_game_asset`/);
  assert.match(map, /原版数据.*样例.*`inspect_game_data`/);
  assert.doesNotMatch(map, /game-inspector|inspect_game_(api|code)/);
});

test("creator prioritizes existing ES3 examples, asset discovery and record checks", () => {
  const creator = skill("mod-creator");
  const opening = creator.split("## 1.")[0];
  assert.match(opening, /刚保存的文件.*inspect_game_data.*实例.*检查和交付/);
  assert.match(opening, /玩家明确要求查代码.*影响.*运行规则/);
  const description = creator.split("---")[1];
  assert.match(description, /制作或修改.*先读本技能.*搜索或写入文件.*制作方法.*评估玩法.*mod-installer/);
  assert.match(creator, /新建或修改游戏读取的.*Easy Save 3（ES3）/);
  const research = creator.split("### 查资料")[1].split("查原版或随包工程的模块和房间示例时")[0].replace(/\s+/g, " ");
  assert.match(research, /优先查阅现有工程.*制作 SKILL.*ES3 样例/);
  assert.match(research, /先读目标记录和本次修改涉及的字段.*无需重新调查/);
  assert.match(research, /不要搜索系统临时目录.*其他会话记录.*无关工程/);
  assert.match(research, /未找到指定资源.*保留原有资源/);
  assert.match(skill("map-design"), /传送地图.*transfer-map-design.*修改房间.*保留未启用的/);
  assert.match(skill("transfer-map-design"), /edit_mod_room.*ModuleForm\.txt.*TransferMap\.List.*不要再手动改登记/);
  assert.match(skill("magic-design"), /只修改名称、说明或图标时.*保留已有的消耗.*查看候选预览.*不要根据资源键推断/s);
  assert.match(research, /可复用的资源.*先用 `find_game_asset`/);
  assert.match(research, /核对原版数据.*`inspect_game_data`.*直接读取.*ES3 文件/);
  assert.match(research, /已有资料足以.*停止调研/);
  assert.match(research, /现有资源.*`find_game_asset`.*当前会话绑定的 Mod.*游戏本体和 MDJX 快照.*UniqueKey.*有效编号.*近义词.*资源键.*名称、来源和匹配字段.*同音词.*更具体的关键词/);
  assert.match(research, /原版记录和实际引用.*`inspect_game_data`/);
});

test("creator reserves code inspection for an optional final section after validation", () => {
  const url = new URL("../.pi/skills/mod-creator/SKILL.md", import.meta.url);
  const [workflow, appendix] = skill("mod-creator").split("## 补充：核对游戏代码");
  assert.ok(appendix, "missing optional code inspection section");
  assert.match(workflow, /### 验收结局/);
  assert.doesNotMatch(workflow, /game-inspector|inspect_game_(api|code)/);
  assert.doesNotMatch(appendix, /^## /m);
  assert.match(appendix, /玩家明确要求查询代码.*或.*无法确认.*运行时行为.*\[game-inspector\]/s);
  assert.match(appendix, /优先用 `inspect_game_api`.*跨文件搜索源码.*`inspect_game_code`.*停止查询/s);
  const link = appendix.match(/\[game-inspector\]\(([^)]+)\)/);
  assert.ok(link);
  assert.equal(new URL(link[1], url).href, new URL("../.pi/skills/game-inspector/SKILL.md", import.meta.url).href);
  const inspector = skill("game-inspector");
  for (const action of ["search", "members", "references", "decompile", "il", "callees", "derived"]) {
    assert.ok(inspector.includes(action), action);
  }
});

test("inspector prioritizes targeted API queries and explains cold source queries", () => {
  const guidance = skill("game-inspector").replace(/\s+/g, " ");
  assert.match(guidance, /prefer `inspect_game_api` for targeted inspection/i);
  assert.match(guidance, /`inspect_game_code` for cross-file source searches only when targeted queries/i);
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
