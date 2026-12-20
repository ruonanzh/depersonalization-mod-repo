import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const product = resolve(process.env.PI_DESKTOP_DIR ?? join(root, "../pi-desktop"));
const require = createRequire(join(product, "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });

for (const [name, selector, summary, guidance] of [
  ["find_game_asset", "kind", /ranked text matches/, [/registry match alone/i, /music or sound.*animation.*Spine clips/]],
  ["inspect_game_data", "action", /StreamingAssets\/Game/, [/samples.*ModuleForm\.txt paths/, /search.*table and id.*all tables/]],
  ["inspect_game_api", "action", /without executing game code/, [/reflection.*indirect calls/, /numeric next_offset.*Next page hint/, /one assembly/, /Scope summary/, /PARTIAL/]],
]) {
  let tool;
  const mod = await jiti.import(join(root, ".pi/extensions", name.replaceAll("_", "-") + ".ts"));
  mod.default({ registerTool: def => { tool = def; } });

  test(name + " documents its selector and optional arguments", () => {
    assert.deepEqual(tool.parameters.required, [selector]);
    for (const [key, schema] of Object.entries(tool.parameters.properties)) {
      assert.match(schema.description, /^[ -~]+$/, key);
      assert.match(schema.description, key === selector ? /^(?!Optional\.)\S/ : /^Optional\. \S/, key);
    }
  });

  test(name + " documents input restrictions", () => {
    const fields = tool.parameters.properties;
    if (name === "find_game_asset") {
      assert.match(fields.keywords.description, /Mutually exclusive with roomId/);
      assert.match(fields.roomId.description, /Only valid with kind room\. Mutually exclusive with keywords, including an empty array/);
    } else if (name === "inspect_game_data") {
      assert.match(fields.query.description, /For search, supply exactly one of query and field/);
      assert.match(fields.field.description, /For search only, mutually exclusive with query/);
      assert.match(fields.value.description, /Requires field/);
    } else {
      assert.match(fields.targetDll.description, /For references only\. One exact DLL name defining the target member/);
      assert.match(fields.targetDll.description, /dll parameter selects the assemblies to scan/);
    }
  });

  test(name + " keeps query scope and limitations in its guidance", () => {
    assert.match(tool.description, summary);
    assert.equal(tool.promptGuidelines.length, guidance.length);
    for (const line of tool.promptGuidelines) {
      assert.ok(line.includes(name));
      assert.doesNotMatch(line, /Compare names|Read room files|Verify the raw record|Locate current symbols/);
    }
    for (const pattern of guidance) assert.ok(tool.promptGuidelines.some(line => pattern.test(line)), String(pattern));
  });
}
