import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function guidance(path, tool) {
  const lines = readFileSync(new URL("../" + path, import.meta.url), "utf8").split(/\r?\n/);
  return lines.find(line => line.match(tool)) ?? "";
}

for (const [path, query, evidence] of [
  [".pi/skills/module-design/SKILL.md", "HUANGYANYUQIZHA", ["Room/JIAOTANGDATING.txt", "ModuleClearOption"]],
  [".pi/skills/text-room-design/SKILL.md", "SHUOYUEHEIDA", ["Room/CANGCHUOU.txt", "DefaultRoomCover"]],
  ["docs/native-projects.md", "YUANHANGZHIGUO2", ["DLCUGCProject/MDJX/", "Game/Charator/458487001.txt", "`samples`"]],
]) {
  test(path + " pairs a sample query with its source", () => {
    const byFile = path.startsWith(".pi/");
    const line = guidance(path, byFile ? /"action"\s*:\s*"search".*"file"/ : /"action"\s*:\s*"samples"/);
    const args = line.match(/inspect_game_data\((\{.*?\})\)/)?.[1];
    assert.ok(args, "missing sample call");
    const call = JSON.parse(args);
    if (byFile) {
      assert.equal(call.source, "game");
      assert.ok(call.file.startsWith("GameModules/" + query + "/"));
      assert.ok(call.field);
    } else assert.deepEqual(call, { action: "samples", query });
    for (const token of evidence) assert.ok(line.includes(token), token);
  });
}

function paragraphs(path) {
  return readFileSync(new URL("../" + path, import.meta.url), "utf8").split(/\r?\n\r?\n/);
}

test("creator keeps game-specific assembly coverage and player scope in the code appendix", () => {
  const path = ".pi/skills/mod-creator/SKILL.md";
  const appendix = paragraphs(path).join("\n").split("## 补充：核对游戏代码")[1];
  assert.ok(appendix, "missing optional code inspection section");
  assert.match(appendix, /热更新版.*API 查询.*本机有效的游戏程序集.*没有代码热更新时查 `HotfixBaseline\/pc`.*`check_game_paths`/s);
  const cache = appendix.match(/源码缓存默认覆盖[^。]+/)?.[0];
  for (const name of ["Project.Scripts.Runtime", "Project.Data.Runtime", "Assembly-CSharp"])
    assert.ok(cache?.includes(name), name);
  assert.match(appendix, /旧版 Mono.*默认查询 `Assembly-CSharp`/s);
  assert.match(appendix, /限定程序集.*每次查询.*指定的 `dll`/s);
  assert.match(appendix, /查询代码不表示游戏可以加载代码模组/);
});

test("updated game API lookup covers discovery, relationships and source search", () => {
  const path = ".pi/skills/mod-creator/references/native-data.md";
  const parts = paragraphs(path);
  const intro = parts.find(p => p.includes("GetAllFactoryConfig"));
  const link = intro?.match(/\[game-inspector\]\(([^)]+)\)/)?.[1];
  assert.ok(link);
  assert.equal(new URL(link, new URL("../" + path, import.meta.url)).href,
    new URL("../.pi/skills/game-inspector/SKILL.md", import.meta.url).href);
  const methods = parts.find(p => p.includes("inspect_game_api"));
  assert.match(methods, /`search`.*`members`.*`references` 查调用者.*`callees` 查方法直接调用/s);
  assert.match(methods, /`decompile`.*`inspect_game_code`.*`search`/s);
});

test("runtime diagnostics follow inspection errors without a mandatory preflight", () => {
  const setup = paragraphs(".pi/skills/setup-workspace/SKILL.md");
  assert.ok(setup.some(p => /直接使用 `inspect_game_api` 或 `inspect_game_code`，无需预先检查运行环境/.test(p)));
  assert.ok(setup.some(p => /报告运行环境异常.*check_runtime.*检查失败时.*install_runtime/s.test(p)));
  assert.match(guidance(".pi/extensions/runtime-install.ts", /label:/), /"Runtime Recovery"/);
});
