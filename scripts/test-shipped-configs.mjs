import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildInConfigs, editorSnapshotConfigs, roomConfigRoots, shippedConfigs } from "../tools/shipped-configs.ts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dp-shipped-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
const config = "Project_Depersonal/Assets/Resources/Config";

test("only base and DLC are built in, even with both historical Workshop copies installed", t => {
  const root = fixture(t);
  const assets = join(root, "StreamingAssets");
  const project = join(root, "project");
  assert.deepEqual(shippedConfigs(assets), [assets]);
  const dlc = join(assets, "DLCUGCProject");
  const extra = join(assets, "ExtraUGCProject");
  function install(path) {
    const dir = join(path, config);
    mkdirSync(dir, { recursive: true });
    return dir;
  }
  const beta = install(join(dlc, "Beta"));
  const alpha = install(join(dlc, "Alpha"));
  const first = install(join(extra, "3098816861"));
  install(join(extra, "3149119351"));
  install(join(extra, "player"));
  install(join(extra, "99999"));
  install(join(root, "workshop/content/1477070/3098816861"));
  mkdirSync(join(dlc, "incomplete"));
  writeFileSync(join(dlc, "readme.txt"), "notes");
  assert.deepEqual(shippedConfigs(assets), [assets, alpha, beta]);
  assert.deepEqual(buildInConfigs(assets), [assets, alpha, beta]);
  assert.deepEqual(roomConfigRoots(assets, project), [assets, alpha, beta, project]);
  assert.deepEqual(roomConfigRoots(assets, first), [assets, alpha, beta, first]);
  rmSync(alpha, { recursive: true });
  rmSync(first, { recursive: true });
  assert.deepEqual(shippedConfigs(assets), [assets, beta]);
  assert.throws(() => editorSnapshotConfigs(assets), /MDJX/);
  const MDJX = install(join(dlc, "MDJX"));
  assert.deepEqual(editorSnapshotConfigs(assets), { base: assets, MDJX });
});

test("linked project folders cannot import external resources into shipped discovery", t => {
  const root = fixture(t);
  const outside = join(root, "outside");
  const assets = join(root, "StreamingAssets");
  const dlc = join(assets, "DLCUGCProject");
  const nested = join(dlc, "nested", config);
  mkdirSync(join(outside, config), { recursive: true });
  mkdirSync(join(outside, "3098816861", config), { recursive: true });
  mkdirSync(join(nested, ".."), { recursive: true });
  for (const link of [join(dlc, "link"), nested, join(assets, "ExtraUGCProject")])
    symlinkSync(outside, link, process.platform === "win32" ? "junction" : "dir");
  assert.deepEqual(shippedConfigs(assets), [assets]);
});
