import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, copyFileSync, mkdirSync, writeFileSync, cpSync } from "node:fs";

const repo = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(repo, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
for (const name of ["api", "code"]) {
  test("inspector " + name + " registration, cancellation and preflight", async t => {
    const cwd = mkdtempSync(join(tmpdir(), "dp-inspector-test-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    copyFileSync(join(repo, "mod-repo.json"), join(cwd, "mod-repo.json"));
    const extension = await jiti.import(join(repo, ".pi/extensions/inspect-game-" + name + ".ts"));
    let tool;
    extension.default({ registerTool: def => { tool = def; } });
    assert.equal(tool.name, "inspect_game_" + name);
    assert.ok(tool.outputSchema.properties.pages);
    const run = (q, signal) => tool.execute("test", q, signal, undefined, { cwd });
    const q = { action: "search", target: "Data" };
    await assert.rejects(run(q, AbortSignal.abort()), /abort/i);
    const unavailable = await run(q);
    assert.equal(unavailable.structuredContent.status, "FAIL");
    assert.match(unavailable.content[0].text, /try_set_game_dir/);
    if (name === "code") {
      await assert.rejects(run({ action: "dump", assemblies: "../Other" }), /INVALID/);
      await assert.rejects(run({ ...q, force: true }), /INVALID/);
    }
  });
}

test("aborting a queued inspection leaves the active dump and next request intact", async () => {
  const { queueInspection } = await jiti.import(join(repo, ".pi/lib/inspector-host.ts"));
  const controller = new AbortController();
  let release;
  const first = queueInspection("fixture", () => new Promise(resolve => { release = resolve; }));
  await new Promise(resolve => setImmediate(resolve));
  let started = false;
  const queued = queueInspection("fixture", async () => { started = true; }, controller.signal);
  const next = queueInspection("fixture", async () => 42);
  controller.abort();
  try {
    await assert.rejects(queued, /abort/i);
  } finally {
    release();
  }
  await first;
  assert.equal(await next, 42);
  assert.equal(started, false);
});

test("Mono workspace can dump, search, page and reuse source without an SDK", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "dp-code-"));
  const previous = process.env.DECOMPILED_ROOT;
  process.env.DECOMPILED_ROOT = join(cwd, "cache");
  t.after(() => {
    if (previous === undefined) delete process.env.DECOMPILED_ROOT;
    else process.env.DECOMPILED_ROOT = previous;
    rmSync(cwd, { recursive: true, force: true });
  });
  const gameDir = join(cwd, "game");
  const mac = process.platform === "darwin";
  const data = join(gameDir, mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  mkdirSync(join(data, "Managed"), { recursive: true });
  mkdirSync(join(data, "StreamingAssets/Game"), { recursive: true });
  writeFileSync(join(gameDir, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"), "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir }));
  for (const rel of ["mod-repo.json", "vendor/csharp-game-inspector/revision.json", "tools/api-probe"])
    cpSync(join(repo, rel), join(cwd, rel), { recursive: true });
  copyFileSync(join(repo, "tools/dp-metadata/dp-metadata.dll"), join(data, "Managed/Assembly-CSharp.dll"));
  const { inspectCode } = await jiti.import(join(repo, ".pi/lib/inspector-host.ts"));
  const run = async args => (await inspectCode(args, cwd)).structuredContent;
  assert.equal((await run({ action: "status" })).status, "FAIL");
  const dump = await run({ action: "dump" });
  assert.equal(dump.status, "PASS", JSON.stringify(dump));
  const found = await run({ action: "search", target: "DpMetadata", context: 1 });
  assert.equal(found.status, "PASS", JSON.stringify(found));
  assert.ok(found.context.flatMap(range => range.lines).length >= 2);
  assert.match(found.context[0].path, /DpMetadata\.cs$/);
  for (const q of [{ action: "type" }, { action: "body", member: "Properties" }]) {
    const query = { ...q, target: "DpMetadata", limit: 2 };
    const first = await run(query);
    assert.equal(first.page.next_offset, 2);
    const second = await run({ ...query, offset: first.page.next_offset });
    assert.equal(second.page.offset, 2);
    assert.notEqual(first.text, second.text);
  }
  assert.match((await inspectCode({ action: "dump" }, cwd)).content[0].text, /^SKIP/);
});
