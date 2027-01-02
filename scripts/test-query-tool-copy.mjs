import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const product = resolve(process.env.PI_DESKTOP_DIR ?? join(root, "../pi-desktop"));
const require = createRequire(join(product, "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });

for (const [name, selector, summary, guidance] of [
  ["find_game_asset", "kind", /kind room and source mod.*kind mod and keywords.*ranked text matches/, [
    /find_game_asset.*rooms and maps.*kind mod.*kind room and source mod.*Room record.*file/,
    /registry match alone/i,
    /music or sound.*animation.*Spine clips/,
  ]],
  ["inspect_game_data", "action", /ES3 files.*game.*hotfixes.*MDJX/, [/samples.*ModuleForm\.txt paths/, /search.*source=mod.*file.*game tables.*table and id/]],
  ["inspect_game_api", "action", /without running game code/, []],
  ["inspect_game_code", "action", /decompiled game source.*100 seconds.*Prefer inspect_game_api/, []],
]) {
  let tool;
  const mod = await jiti.import(join(root, ".pi/extensions", name.replaceAll("_", "-") + ".ts"));
  mod.default({ registerTool: def => { tool = def; } });

  test(name + " documents its selector and optional arguments", () => {
    assert.deepEqual(tool.parameters.required, [selector]);
    for (const [key, schema] of Object.entries(tool.parameters.properties)) {
      assert.match(schema.description, /^[ -~]+$/, key);
      const conditional = (["inspect_game_api", "inspect_game_code"].includes(name) && ["target", "member"].includes(key)) ||
        (name === "find_game_asset" && ["source", "keywords"].includes(key)) ||
        (name === "inspect_game_data" && ["source", "file", "directory", "offset"].includes(key));
      assert.match(schema.description, key === selector || conditional ? /^(?!Optional\.)\S/ : /^Optional\. \S/, key);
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
    } else if (name === "inspect_game_api") {
      assert.match(fields.targetDll.description, /references and derived.*one exact assembly.*defines/);
      assert.match(fields.dll.description, /Hotfix.*Mono/);
      assert.match(fields.target.description, /search and strings.*do not pass target/);
    } else {
      assert.match(fields.assemblies.description, /dump only.*does not restrict/i);
      assert.match(fields.context.description, /search only.*0 to 50/i);
    }
  });

  test(name + " keeps query scope and limitations in its guidance", () => {
    assert.match(tool.description, summary);
    if (!guidance.length) {
      assert.equal(tool.promptGuidelines?.length ?? 0, 0);
      assert.match(tool.promptSnippet, name === "inspect_game_api"
        ? /runtime rule.*ES3 examples/
        : /targeted API queries.*cache.*full rebuild/);
      return;
    }
    if (name === "find_game_asset") assert.match(tool.promptGuidelines[0], guidance[0]);
    for (const line of tool.promptGuidelines) {
      assert.ok(line.includes(name));
      assert.doesNotMatch(line, /Compare names|Read room files|Verify the raw record|Locate current symbols/);
    }
    for (const pattern of guidance) assert.ok(tool.promptGuidelines.some(line => pattern.test(line)), String(pattern));
  });
}
