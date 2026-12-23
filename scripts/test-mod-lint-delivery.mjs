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
const overview = ".preview/index.modpage.html";
const itemPage = ".preview/item-937106.modpage.html";
const theme = "<style>body{background:#141422;color:#f7f3ee}</style>";
const itemEditor = theme + '<a href="index.modpage.html">Back</a><input name="item.937106.name" data-field-binding>';
const summaryWithItem = theme + '<h1>Demo</h1><a href="item-937106.modpage.html">Item</a>';
const itemRecord = title => JSON.stringify({ Data: { __type: "BaseSheetData,Assembly-CSharp", value: {
  __type: "MOD.ItemData,Assembly-CSharp", ItemId: 937106, ItemName: { InputText: title, TarKey: "" }, ItemType: 1,
} } });

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "dp-delivery-tool-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const parent = join(cwd, modDir);
  let bound = false;
  let tool;
  const handlers = new Map();
  register({ on: (name, handler) => handlers.set(name, handler), registerTool: value => { tool = value; } });
  const ctx = { cwd, sessionManager: { getSessionId: () => "test-session", getEntries: () => bound ? [
    { type: "custom", customType: "mod", data: { modPath: modDir } },
  ] : [] } };
  const file = path => join(parent, path);
  const config = `Project_Depersonal/Assets/Resources/Config/${configFile}`;
  async function write(path, value) {
    const absolute = file(path);
    await mkdir(join(absolute, ".."), { recursive: true });
    await writeFile(absolute, value, "utf8");
  }
  return {
    write, config, file, bind: () => { bound = true; },
    hook: name => handlers.get(name)({}, ctx),
    lint: (deliveryPage, useMod = modDir, localizationFiles) => tool.execute("check", {
      modDir: useMod, ...(deliveryPage === undefined ? {} : { deliveryPage }), ...(localizationFiles ? { localizationFiles } : {}),
    }, undefined, undefined, ctx),
  };
}

test("changed RoleModels need a linked appearance page only for delivery, including a shared model with no portrait", async t => {
  const f = await fixture(t);
  f.bind();
  await f.write(f.config, itemRecord("Before"));
  const model = "Game/RoleModel/DRESS.txt";
  const path = "Project_Depersonal/Assets/Resources/Config/" + model;
  const body = JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: { ModelName: "裁缝", HeadIcons: [] } } });
  await f.write(overview, theme + '<h1>NPCs</h1>');
  await f.write(path.replace("DRESS", "Unchanged"), body.replace("裁缝", "Unchanged"));
  await f.hook("before_agent_start");
  await f.write(path, body);
  assert.equal((await f.lint()).details.ok, true);
  const result = await f.lint(overview);
  assert.equal(result.details.ok, true);
  assert.deepEqual(result.details.delivery.warnings, ["DELIVERY_PAGE_MISSING: " + model]);
  const page = "role-model-123.modpage.html";
  const field = "roleModel." + encodeURIComponent("裁缝") + ".portrait";
  await f.write(".preview/" + page, theme + '<a href="index.modpage.html">Home</a>' +
    '<select name="' + field + '" data-field-binding><option disabled selected value="">Empty</option></select>');
  const unlinked = await f.lint(overview);
  assert.equal(unlinked.details.delivery.warnings.length, 1);
  assert.match(unlinked.details.delivery.warnings[0], /DELIVERY_LINK_MISSING/);
  await f.write(overview, theme + '<a href="' + page + '">A</a><a href="' + page + '">B</a>');
  assert.equal((await f.lint(overview)).details.delivery.ok, true);
  await f.write(path, body.replace("[]", '[{"Type":0}]'));
  assert.equal((await f.lint(overview)).details.delivery.ok, true);

  // The editor binds the private copy to the source panel when it opens.
  const privatePath = path.replace("DRESS", "NPC_123");
  await f.write(privatePath, body.replace("裁缝", "NPC_123"));
  assert.deepEqual((await f.lint(overview)).details.delivery.warnings, ["DELIVERY_PAGE_MISSING: " + model.replace("DRESS", "NPC_123")]);
  await f.write(".preview/" + page, theme + '<a href="index.modpage.html">Home</a>' +
    '<main data-role-id="123" data-role-copy-field="roleModel.NPC_123.portrait"><section data-role-view="裁缝">' +
    '<select name="' + field + '" data-field-binding></select></section></main>');
  assert.equal((await f.lint(overview)).details.delivery.ok, true);
  await f.write(path.replace("DRESS", "NPC_123_2"), body.replace("裁缝", "NPC_123_2"));
  assert.deepEqual((await f.lint(overview)).details.delivery.warnings, []);
});

test("automatic delivery follows the marked overview through missing pages and links", async t => {
  const f = await fixture(t);
  await f.hook("before_agent_start");
  f.bind();
  await f.write(f.config, itemRecord("New"));
  const initial = await f.lint(undefined, modDir, [configFile]);
  assert.equal(initial.details.ok, true);
  assert.match(initial.content[0].text, /WARN: LOCALIZATION_CHINESE_MISSING/);
  assert.match(initial.content[0].text, /WARN: DELIVERY_SUMMARY_MISSING/);
  assert.deepEqual(initial.details.delivery.changes.added, [configFile]);

  await f.hook("before_agent_start");
  const marker = '<main data-page-type="delivery"></main>';
  await f.write(overview, theme + '<main>Plan</main><!--' + marker + '--><template>' + marker +
    '</template><script>' + marker + '</script><textarea>' + marker + '</textarea><div data-page-type="delivery"></div>');
  assert.match((await f.lint()).content[0].text, /WARN: DELIVERY_SUMMARY_UNCLEAR/);
  const home = ".preview/complete.modpage.html";
  await f.write(home, theme + marker);
  assert.deepEqual((await f.lint()).details.delivery.warnings, ["DELIVERY_PAGE_MISSING: " + configFile]);
  await f.write(itemPage, itemEditor.replace("index.", "complete."));
  assert.deepEqual((await f.lint()).details.delivery.warnings, [
    "DELIVERY_LINK_MISSING: " + home + " has no link to the editor for " + configFile + ".",
  ]);
  await f.write(home, summaryWithItem + marker);
  const fixed = await f.lint();
  assert.equal(fixed.details.delivery.ok, true);
  assert.deepEqual(fixed.details.delivery.changes.added, [configFile]);
  assert.equal((await f.lint()).details.delivery, undefined);
});

test("two marked overviews require a choice and an explicit legacy overview takes precedence", async t => {
  const f = await fixture(t);
  f.bind();
  await f.write(f.config, itemRecord("Before"));
  await f.hook("before_agent_start");
  await f.write(f.config, itemRecord("After"));
  await f.write(overview, summaryWithItem);
  await f.write(itemPage, itemEditor);
  for (const name of ["a", "b"]) await f.write(".preview/" + name + ".modpage.html", theme + "<MAIN data-page-type='delivery'></MAIN>");
  assert.match((await f.lint()).content[0].text, /WARN: DELIVERY_SUMMARY_UNCLEAR/);
  assert.equal((await f.lint(overview)).details.delivery.ok, true);
  assert.equal((await f.lint()).details.delivery, undefined);
});

test("automatic delivery ignores unbound, unrelated and unchanged projects and configuration without editors", async t => {
  const f = await fixture(t);
  await f.hook("before_agent_start");
  await f.write(f.config, itemRecord("New"));
  assert.equal((await f.lint()).details.delivery, undefined);
  await f.write("../Other/" + f.config, itemRecord("Other"));
  f.bind();
  assert.equal((await f.lint(undefined, "your_mods/Other")).details.delivery, undefined);
  await f.hook("session_shutdown");
  await f.hook("before_agent_start");
  assert.equal((await f.lint()).details.delivery, undefined);
  await f.write(f.config.replace(configFile, "InternalConfigure.txt"), "{}");
  assert.equal((await f.lint()).details.delivery, undefined);
});

test("unverified game references do not hide a missing local overview", async t => {
  const f = await fixture(t);
  await f.hook("before_agent_start");
  f.bind();
  await f.write(f.config.replace(configFile, "Game/Career/937102.txt"), JSON.stringify({
    Data: { __type: "BaseSheetData,Assembly-CSharp", value: {
      __type: "MOD.CareerData,Assembly-CSharp", Id: 937102, BaseItems: [987654321],
    } },
  }));
  const result = await f.lint();
  assert.match(result.content[0].text, /PARTIAL:/);
  assert.match(result.content[0].text, /WARN: DELIVERY_SUMMARY_MISSING/);
  assert.equal(result.details.delivery.ok, false);
});

test("warnings keep the baseline across messages; only a complete delivery advances it", async t => {
  const f = await fixture(t);
  f.bind();
  await f.write(f.config, itemRecord("Before"));
  await f.write(overview, theme + "<h1>Demo</h1>");
  await f.hook("before_agent_start");
  await f.write(f.config, itemRecord("After"));
  const standard = await f.lint();
  assert.equal(standard.details.ok, true);
  assert.match(standard.content[0].text, /WARN: DELIVERY_SUMMARY_UNCLEAR/);
  let result = await f.lint(overview);
  assert.equal(result.details.ok, true);
  assert.equal(result.details.delivery.ok, false);
  assert.deepEqual(result.details.delivery.changes.modified, [configFile]);
  assert.match(result.content[0].text, /WARN: DELIVERY_PAGE_MISSING/);
  await f.hook("before_agent_start");
  await f.write(itemPage, itemEditor);
  result = await f.lint(overview);
  assert.match(result.content[0].text, /WARN: DELIVERY_LINK_MISSING/);
  assert.deepEqual(result.details.delivery.changes.modified, [configFile]);
  await f.write(overview, summaryWithItem);
  result = await f.lint(overview);
  assert.equal(result.details.delivery.ok, true);
  assert.ok(result.details.warnings.some(message => message.includes("Project.rtmeta")));
  await f.hook("before_agent_start");
  assert.deepEqual((await f.lint(overview)).details.delivery.changes, { added: [], modified: [], deleted: [] });
  await f.hook("session_shutdown");
  result = await f.lint(overview);
  assert.match(result.content[0].text, /WARN: DELIVERY_SNAPSHOT_UNAVAILABLE/);
});

test("a newly bound mod starts empty, deleted entries warn, and delivery cannot read other paths", async t => {
  const f = await fixture(t);
  await f.hook("before_agent_start");
  f.bind();
  await f.write(f.config, itemRecord("New"));
  await f.write(overview, summaryWithItem);
  await f.write(itemPage, itemEditor);
  await assert.rejects(f.lint(".preview/../index.modpage.html"), /INVALID_DELIVERY_PAGE/);
  const first = await f.lint(overview);
  assert.deepEqual(first.details.delivery.changes.added, [configFile]);
  assert.equal(first.details.delivery.ok, true);
  await rm(f.file(f.config));
  const deleted = await f.lint(overview);
  assert.deepEqual(deleted.details.delivery.changes.deleted, [configFile]);
  assert.match(deleted.content[0].text, /WARN: DELIVERY_LINK_STALE/);
  await f.write(overview, theme + "<h1>Demo</h1>");
  assert.equal((await f.lint(overview)).details.delivery.ok, true);
});

test("opt-in localization warnings do not require or retain a delivery baseline", async t => {
  const f = await fixture(t);
  f.bind();
  await f.write(f.config, itemRecord("巡检记录册"));
  await f.write(overview, summaryWithItem);
  await f.write(itemPage, itemEditor);
  const normal = await f.lint();
  assert.equal(normal.details.localization, undefined);
  const warned = await f.lint(undefined, undefined, [configFile]);
  assert.equal(warned.details.ok, true);
  assert.match(warned.content[0].text, /WARN: LOCALIZATION_CHINESE_MISSING: Game\/Item\/937106\.txt/);
  assert.deepEqual(warned.details.localization.missing, [{ file: configFile, fields: ["Data.value.ItemName"] }]);
  await assert.rejects(f.lint(undefined, undefined, ["../translation.txt"]), /INVALID_LOCALIZATION_FILE/);
  await f.hook("before_agent_start");
  await f.write(f.config, itemRecord("新版巡检记录册"));
  const delivery = await f.lint(overview, undefined, [configFile]);
  assert.equal(delivery.details.delivery.ok, true);
  assert.equal(delivery.details.localization.missing.length, 1);
  assert.deepEqual((await f.lint(overview)).details.delivery.changes.modified, []);
});

test("checks HTML even when only the page changes or the session baseline is unavailable", async t => {
  const f = await fixture(t);
  f.bind();
  await f.write(f.config, itemRecord("Before"));
  await f.write(overview, summaryWithItem);
  await f.write(itemPage, itemEditor);
  await f.hook("before_agent_start");
  await f.write(itemPage, itemEditor.replace("<style>", '<style>"') + '<input data-field-binding>');
  const result = await f.lint(overview);
  assert.equal(result.details.ok, true);
  assert.equal(result.details.delivery.ok, false);
  assert.deepEqual(result.details.delivery.changes, { added: [], modified: [], deleted: [] });
  assert.match(result.content[0].text, /WARN: DELIVERY_CSS_INVALID:.*item-937106\.modpage\.html/);
  assert.match(result.content[0].text, /WARN: DELIVERY_BINDING_INVALID:.*item-937106\.modpage\.html/);

  await f.hook("session_shutdown");
  const untracked = await f.lint(overview);
  assert.match(untracked.content[0].text, /WARN: DELIVERY_SNAPSHOT_UNAVAILABLE/);
  assert.match(untracked.content[0].text, /WARN: DELIVERY_CSS_INVALID/);

  await f.hook("before_agent_start");
  await f.write(itemPage, itemEditor);
  const corrected = await f.lint(overview);
  assert.equal(corrected.details.delivery.ok, true);
  assert.deepEqual(corrected.details.delivery.warnings, []);
});
