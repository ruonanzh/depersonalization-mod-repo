import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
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

async function workspace(t) {
  const parent = await mkdtemp(join(tmpdir(), "dp-delivery-pages-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  async function write(relative, text) {
    const file = join(parent, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return { parent,
    page: (name, html) => write(`.preview/${name}`, html),
    record: (path, value) => write(`Project_Depersonal/Assets/Resources/Config/${path}`, JSON.stringify({ Data: { value } })),
  };
}

test("warns about the changed room without mistaking its battle page or overview for the room editor", async t => {
  const { parent, page, record } = await workspace(t);
  await record(npc, { CharacterId: 937105 });
  await record(item, { ItemId: 937106 });
  await page(summary, `<a href="battle.modpage.html">Fight</a><a href="item.modpage.html">Item</a>${roomControl}${control("npc.937105.name")}`);
  await page("battle.modpage.html", `<select name="battle/BeaconNight/BeaconPlatform/Design.value.Config/escape" data-field-binding></select>`);
  await page("item.modpage.html", control("item.937106.name"));
  const findings = await checkDeliveryPages(parent, changes(room, npc, item, "InternalConfigure.txt", "Game/RoleModel/Model_NPC_050.txt"), summary);
  assert.deepEqual(findings, [{ kind: "editor-missing", path: room }]);
});

test("links to an existing independent editor must work as same-directory document links", async t => {
  const { parent, page } = await workspace(t);
  const name = "潮标台 final.modpage.html";
  await page(name, roomControl);
  await page(summary, `<!--<a href="${name}">Comment</a>--><a href="../outside/${name}">Other folder</a><script>const fake = '<a href="${name}">Hidden</a>';</script>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), [
    { kind: "entry-missing", path: room, page: name },
  ]);
  await page(summary, `<a href='./${encodeURIComponent(name)}'>Room editor</a>`);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), []);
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
  const { parent, page, record } = await workspace(t);
  const UniqueKey = "sewing-kit";
  await record(item, { ItemId: 937106, UniqueKey });
  await page(summary, '<a href="room.modpage.html">Room</a><a href="kit.modpage.html">Kit</a>');
  await page("room.modpage.html", control("map/BeaconNight/BeaconPlatform/123/x"));
  await page("kit.modpage.html", control(`item.${uniqueKeyToInt(UniqueKey)}.name`));
  assert.deepEqual(await checkDeliveryPages(parent, changes(room, item), summary), []);
});

test("only identifies links or sections attributable to a deleted record", async t => {
  const { parent, page } = await workspace(t);
  const deleted = [room, item, npc].map(path => ({ kind: "deleted", path }));
  await page(summary, `<a href="room-BeaconPlatform.modpage.html">Removed room</a><a href="preview-bag.modpage.html">Removed item</a>
    <a href="unrelated.modpage.html">Stale from an earlier change</a>${control("npc.937105.name")}`);
  await page("preview-bag.modpage.html", control("item.937106.name"));
  assert.deepEqual(await checkDeliveryPages(parent, deleted, summary), [
    { kind: "entry-deleted", path: room, page: "room-BeaconPlatform.modpage.html" },
    { kind: "entry-deleted", path: item, page: "preview-bag.modpage.html" },
    { kind: "entry-deleted", path: npc, page: summary },
  ]);
  await page(summary, '<a href="unrelated.modpage.html">Stale from an earlier change</a>');
  assert.deepEqual(await checkDeliveryPages(parent, deleted, summary), []);
});

test("reports a missing overview only when the changed files have editor coverage", async t => {
  const { parent, page } = await workspace(t);
  assert.deepEqual(await checkDeliveryPages(parent, changes("InternalConfigure.txt", "GameModules/Localization_Test_OnlyLoad.txt"), summary), []);
  assert.deepEqual(await checkDeliveryPages(parent, changes(room), summary), [
    { kind: "summary-missing", path: room, page: summary },
  ]);
  await page(summary, "<main>Safe page</main>");
  assert.deepEqual(await checkDeliveryPages(parent, changes("../GameModules/BeaconNight/Room/BeaconPlatform.txt"), summary), []);
});

const beacon = process.env.DP_DELIVERY_BEACON;
test("the retained Beacon Night delivery is missing only the modified platform's room editor", {
  skip: !beacon && "Set DP_DELIVERY_BEACON to the preserved finished-copy directory.",
}, async () => {
  const findings = await checkDeliveryPages(resolve(beacon), changes(room, npc, item, "Game/Item/937107.txt"), "beacon-night.modpage.html");
  assert.deepEqual(findings, [{ kind: "editor-missing", path: room }]);
});
