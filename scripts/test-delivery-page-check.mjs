import assert from "node:assert/strict";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.[jt]s$/.test(specifier) ? specifier + ".ts" : specifier, context);
} });
const { checkDeliveryPages } = await import("../.pi/lib/delivery-page-check.ts");
const { uniqueKeyToInt } = await import("../.pi/lib/item-id.ts");
hooks.deregister();

const summary = "overview.modpage.html";
const room = "GameModules/BeaconNight/Room/BeaconPlatform.txt";
const item = "Game/Item/937106.txt";
const npc = "Game/Charator/937105.txt";
const changes = (...paths) => paths.map(path => ({ kind: "modified", path }));
const control = field => `<input name="${field}" data-field-binding>`;
const roomControl = `<textarea data-field-binding name='textroom/BeaconNight/BeaconPlatform/Room.value.Localization_RoomName'>Room</textarea>`;
const theme = "<style>:root{--ground:#141422;--text:#f7f3ee}body{background:var(--ground);color:var(--text)}</style>";
const back = `<a href="${summary}">Back</a>`;
const itemRecord = { __type: "MOD.ItemData,Assembly-CSharp", ItemId: 937106, ItemName: { InputText: "Item" } };
const exploreRecord = {
  Room: { value: { __type: "ExploreRoomConfig,Assembly-CSharp", RoomKey: "BeaconPlatform", Localization_RoomName: { InputText: "Room" } } },
  Design: { value: { Config: { __type: "GamePlayEvent.NPC.EnterFightOption,Assembly-CSharp", CanEscape: true } } },
};

async function workspace(t) {
  const parent = await mkdtemp(join(tmpdir(), "dp-delivery-pages-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  async function write(relative, text) {
    const file = join(parent, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return { parent,
    page: (name, html) => write(`.preview/${name}`, name.endsWith(".modpage.html") && !html.includes("<style>") ? theme + html : html),
    source: (path, record) => write(`Project_Depersonal/Assets/Resources/Config/${path}`, JSON.stringify(record)),
    record: (path, value) => write(`Project_Depersonal/Assets/Resources/Config/${path}`, JSON.stringify({ Data: { value } })),
  };
}

test("warns about the changed room without mistaking its battle page or overview for the room editor", async t => {
  const { parent, page, record, source } = await workspace(t);
  await record(npc, { CharacterId: 937105 });
  await record(item, itemRecord);
  await source(room, exploreRecord);
  await page(summary, `<a href="battle.modpage.html">Fight</a><a href="item.modpage.html">Item</a>${roomControl}${control("npc.937105.name")}`);
  await page("battle.modpage.html", back + `<select name="battle/BeaconNight/BeaconPlatform/Design.value.Config/escape" data-field-binding></select>`);
  await page("item.modpage.html", back + control("item.937106.name"));
  const findings = await checkDeliveryPages(parent, changes(room, npc, item, "InternalConfigure.txt", "Game/RoleModel/Model_NPC_050.txt"), summary);
  assert.deepEqual(findings, [{ kind: "editor-missing", path: room }]);
});

test("links to an existing independent editor must work as same-directory document links", async t => {
  const { parent, page, source } = await workspace(t);
  const name = "潮标台 final.modpage.html";
  await source(room, exploreRecord);
  await page(name, back + roomControl);
  await page(summary, `<!--<a href="${name}">Comment</a>--><a href="../outside/${name}">Other folder</a><script>const fake = '<a href="${name}">Hidden</a>';</script>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), [
    { kind: "entry-missing", path: room, page: name },
    { kind: "broken-link", path: `../outside/${name}`, page: summary },
  ]);
  await page(summary, `<a href='./${encodeURIComponent(name)}'>Room editor</a>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), []);
});

test("NPC model bindings accept a single selector and reject obsolete portrait writes", async t => {
  const { parent, page, record } = await workspace(t);
  await record(npc, { CharacterId: 937105 });
  const field = "npc.937105.model";
  const selector = `<select name="${field}" data-field-binding></select>`;
  await page(summary, selector);
  assert.deepEqual(await checkDeliveryPages(parent, changes(npc), summary), []);
  for (const html of [control(field), selector.replace("<select ", "<select multiple "), selector.replace(".model", ".portrait")]) {
    await page(summary, html);
    assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
      { kind: "binding-invalid", path: html.includes(".portrait") ? "npc.937105.portrait" : field, page: summary },
    ]);
  }
});

test("a linked portrait selector resolves the model name independently of its filename", async t => {
  const { parent, page, record } = await workspace(t);
  await record(npc, { CharacterId: 937105, RoleModeName: "裁缝" });
  await record("Game/RoleModel/CAIFENG.txt", { __type: "RoleModelData,Assembly-CSharp", ModelName: "裁缝", HeadIcons: [] });
  await page(summary, '<a href="look.modpage.html">Look</a><select name="npc.937105.model" data-field-binding></select>');
  const field = "roleModel." + encodeURIComponent("裁缝") + ".portrait";
  await page("look.modpage.html", back + `<select name="${field}" data-field-binding></select>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(npc), summary), []);
  await page("look.modpage.html", back + '<select name="roleModel.Unknown.portrait" data-field-binding></select>');
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "binding-invalid", path: "roleModel.Unknown.portrait", page: "look.modpage.html" },
  ]);
});

test("a static appearance page binds the NPC's current game model without a local copy", async t => {
  const { parent, page, record } = await workspace(t);
  const look = "look.modpage.html";
  const field = "roleModel.Model_NPC_050.portrait";
  const check = () => checkDeliveryPages(parent, [], summary);
  const bad = [{ kind: "binding-invalid", path: field, page: look }];
  await page(summary, `<a href="${look}">Look</a>`);
  await page(look, back + `<main data-role-id="937105"><select data-field-binding name="${field}"></select></main>`);
  await record(npc, { CharacterId: 937105, RoleModeName: "Model_NPC_050" });
  assert.deepEqual(await check(), []);
  await record(npc, { CharacterId: 937105, RoleModeName: "Model_NPC_084" });
  assert.deepEqual(await check(), bad);
  await record("Game/RoleModel/Old.txt", { __type: "RoleModelData,Assembly-CSharp", ModelName: "Model_NPC_050" });
  assert.deepEqual(await check(), bad, "even an existing model can be stale for this NPC");
  await record(npc, { CharacterId: 937105, RoleModeName: "", ModelPathReference: { Key: "Model_NPC_050" } });
  assert.deepEqual(await check(), []);
});

test("one current static portrait covers the same NPC's earlier private copies in the delivery batch", async t => {
  const { parent, page, record } = await workspace(t);
  const files = ["NPC_937105", "NPC_937105_2", "NPC_9371050_2"].map(name => "Game/RoleModel/" + name + ".txt");
  for (const path of files) {
    await record(path, { __type: "RoleModelData,Assembly-CSharp", ModelName: path.split("/").pop().slice(0, -4) });
  }
  await record(npc, { CharacterId: 937105, RoleModeName: "NPC_937105_2" });
  await page(summary, '<a href="look.modpage.html">Look</a>');
  await page("look.modpage.html", back + '<main data-role-id="937105">' +
    '<select data-field-binding name="roleModel.NPC_937105_2.portrait"></select></main>');
  assert.deepEqual(await checkDeliveryPages(parent, changes(...files), summary), [
    { kind: "editor-missing", path: files[2] },
  ]);
});

test("a linked appearance panel covers numbered private copies only for its own NPC", async t => {
  const { parent, page, record } = await workspace(t);
  const look = "look.modpage.html";
  const path = "Game/RoleModel/alternate.txt";
  const check = () => checkDeliveryPages(parent, changes(path), summary);
  const missing = [{ kind: "editor-missing", path }];
  const panel = '<section data-role-view="Model_NPC_084"></section>';
  const appearance = (id, body = panel) => page(look, back +
    `<main data-role-id="${id}" data-role-copy-field="roleModel.NPC_123.portrait">${body}</main>`);
  await page(summary, `<a href="${look}">Appearance</a>`);
  await appearance(123);
  for (const name of ["NPC_1234_2", "NPC_123_1", "NPC_123_02", "NPC_123_2_extra"]) {
    await record(path, { ModelName: name });
    assert.deepEqual(await check(), missing, name);
  }
  for (const name of ["NPC_123", "NPC_123_10", "NPC_123_2"]) {
    await record(path, { ModelName: name });
    assert.deepEqual(await check(), [], name);
  }
  await appearance(124);
  assert.deepEqual(await check(), missing);
  await appearance(123, "");
  assert.deepEqual(await check(), missing);
  await appearance(123);
  await page(summary, "<h1>NPCs</h1>");
  assert.deepEqual(await check(), [{ kind: "entry-missing", path, page: look }]);
});

test("bound fields survive ordinary quoted HTML but not comments, scripts or literal text", async t => {
  const { parent, page, record } = await workspace(t);
  await record(npc, { CharacterId: 937105 });
  await page(summary, `<h2>NPC</h2><div data-fake='${control("npc.937105.name")}'>Text</div>
    <template>${control("npc.937105.name")}</template><textarea>${control("npc.937105.name")}</textarea>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(npc), summary), [{ kind: "editor-missing", path: npc }]);
  await page(summary, `<section aria-label='Name > title'><INPUT NAME='npc.937105.name' DATA-FIELD-BINDING></section>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(npc), summary), []);
});

test("understands an effective item ID and area-map room bindings", async t => {
  const { parent, page, record, source } = await workspace(t);
  const UniqueKey = "sewing-kit";
  await record(item, { ...itemRecord, UniqueKey });
  await source(room, {
    Room: { value: { __type: "MapRoomConfig,Assembly-CSharp", RoomKey: "BeaconPlatform" } },
    Design: { value: { point: { __type: "MOD_Data_MapNode,Assembly-CSharp", _ES3Ref: "123", UseCustomPoint: true, TarUIPos: { x: 1, y: 2 } } } },
  });
  await page(summary, '<a href="room.modpage.html">Room</a><a href="kit.modpage.html">Kit</a>');
  await page("room.modpage.html", back + control("map/BeaconNight/BeaconPlatform/123/x"));
  await page("kit.modpage.html", back + control(`item.${uniqueKeyToInt(UniqueKey)}.name`));
  assert.deepEqual(await checkDeliveryPages(parent, changes(room, item), summary), []);
});

test("distinguishes links for deleted records from unrelated broken links", async t => {
  const { parent, page } = await workspace(t);
  const deleted = [room, item, npc].map(path => ({ kind: "deleted", path }));
  await page(summary, `<a href="room-BeaconPlatform.modpage.html">Removed room</a><a href="preview-bag.modpage.html">Removed item</a>
    <a href="unrelated.modpage.html">Stale from an earlier change</a>${control("npc.937105.name")}`);
  await page("preview-bag.modpage.html", back + control("item.937106.name"));
  assert.deepEqual(await checkDeliveryPages(parent, deleted, summary), [
    { kind: "entry-deleted", path: room, page: "room-BeaconPlatform.modpage.html" },
    { kind: "entry-deleted", path: item, page: "preview-bag.modpage.html" },
    { kind: "entry-deleted", path: npc, page: summary },
    { kind: "broken-link", path: "unrelated.modpage.html", page: summary },
    { kind: "binding-invalid", path: "npc.937105.name", page: summary },
    { kind: "binding-invalid", path: "item.937106.name", page: "preview-bag.modpage.html" },
  ]);
  await page(summary, '<a href="unrelated.modpage.html">Stale from an earlier change</a>');
  assert.deepEqual(await checkDeliveryPages(parent, deleted, summary), [
    { kind: "broken-link", path: "unrelated.modpage.html", page: summary },
  ]);
  await page(summary, "<main>Safe page</main>");
  assert.deepEqual(await checkDeliveryPages(parent, deleted, summary), []);
});

test("reports a missing requested overview whether or not changed files have editor coverage", async t => {
  const { parent, page } = await workspace(t);
  assert.deepEqual(await checkDeliveryPages(parent, changes("InternalConfigure.txt", "GameModules/Localization_Test_OnlyLoad.txt"), summary), [
    { kind: "summary-missing", path: summary, page: summary },
  ]);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), [
    { kind: "summary-missing", path: room, page: summary },
  ]);
  await page(summary, "<main>Safe page</main>");
  assert.deepEqual(await checkDeliveryPages(parent, changes("../GameModules/BeaconNight/Room/BeaconPlatform.txt"), summary), []);
});

const linkedRoom = "room.modpage.html";

test("checks linked pages and backlinks even without changed configuration", async t => {
  const { parent, page } = await workspace(t);
  await page(summary, theme + '<a href="room.modpage.html">Room</a><a href="https://example.org/elsewhere.modpage.html">Web</a>');
  await page(linkedRoom, theme + '<a href="missing.modpage.html">Missing</a>');
  await page("old-plan.modpage.html", '<a href="unused.modpage.html">Unlinked</a>');
  const findings = await checkDeliveryPages(parent, [], summary);
  assert.deepEqual(findings, [
    { kind: "broken-link", path: "missing.modpage.html", page: linkedRoom },
    { kind: "back-link-missing", path: summary, page: linkedRoom },
  ]);
});

test("checks broken candidate PNG links in the page preview directory", async t => {
  const { parent, page } = await workspace(t);
  const candidate = "asset-candidate-" + "a".repeat(64) + ".png";
  await page(summary, theme + '<a href="' + candidate + '">Preview</a>');
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "broken-link", path: candidate, page: summary },
  ]);
  await page(candidate, "candidate file");
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), []);
});

test("reports existing editor pages with no overview entry even when their records are unchanged", async t => {
  const { parent, page, source, record } = await workspace(t);
  const battlePage = "battle-BeaconPlatform.modpage.html";
  const itemPage = "kit.modpage.html";
  const roomPage = "room-BeaconPlatform.modpage.html";
  const select = '<select name="battle/BeaconNight/BeaconPlatform/Design.value.Config/escape" data-field-binding></select>';
  const itemField = control("item.937106.name");
  await source(room, exploreRecord);
  await record(item, itemRecord);
  await page(summary, "<h1>Beacon Night</h1>");
  await page(battlePage, back + select);
  await page(itemPage, back + itemField);
  await page(roomPage, back + roomControl);
  await page("retained-plan.modpage.html", back + "<h2>Plan</h2>");
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "entry-missing", path: room, page: battlePage },
    { kind: "entry-missing", path: item, page: itemPage },
    { kind: "entry-missing", path: room, page: roomPage },
  ]);

  await page(summary, [battlePage, itemPage, roomPage].map(name => `<a href="${name}">Edit</a>`).join(""));
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), []);

  await page(summary, `<a href="${roomPage}">Room</a><a href="${itemPage}">Item</a>`);
  await page(battlePage, '<a href="other.modpage.html">Back</a>' + select);
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), []);

  await page(battlePage, back + select.replace(".Config/", ".MissingEncounter/"));
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), []);
});

test("reports empty, duplicate and unlisted bindings without scanning template controls", async t => {
  const { parent, page, record } = await workspace(t);
  await record(item, { ...itemRecord, ItemDes: { InputText: "Description" } });
  await page(summary, theme + '<a href="item.modpage.html">Item</a>');
  await page("item.modpage.html", theme + '<a href="overview.modpage.html">Back</a>'
    + '<template><input data-field-binding></template>'
    + '<input id="bad-control" name=" " data-field-binding>'
    + '<input type="number" name="item.937106.description" data-field-binding>'
    + control("item.937106.name") + control("item.937106.name") + control("item.937106.misspelled"));
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "binding-invalid", path: "#bad-control", page: "item.modpage.html" },
    { kind: "binding-invalid", path: "item.937106.description", page: "item.modpage.html" },
    { kind: "binding-invalid", path: "item.937106.name", page: "item.modpage.html" },
    { kind: "binding-invalid", path: "item.937106.misspelled", page: "item.modpage.html" },
  ]);
});

test("checks the malformed root from the real room page without rejecting quoted CSS values", async t => {
  const { parent, page } = await workspace(t);
  await page(summary, theme + '<a href="room.modpage.html">Room</a>');
  const link = '<a href="overview.modpage.html">Back</a>';
  await page(linkedRoom, theme.replace(":root", '"\u003aroot') + link);
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "css-invalid", path: "line 1: unclosed string", page: linkedRoom },
  ]);
  await page(linkedRoom, theme.replace("background:var", "font-family:\"Songti SC\",serif;background:var") + link);
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), []);
  await page(linkedRoom, "<style>h1{font-size:28px}</style>" + link);
  assert.deepEqual(await checkDeliveryPages(parent, [], summary), [
    { kind: "css-invalid", path: "missing page background or text color", page: linkedRoom },
  ]);
});

const beacon = process.env.DP_DELIVERY_BEACON;
test("the retained Tide Beacon HTML exposes both failures and passes after repairing the same page", {
  skip: !beacon && "Set DP_DELIVERY_BEACON to the preserved finished-copy directory.",
}, async t => {
  const { parent } = await workspace(t);
  const retained = resolve(beacon);
  const overview = "beacon-night.modpage.html";
  const roomPage = "room-BeaconPlatform.modpage.html";
  await cp(join(retained, "Project_Depersonal"), join(parent, "Project_Depersonal"), { recursive: true });
  await cp(join(retained, ".preview"), join(parent, ".preview"), { recursive: true });
  const target = join(parent, ".preview", roomPage);
  await copyFile(join(retained, "..", "as-generated", roomPage), target);
  const changed = changes(room, npc, item, "Game/Item/937107.txt");
  const findings = await checkDeliveryPages(parent, changed, overview);
  assert.deepEqual(findings.map(({ kind, page }) => [kind, page]), [
    ["binding-invalid", overview], ["css-invalid", roomPage], ["room-preview-mismatch", roomPage],
  ]);
  assert.equal(findings[0].path, "partner.937101.endings");
  const fixed = await readFile(join(retained, ".preview", roomPage), "utf8");
  assert.match(fixed, /<figure class="room-background">\s*<img /);
  await writeFile(target, fixed.replace(/(<figure class="room-background">\s*<img )/, '$1data-room-preview="text-room-background" '));
  const overviewTarget = join(parent, ".preview", overview);
  const overviewSource = await readFile(overviewTarget, "utf8");
  const savedEnding = /<input id="zt-end-guide" type="checkbox" name="partner\.937101\.endings" data-field-binding value='([^']+)' checked>/;
  assert.match(overviewSource, savedEnding);
  await writeFile(overviewTarget, overviewSource.replace(savedEnding,
    '<select id="zt-end-guide" multiple name="partner.937101.endings" data-field-binding><option value=\'$1\' selected>引灯入港</option></select>'));
  assert.deepEqual(await checkDeliveryPages(parent, changed, overview), []);
});
