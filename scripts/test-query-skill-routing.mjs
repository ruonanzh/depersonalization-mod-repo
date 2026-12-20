import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function skill(name) {
  return readFileSync(new URL(`../.pi/skills/${name}/SKILL.md`, import.meta.url), "utf8");
}

test("creator separates asset discovery, record checks and runtime behavior", () => {
  const research = skill("mod-creator").split("### 查资料")[1].split("查模块或房间时")[0];
  assert.match(research, /现有素材.*`find_game_asset`.*近义词.*资源键.*名称、来源和匹配字段.*同音词.*评分只用于排序/);
  assert.match(research, /原版记录和实际引用.*`inspect_game_data`.*读取或使用.*`inspect_game_api`/);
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
