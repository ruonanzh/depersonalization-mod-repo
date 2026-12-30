import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { addressableLookup } from "../tools/addressables.ts";
import * as battle from "../tools/battle-action-preview.ts";

const location = {
  internalId: "Assets/Resources/Config/BattleConfig.Asset",
  bundle: "config.bundle",
  dependencies: ["config.bundle", "other.bundle", "ui_atlas_battlepanel_a.bundle", "ui_icon_battleskill_b.bundle"],
};
const sprite = { type: 213, pathId: -17n, fileName: "CAB-icons" };

// One Odin enum entry for action 1, referencing the first Unity pointer.
function configBytes(fileId) {
  const blob = Buffer.concat([
    Buffer.from("BattleSkillIcon", "utf16le"),
    Buffer.from("060100000000000000042e1d010200000024006b0001000000000000000b01020000002400760000000000050705", "hex"),
  ]);
  const refs = Math.ceil((52 + blob.length) / 4) * 4;
  const bytes = Buffer.alloc(refs + 16);
  bytes.writeUInt32LE(12, 28);
  bytes.write("BattleConfig", 32);
  bytes.writeUInt32LE(blob.length, 48);
  blob.copy(bytes, 52);
  bytes.writeUInt32LE(1, refs);
  bytes.writeInt32LE(fileId, refs + 4);
  bytes.writeBigInt64LE(sprite.pathId, refs + 8);
  return bytes;
}

function fixture(fileId) {
  const reads = [];
  const config = { type: 114, bytes: configBytes(fileId) };
  const container = [[location.internalId, { asset: { m_PathID: 8n } }]];
  const env = {
    objects: [{ type: 142, read: () => ({ m_Container: container }) }],
    resolve(ptr) {
      if (ptr.m_PathID === 8n) return { status: "found", object: config };
      if (ptr.m_PathID !== sprite.pathId) return { status: "notFound" };
      if (!ptr.m_FileID) return { status: "found", object: sprite };
      return { status: "fileNotLoaded", fileName: sprite.fileName };
    },
  };
  const load = (source) => {
    reads.push(source);
    if (source === location.bundle) return env;
    if (source === location.dependencies[2])
      return { objects: [{ ...sprite, fileName: "CAB-decoy" }, { ...sprite, pathId: 10n }] };
    return { objects: [sprite] };
  };
  return { reads, load, config };
}

test("a local battle icon needs only the config bundle", () => {
  const { reads, load } = fixture(0);
  const result = battle.resolveBattleSprite(location, 1, load);
  assert.equal(result.reader, sprite);
  assert.equal(result.source, location.bundle);
  assert.deepEqual(reads, [location.bundle]);
});

test("external battle icons require both CAB and path ID, skipping unrelated dependencies", () => {
  const { reads, load } = fixture(7);
  const result = battle.resolveBattleSprite(location, 1, load);
  assert.equal(result.reader, sprite);
  assert.equal(result.source, location.dependencies[3]);
  assert.deepEqual(reads, [location.bundle, ...location.dependencies.slice(2)]);
});

test("missing entry, unknown action and corrupt config never select a different icon", () => {
  const { reads, load, config } = fixture(6);
  assert.equal(battle.resolveBattleSprite({ ...location, internalId: "other" }, 1, load), undefined);
  assert.equal(battle.resolveBattleSprite(location, 99, load), undefined);
  config.bytes = config.bytes.subarray(0, 50);
  assert.equal(battle.resolveBattleSprite(location, 1, load), undefined);
  assert.deepEqual(reads, Array(3).fill(location.bundle));
});

test("a missing dependency does not prevent reading a different icon group", () => {
  const { load } = fixture(7);
  const result = battle.resolveBattleSprite(location, 1, source => {
    if (source === location.dependencies[2]) throw new Error("missing atlas");
    return load(source);
  });
  assert.equal(result.reader, sprite);
  assert.equal(result.source, location.dependencies[3]);
});

const assets = process.env.DP_OFFLINE_27670744;
test("hotfix #621 resolves BattleConfig and five battle previews", { skip: !assets }, async () => {
  const hit = addressableLookup(assets)("hybrid-res/Config/BattleConfig.asset", "BattleConfig");
  assert.match(hit.bundle, /HotfixUpdate[\\/]aa[\\/]pc[\\/]hybrid_local_config_assets_hl_config_config_45c403.*\.bundle$/);
  const names = ["battlePanel_mainAction_attackIcon", "battlePanel_mainAction_skillIcon",
    "battlePanel_mainAction_magicIcon", "battlePanel_mainAction_throw_icon", "icon_battleSkill_escape"];
  for (const action of [1, 2, 3, 4, 5]) {
    const { source, reader } = battle.resolveBattleSprite(hit, action);
    assert.equal(reader.readAlignedString(), names[action - 1]);
    if (action === 2 || action === 3) assert.equal(source, hit.bundle);
    else assert.match(source, action === 5 ? /_icon_battleskill_/ : /_atlas_battlepanel_/);
    const path = await battle.battleActionPreview(assets, action);
    assert.ok(path && existsSync(path));
  }
  // Use the same real Unity data directory without the StreamingAssets catalog.
  const legacy = join(dirname(assets), "missing-catalog");
  const fallback = await battle.battleActionPreview(legacy, 1);
  assert.ok(fallback && existsSync(fallback));
});
