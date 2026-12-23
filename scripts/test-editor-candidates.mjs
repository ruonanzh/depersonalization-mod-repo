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
import {
  candidateIndex,
  createCandidateIndex,
} from "../.pi/lib/candidate-index.ts";
import { skillCatalog } from "../.pi/lib/character-battle-skills.ts";
import { resolveFieldTexture } from "../.pi/lib/editor-assets.ts";
import { findSnapshot } from "../tools/find-snapshot.ts";
import { skillTarget } from "../.pi/lib/battle-skill-target.ts";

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
  assert.deepEqual(data.resources[1001], {
    registrations: 3,
    keys: ["A"],
    rows: [
      ["A", "a", null],
      ["A", "b", null],
      ["B", "", null],
    ],
  });
  assert.ok(!data.tables.ChatParam);
  registry.ResourceMap = {};
  assert.deepEqual(scan().resources[1001].keys, ["old"]);
});

test("snapshot sources are scoped, versioned and keep ordered conflicts", async () => {
  const index = candidateIndex();
  assert.throws(
    () =>
      createCandidateIndex(snapshot("base"), {
        ...snapshot("MDJX"),
        build: "mismatch",
      }),
    /INCOMPATIBLE/,
  );
  assert.equal(index.lookup("Charator", 99999).catalog.source, "base");
  assert.equal(index.MDJX.model("BACHANGJINGYUAN").key, "靶场警员");
  assert.equal(
    index.MDJX.model("靶场警员").file,
    "Game/RoleModel/BACHANGJINGYUAN.txt",
  );
  assert.equal(index.base.keys(1021).filter((k) => k === "meat_1").length, 1);
  assert.match(index.resource(1021, "meat_1").row.path, /Food\/meat_1$/);
  const key = "MONSTER_whistle_01";
  const rows = index.base.resources(2).get(key);
  assert.equal(rows.length, 2);
  assert.ok(rows[0].order < rows[1].order);
  for (const row of rows) {
    const result = await findSnapshot("sound", [row.path]);
    assert.ok(
      result.assetMatches.some((hit) => hit.path === row.path && hit.ambiguous),
    );
  }
});

test("all twelve keyword searches work without a game directory", async () => {
  for (const [kind, query] of Object.entries({
    character: "棕熊靶子",
    item: "赤手空拳",
    magic: "枯萎术",
    skill: "洞悉",
    buff: "临时属性变化",
    effect: "通用徒手攻击",
    mythicalItem: "咏叹宣叙",
    animation: "靶场警员",
    room: "HYYQZ_01",
    image: "yog_head",
    music: "A Peaceful Time",
    sound: "MONSTER_whistle_01",
  })) {
    const result = await findSnapshot(kind, [query]);
    assert.equal(result.snapshotBuild, "27502592");
    assert.ok(result.shown || result.resourceShown, kind);
    assert.ok(
      (result.assetMatches ?? []).every(
        (hit) => hit.fileAvailable === undefined,
      ),
    );
  }
  const animation = await findSnapshot("animation", ["idle"]);
  assert.ok(
    animation.assetMatches.some(
      (hit) => hit.type === "SpineClip" && hit.key === "idle",
    ),
  );
  const mapping = await findSnapshot("animation", ["Model_NPC_716_SP"]);
  assert.equal(mapping.candidates[0].mappings[0].match, "exact");
  assert.ok(mapping.assetMatches.some((hit) => hit.model === "ChildMale1891B"));
});

test("editor and search agree on MDJX, explicit local skills win and installed data stays isolated", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "dp-offline-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const id = 458488900;
  const hit = (await findSnapshot("skill", [String(id)])).candidates[0];
  const skill = skillCatalog(root)
    .list("monster")
    .find((r) => r.id === id);
  assert.equal(skill.name, hit.name);
  assert.equal(skill.sourcePath, hit.source);
  assert.equal(skill.sourceType, "dlc");
  assert.equal(skillTarget(skill, root).targetLabel, "敌方单体");
  assert.equal(
    skillCatalog(root, root).lookup("monster", id).source,
    "unknown",
  );
  const texture = await resolveFieldTexture(root, root, 1001, "yog_head");
  assert.equal(texture.sourceType, "base_game");
  assert.equal(texture.previewFile, null);
  assert.equal(
    await resolveFieldTexture(root, root, 1001, "yog_head", root),
    undefined,
  );
  const dir = join(root, "Game/MonsterBattleSkill");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "local.txt"),
    JSON.stringify({
      Data: { value: { Id: id, Name: { InputText: "local" } } },
    }),
  );
  assert.equal(skillCatalog(root).lookup("monster", id).name, "local");
});

const assets = process.env.DP_OFFLINE_27502592;
test(
  "rebuild both complete snapshots from Steam 27502592",
  { skip: !assets },
  () => {
    for (const [source, root] of Object.entries(
      editorSnapshotConfigs(assets),
    )) {
      assert.ok(
        JSON.stringify(candidates(root, source, "27502592")) ===
          JSON.stringify(snapshot(source)),
        source,
      );
    }
  },
);
