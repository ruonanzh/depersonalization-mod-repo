import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
const extension = await jiti.import(join(root, ".pi/extensions/inspect-game-api.ts"));
let api;
extension.default({ registerTool: def => { api = def; } });

test("inspect_game_api explains when to continue and when IL offsets are enough", () => {
  assert.match(api.description, /All actions support pagination/);
  const guidance = api.promptGuidelines.join("\n");
  assert.match(guidance, /only when the result shows a numeric next_offset or a Next page hint/);
  assert.match(guidance, /If the caller and IL offsets answer the question, stop there/);
  assert.equal(api.parameters.properties.limit.description, "Optional. Maximum results per page, 1 to 2000. Defaults to 2000. For search and strings, count matches. For references, count reference groups. For members, decompile and il, only body lines count. Headers do not count. Output size limits can reduce the result.");
  assert.match(api.parameters.properties.offset.description, /An IL offset is not a page offset/);
});

test("body offsets pass argument validation independently of SDK availability", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "dp-api-args-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  for (const action of ["members", "decompile", "il"]) {
    const run = args => api.execute("test", { action, target: "GameHelper", ...args }, undefined, undefined, { cwd });
    for (const offset of [0, 150, 270, 2147483647]) {
      const result = await run({ offset, limit: 1 });
      assert.equal(result.details.reason, "GAME_DIRECTORY_NOT_FOUND");
    }
    for (const offset of [-1, 0.1, 2147483648, "3", null])
      await assert.rejects(run({ offset }), /INVALID_API_PARAMETER: offset/);
    await assert.rejects(run({ target: "", offset: 0 }), /MISSING_API_TARGET/);
    await assert.rejects(run({ access: "call", offset: 1 }), /INVALID_API_PARAMETER: access/);
    if (action === "members")
      await assert.rejects(run({ member: "GetIcon", offset: 1 }), /INVALID_API_PARAMETER: member/);
  }
});
