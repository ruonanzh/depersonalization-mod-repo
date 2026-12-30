import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Exercise the sync and session reload called by desktop:games:update with a local Git origin.
const repo = resolve(import.meta.dirname, "..");
const product = process.env.PI_DESKTOP_DIR ?? resolve(repo, "../pi-desktop");
const { importTestBundle } = await import(pathToFileURL(join(product, "scripts/test-bundle.mjs")));
const temporary = mkdtempSync(join(tmpdir(), "depersonal-product-reload-"));
process.env.PI_CODING_AGENT_DIR = join(temporary, "agent");
process.env.PI_DESKTOP_USER_DATA = join(temporary, "user-data");
test.after(() => rmSync(temporary, { recursive: true, force: true }));

const { startRpcSession, reloadExtensionsForWorkspace, syncWorkspaceFromRepo, readWorkspaceStatus, writeWorkspacePath } = await importTestBundle("depersonal-native-reload", {
  packages: "external",
  stdin: {
    contents: 'export { startRpcSession, reloadExtensionsForWorkspace } from "./agent-host/rpc-manager.ts"; export { syncWorkspaceFromRepo } from "./main/workspace-sync.ts"; export { readWorkspaceStatus, writeWorkspacePath } from "./main/workspace-status.ts";',
    resolveDir: join(product, "src"), loader: "ts",
  },
  plugins: [{
    name: "isolated-toolchain",
    setup(build) {
      build.onResolve({ filter: /parent-rpc/ }, () => ({ path: "parent", namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
        loader: "js",
        contents: `export class MainProcessRpcError extends Error {}
          export async function callMain(method) {
            if (method === "toolchain.getSnapshot") return { revision: 1, generatedAt: "fixture", platform: process.platform,
              arch: process.arch, candidates: [], defaults: {}, publicState: { platform: process.platform, arch: process.arch, capabilities: {}, components: {}, operations: [] } };
            if (method === "toolchain.resolve") return { id:"fixture", inventoryRevision:1, workspaceKey:"fixture", requirementsHash:"fixture", commands:{}, summary:[], operations:[] };
            throw new Error("Unrecognized toolchain request: " + method);
          }`,
      }));
    },
  }],
});

test("updating a shared TypeScript dependency twice changes the running workspace tool", async (t) => {
  const origin = join(temporary, "origin");
  const workspace = join(temporary, "test clone");
  const git = (args, cwd) => execFileSync("git", args, {
    cwd, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  mkdirSync(origin);
  cpSync(join(repo, ".pi"), join(origin, ".pi"), { recursive: true });
  cpSync(join(repo, "tools"), join(origin, "tools"), { recursive: true, filter: path => !path.endsWith("api-probe") });
  cpSync(join(repo, "vendor"), join(origin, "vendor"), { recursive: true });
  cpSync(join(repo, "editors"), join(origin, "editors"), { recursive: true });
  mkdirSync(join(origin, "reference"));
  copyFileSync(join(repo, "reference/pinyin.csv"), join(origin, "reference/pinyin.csv"));
  copyFileSync(join(repo, "mod-repo.json"), join(origin, "mod-repo.json"));
  git(["init", "-b", "main"], origin);
  function commit(message) {
    git(["add", "."], origin);
    git(["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", message], origin);
  }
  commit("initial");
  git(["clone", "--quiet", origin, workspace], temporary);
  const { session } = await startRpcSession("native-reload-fixture", "", workspace);
  t.after(() => session.dispose());
  const game = join(temporary, "fixture game");
  const data = process.platform === "darwin"
    ? join(game, "Depersonalization.app", "Contents", "Resources", "Data")
    : join(game, "Depersonalization-Release_Data");
  const marker = join(data, "Managed", "Assembly-CSharp.dll");
  mkdirSync(dirname(marker), { recursive: true });
  mkdirSync(join(data, "StreamingAssets", "Game"), { recursive: true });
  writeFileSync(marker, "");
  writeFileSync(process.platform === "darwin"
    ? join(game, "Depersonalization.app", "Contents", "Info.plist")
    : join(game, "Depersonalization-Release.exe"), "");
  const check = async () => {
    const { extensions, errors } = session.inner.resourceLoader.getExtensions();
    assert.deepEqual(errors, []);
    const tool = extensions.map((extension) => extension.tools.get("check_game_paths")).find(Boolean);
    assert.ok(tool, "check_game_paths registered");
    const result = await tool.definition.execute("reload-check", {gameDir: game}, undefined, undefined, {cwd: workspace});
    return result.details.checked.gameDir.ok;
  };
  assert.equal(await check(), true);
  const entry = ".pi/extensions/inspect-game-api.ts";
  const host = ".pi/lib/inspector-host.ts";
  const entrySource = readFileSync(join(origin, entry), "utf8");
  const hostSource = readFileSync(join(origin, host), "utf8");
  const sheet = ".pi/lib/sheet-document.ts";
  const sheetSource = readFileSync(join(origin, sheet), "utf8");
  const parseError = "无法解析 ES3，请在源码中检查引号和括号。";
  const modName = "night_train";
  const parent = join(workspace, "your_mods", modName);
  const asset = join("Project_Depersonal", "Assets", "Resources", "Config", "Game", "Charator", "888001.txt");
  const previous = '{"Data":{"value":{"CharacterId":888001}}}';
  const filePath = join(parent, asset);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, previous);
  async function checkCommands(current, marker) {
    const { extensions } = current.inner.resourceLoader.getExtensions();
    const api = extensions.map(ext => ext.tools.get("inspect_game_api")).find(Boolean).definition;
    assert.equal(api.label, "Inspect Game API" + marker);
    await assert.rejects(api.execute("reload", { action: "search", offset: -1 }, undefined, undefined, { cwd: workspace }),
      error => error.message === "INVALID_API_PARAMETER: offset" + marker);
    const command = extensions.map(ext => ext.commands.get("dp-apply-fields")).find(Boolean);
    await assert.rejects(command.editorActions.save_document.run({modRoot: parent, filePath, previous, content: "{"}),
      error => error.message === parseError + marker);
    assert.equal(readFileSync(filePath, "utf8"), previous);
  }
  await checkCommands(session, "");
  const dependency = join(origin, ".pi", "lib", "game-paths.ts");
  const original = readFileSync(dependency, "utf8");
  const changed = original.replace('join(streamingAssets, "Game")', 'join(streamingAssets, "Fixture-Missing")');
  assert.notEqual(original, changed);
  for (const [source, expected] of [[changed, false], [original, true]]) {
    writeFileSync(dependency, source);
    const marker = expected ? "" : " fixture";
    writeFileSync(join(origin, entry), entrySource.replace("Inspect Game API", "Inspect Game API" + marker));
    writeFileSync(join(origin, host), hostSource.replace("INVALID_API_PARAMETER: offset", "INVALID_API_PARAMETER: offset" + marker));
    writeFileSync(join(origin, sheet), sheetSource.replace(parseError, parseError + marker));
    commit("sentinel " + expected);
    const result = await syncWorkspaceFromRepo(workspace, async (args, cwd) => git(args, cwd), {});
    assert.deepEqual([...result.changed].sort(), [entry, ".pi/lib/game-paths.ts", host, sheet].sort());
    assert.deepEqual(await reloadExtensionsForWorkspace(workspace), {reloaded: 1, failed: 0});
    assert.equal(await check(), expected);
    await checkCommands(session, marker);
    const fresh = await startRpcSession("inspector-reload-" + expected, "", workspace);
    try { await checkCommands(fresh.session, marker); }
    finally { fresh.session.dispose(); }
  }

  // The desktop folder picker records gameDir alone. The registered installer
  // must leave the same installed location that the workspace panel reports.
  writeWorkspacePath(workspace, "gameDir", game);
  session.inner.sessionManager.appendCustomEntry("mod", { modPath: parent });
  const { extensions } = session.inner.resourceLoader.getExtensions();
  const search = extensions.map(extension => extension.tools.get("find_game_asset")).find(Boolean);
  assert.ok(search, "find_game_asset registered after reload");
  const snapshot = await search.definition.execute("snapshot-check", {kind: "room", keywords: ["HYYQZ_01"]}, undefined, undefined, {cwd: workspace});
  assert.match(snapshot.content[0].text, /NOTE: Snapshot 27670744-cfg611-code621 only/);
  assert.ok(snapshot.structuredContent.rooms.some(row => row.name === "HYYQZ_01"));
  const lookup = await search.definition.execute("search-check", {kind: "room", keywords: ["empty"], installed:true}, undefined, undefined, {cwd: workspace});
  assert.match(lookup.content[0].text, /^PASS: Returned 0 room candidates\.\n/);
  const install = extensions.map((extension) => extension.tools.get("install_mod")).find(Boolean);
  assert.ok(install, "install_mod registered after reload");
  const result = await install.definition.execute("install-check", { modDir: parent }, undefined, undefined, {
    cwd: workspace, sessionManager: session.inner.sessionManager,
  });
  assert.equal(result.details.ok, true, result.content[0].text);
  assert.equal(result.details.targetDir, join(data, "StreamingAssets", "ExtraUGCProject", modName));
  assert.equal(readFileSync(join(result.details.targetDir, asset), "utf8"), readFileSync(join(parent, asset), "utf8"));
  assert.deepEqual(readWorkspaceStatus(workspace).mods, [{ name: modName, installed: true }]);
});
