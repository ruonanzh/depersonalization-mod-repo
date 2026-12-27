import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "typebox" && context.parentURL?.includes("/mod-lint.ts")) {
    const code = "export const Type = { Boolean: x => x, String: x => x, Object: x => x, Optional: x => x, Array: (item, options) => ({ item, ...options }) };";
    return { url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true };
  }
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.[jt]s$/.test(specifier) ? specifier + ".ts" : specifier, context);
} });
const { default: register } = await import("../.pi/extensions/mod-lint.ts");
hooks.deregister();

const modDir = "your_mods/Demo";
const configFile = "Game/Item/937106.txt";
const itemRecord = title => JSON.stringify({ Data: { __type: "BaseSheetData,Assembly-CSharp", value: {
  __type: "MOD.ItemData,Assembly-CSharp", ItemId: 937106, ItemName: { InputText: title, TarKey: "" }, ItemType: 1,
} } });

test("project lint ignores pages and still checks requested localization files", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-lint-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  let tool;
  const events = [];
  register({ on: name => events.push(name), registerTool: value => { tool = value; } });
  assert.equal(tool.parameters.deliveryPage, undefined);
  assert.ok(!events.includes("before_agent_start"));
  const lint = localizationFiles => tool.execute("check", { modDir, localizationFiles }, undefined, undefined, { cwd });
  const file = join(cwd, modDir, "Project_Depersonal/Assets/Resources/Config", configFile);
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, itemRecord("巡检记录册"));
  const normal = await lint();
  assert.equal(normal.details.ok, true);
  assert.equal(normal.details.localization, undefined);
  await mkdir(join(cwd, modDir, ".preview"));
  await writeFile(join(cwd, modDir, ".preview/index.modpage.html"), "<a href='missing'>");
  const warned = await lint([configFile]);
  assert.equal(warned.details.delivery, undefined);
  assert.doesNotMatch(warned.content[0].text, /DELIVERY_/);
  assert.equal(warned.details.ok, true);
  assert.match(warned.content[0].text, /WARN: LOCALIZATION_CHINESE_MISSING: Game\/Item\/937106\.txt/);
  assert.deepEqual(warned.details.localization.missing, [{ file: configFile, fields: ["Data.value.ItemName"] }]);
  await assert.rejects(lint(["../translation.txt"]), /INVALID_LOCALIZATION_FILE/);
});
