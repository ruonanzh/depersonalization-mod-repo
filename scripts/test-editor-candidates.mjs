import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { editorSnapshotConfigs } from "../tools/shipped-configs.ts";
import { candidates } from "./export-editor-candidates.mjs";

const snapshot = (source) =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../editors/candidates", source + ".json"),
      "utf8",
    ),
  );
const characterTables = [
  "Item",
  "Career",
  "Magic",
  "Buff",
  "Trait",
  "BattleSkill",
  "MonsterBattleSkill",
  "Charator",
  "RoleModel",
];
test("offline snapshots keep per-source keys, including collisions, and exclude project data", () => {
  const base = snapshot("base"),
    md = snapshot("MDJX");
  assert.equal(base.build, md.build);
  for (const [data, source, sizes, portraits] of [
    [base, "base", [420, 9, 32, 583, 177, 70, 156, 205, 263], 182],
    [md, "MDJX", [65, 0, 0, 100, 6, 11, 19, 74, 45], 17],
  ]) {
    assert.equal(data.source, source);
    assert.deepEqual(
      characterTables.map((k) => data.tables[k]?.length ?? 0),
      sizes,
    );
    assert.equal(data.resources[1001].keys.length, portraits);
    assert.ok(data.tables.Charator.some((c) => c.key === 99999));
    assert.ok(data.tables.RoleModel.some((m) => m.actions.includes("idle")));
    assert.doesNotMatch(
      JSON.stringify(data),
      /ExtraUGCProject|3098816861|3149119351|AppKey|__type|InputText|StreamingAssets/,
    );
    for (const { registrations, keys } of Object.values(data.resources)) {
      assert.equal(new Set(keys).size, keys.length);
      assert.ok(keys.length <= registrations);
    }
    for (const rows of Object.values(data.tables))
      for (const { key } of rows)
        assert.ok(Number.isInteger(key) || (typeof key === "string" && key));
  }
  assert.equal(base.tables.Item.find((r) => r.key === 100).name, "赤手空拳");
  assert.equal(
    md.tables.MonsterBattleSkill.find((r) => r.key === 458488900).name,
    "洞悉",
  );
});

test("export reads effective item IDs and registered keys, preserving unnamed entries", (t) => {
  const root = mkdtempSync(join(tmpdir(), "dp-snapshot-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(path, data) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data));
  }
  put("Game/Item/other.txt", {
    Data: { value: { UniqueKey: "218527", ItemId: 0 } },
  });
  put("Game/ChatParam/1.txt", { Data: { value: { AppKey: "omit" } } });
  const legacy = [{ Key: "old", Path: "old" }];
  const registry = {
    HeadIconResUnitDatas: legacy,
    ResourceMap: {
      1001: [
        { Key: "A", Path: "a" },
        { Key: "A", Path: "b" },
        { Key: "B", Path: "" },
      ],
    },
  };
  const scan = () => {
    put("InternalConfigure.txt", {
      ResourceReferenceConfigure: { value: registry },
    });
    return candidates(root, "base", "test");
  };
  const data = scan();
  assert.deepEqual(
    data.tables.Item.map((r) => r.key),
    [878499737],
  );
  assert.deepEqual(data.resources[1001], { registrations: 3, keys: ["A"] });
  assert.ok(!data.tables.ChatParam);
  registry.ResourceMap = {};
  assert.deepEqual(scan().resources[1001].keys, ["old"]);
});

const assets = process.env.DP_OFFLINE_27502592;
test(
  "rebuild both complete snapshots from Steam 27502592",
  { skip: !assets },
  () => {
    for (const [source, root] of Object.entries(
      editorSnapshotConfigs(assets),
    )) {
      assert.deepEqual(candidates(root, source, "27502592"), snapshot(source));
    }
  },
);
