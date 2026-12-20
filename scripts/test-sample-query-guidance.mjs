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
    const line = guidance(path, /"action"\s*:\s*"samples"/);
    const args = line.match(/inspect_game_data\((\{.*?\})\)/)?.[1];
    assert.ok(args, "missing sample call");
    assert.deepEqual(JSON.parse(args), { action: "samples", query });
    for (const token of evidence) assert.ok(line.includes(token), token);
  });
}

test("creator distinguishes reference scan and definition assemblies", () => {
  const line = guidance(".pi/skills/mod-creator/SKILL.md", /inspect_game_api.*`references`/);
  assert.match(line, /`search`.*`members`.*`references`.*`decompile`.*`il`/);
  assert.match(line, /`dll`[^。]*扫描.*`targetDll`[^。]*定义/);
});

test("updated game API lookup starts with symbol discovery", () => {
  const line = guidance(".pi/skills/mod-creator/references/native-data.md", "inspect_game_api");
  assert.match(line, /`search`.*GetAllFactoryConfig.*`members`.*`decompile`/);
});
