import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { managedAliases, selectAssemblies } from "../.pi/lib/inspector-sources.ts";
import { hotfixFixture } from "./hotfix-fixture.mjs";
import { installedHotfix } from "../.pi/lib/game-hotfix.ts";
import { createHash } from "node:crypto";

const repo = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(repo, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-code-hotfix-"));
  const previous = process.env.DECOMPILED_ROOT;
  process.env.DECOMPILED_ROOT = join(cwd, "cache");
  t.after(() => {
    if (previous === undefined) delete process.env.DECOMPILED_ROOT;
    else process.env.DECOMPILED_ROOT = previous;
    rmSync(cwd, { recursive: true, force: true });
  });
  return cwd;
}

test("the matching official code manifest takes precedence over a stale baseline file list", t => {
  const assets = join(workspace(t), "Game_Data/StreamingAssets");
  const { root, statePath, codeRoot } = hotfixFixture(t, assets);
  const baseline = join(assets, "HotfixBaseline/pc");
  mkdirSync(baseline, { recursive: true });
  writeFileSync(join(baseline, "Obsolete.dll.bytes"), "old");
  const codeFiles = ["Project.Scripts.Runtime", "Project.Data.Runtime", "Project.ES3.Generated"]
    .map(name => ({ path: name + ".dll.bytes" }));
  const digest = text => createHash("sha256").update(text).digest("hex");
  const manifest = JSON.stringify({ buildId: 623, codeAssetBuildId: 621, platform: "pc", codeFiles });
  const platformManifestSha256 = digest(manifest);
  const key = digest(["pc", "4.0.2", "release", 621, platformManifestSha256].join("\n")).slice(0, 24);
  const dir = join(root, "ModPatcher/official", key);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "platform-manifest.json"), manifest);
  writeFileSync(statePath, JSON.stringify({ launcherContract: 2, appVersion: "4.0.2", branch: "release",
    platform: "pc", buildId: 611, codeAssetBuildId: 621, platformManifestSha256 }));
  for (const file of codeFiles) writeFileSync(join(codeRoot, file.path), "updated");
  assert.equal(installedHotfix(assets).hotfix.codeRoot, codeRoot);
  rmSync(join(codeRoot, codeFiles[2].path));
  const partial = installedHotfix(assets).hotfix;
  assert.equal(partial.codeIncomplete, true);
  assert.equal(partial.configRoot, join(root, "Assets"));
});

test("hotfix inspections keep patch infrastructure explicit and resolve both AOT sources", t => {
  const dir = workspace(t);
  const codeRoot = join(dir, "code", "pc");
  const builtin = join(dir, "baseline", "aot_meta");
  const patch = join(dir, "aot_meta", "pc");
  for (const folder of [codeRoot, builtin, patch]) mkdirSync(folder, { recursive: true });
  for (const dll of ["Game", "Mono.Cecil", "Project.ModPatcher.Runtime"]) writeFileSync(join(codeRoot, dll + ".dll.bytes"), dll);
  writeFileSync(join(builtin, "System.dll.bytes"), "base");
  writeFileSync(join(builtin, "Project.Plugins.dll.bytes"), "old");
  writeFileSync(join(patch, "Project.Plugins.dll.bytes"), "new");
  const aliases = () => managedAliases(codeRoot, [patch, builtin], 621);
  const root = aliases();
  const view = { managedDir: codeRoot, root, hotfix: true };
  assert.deepEqual(selectAssemblies(view, {}, "scan").sources.map(s => s.assembly), ["Game"]);
  assert.equal(selectAssemblies(view, { dll: "Mono.Cecil,Project.ModPatcher.Runtime" }, "scan").sources.length, 2);
  assert.equal(readFileSync(join(root, "aot_meta/System.dll"), "utf8"), "base");
  assert.equal(readFileSync(join(root, "aot_meta/Project.Plugins.dll"), "utf8"), "new");
  assert.equal(aliases(), root);
  rmSync(join(patch, "Project.Plugins.dll.bytes"));
  const fallback = aliases();
  assert.notEqual(fallback, root);
  assert.equal(readFileSync(join(fallback, "aot_meta/Project.Plugins.dll"), "utf8"), "old");
  assert.notEqual(managedAliases(codeRoot, [patch, builtin], 622), fallback);
});

test("a live session switches API, code dump and metadata together without losing baseline AOT", async t => {
  const cwd = workspace(t);
  const gameDir = join(cwd, "game");
  const mac = process.platform === "darwin";
  const data = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  const assets = join(data, "StreamingAssets");
  const baseline = join(assets, "HotfixBaseline/pc");
  const { codeRoot, statePath } = hotfixFixture(t, assets);
  mkdirSync(join(assets, "Game"));
  mkdirSync(join(baseline, "aot_meta"), { recursive: true });
  writeFileSync(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  for (const rel of ["mod-repo.json", "vendor/csharp-game-inspector/revision.json", "tools/api-probe"])
    cpSync(join(repo, rel), join(cwd, rel), { recursive: true });
  const { inspectApi, inspectCode } = await jiti.import(join(repo, ".pi/lib/inspector-host.ts"));
  const { runtimeHierarchy } = await jiti.import(join(repo, ".pi/lib/runtime-hierarchy.ts"));
  const { readerBuild } = await jiti.import(join(repo, ".pi/lib/game-build.ts"));
  const { resolveRuntime } = await jiti.import(join(repo, ".pi/lib/dotnet.ts"));
  if (!resolveRuntime(cwd)) return t.skip("requires .NET Runtime 10+");
  const meta = join(repo, "tools/dp-metadata/dp-metadata.dll");
  const api = join(repo, "tools/api-probe/api-probe.dll");
  const scripts = "Project.Scripts.Runtime.dll.bytes";
  const dataDll = "Project.Data.Runtime.dll.bytes";
  for (const dir of [baseline, codeRoot]) {
    copyFileSync(dir === baseline ? meta : api, join(dir, scripts));
    for (const file of [dataDll, "Assembly-CSharp.dll.bytes"]) copyFileSync(meta, join(dir, file));
  }
  copyFileSync(api, join(baseline, "aot_meta/Project.Plugins.dll.bytes"));
  const inspect = async () => (await inspectApi({ action: "search", target: "ApiProbe", dll: "Project.Scripts.Runtime" }, cwd)).structuredContent;
  const code = async action => (await inspectCode({ action }, cwd)).structuredContent;
  const setBuild = codeAssetBuildId => writeFileSync(statePath, JSON.stringify({
    launcherContract: 2, appVersion: "4.0.2", branch: "release", platform: "pc", buildId: 0, codeAssetBuildId,
  }));
  const before = await inspect();
  assert.equal(before.page?.total, 0, JSON.stringify(before));
  assert.equal(runtimeHierarchy(baseline, repo)?.get("ApiProbe"), "System.Object");
  assert.equal((await code("dump")).status, "PASS");
  assert.equal((await code("status")).freshness, "fresh");
  setBuild(621);
  assert.ok((await inspect()).page.total > 0);
  assert.equal((await code("status")).freshness, "stale");
  assert.equal(readerBuild(baseline), "unverified");
  assert.equal(readerBuild(codeRoot), "unverified");
  const rows = runtimeHierarchy(baseline, repo);
  // The name appears in both the active scripts and the baseline-only AOT
  // dependency. The helper flags ambiguous parentage with an empty string.
  assert.equal(rows?.get("ApiProbe"), "");
  rmSync(join(codeRoot, dataDll));
  assert.equal((await inspect()).status, "FAIL");
  assert.equal((await code("status")).status, "FAIL");
  assert.equal(runtimeHierarchy(baseline, repo), undefined);
  setBuild(0);
  assert.equal((await inspect()).page.total, 0);
  assert.equal((await code("status")).freshness, "fresh");
  assert.equal(runtimeHierarchy(baseline, repo)?.get("ApiProbe"), "System.Object");
});
