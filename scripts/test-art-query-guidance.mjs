import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const cases = [
  ["battle", "skill", "1006", "icons", "kind=image", "UseCustomIcon"],
  ["trait", "buff", "1007", "icon", "kind=image", "IconPathReference"],
  ["text-room", "image", "1013", "DefaultRoomCover", "RoomCoverRes", "preview_mod_room"],
  ["shop", "image", "1019", "ShopKey", "RoleImgReference"],
  ["map", "image", "1020", "DefaultMapBg", "preview_mod_room"],
  ["room", "image", "1021", "kind=room", "roomId", "roomStructure", "roomRecords", "sprite._ES3Ref"],
];

for (const [name, kind, type, ...fields] of cases) {
  test(name + " art guidance uses the matching asset query and reference fields", () => {
    const path = new URL("../.pi/skills/" + name + "-art-design/SKILL.md", import.meta.url);
    const source = readFileSync(path, "utf8");
    const queries = Array.from(source.matchAll(/find_game_asset\((\{[^\n]*?\})\)/g), match => JSON.parse(match[1]));
    assert.ok(queries.some(query => query.kind === kind && Array.isArray(query.keywords)
      && query.keywords.some(word => typeof word === "string" && word.trim())), "missing keyword query for " + kind);
    for (const field of [type, "ReferenceType", "Key", "fileAvailable=false", ...fields]) {
      assert.ok(source.includes(field), "missing " + field);
    }
    assert.ok(!source.includes("`resources`"), "obsolete resources guidance");
  });
}
