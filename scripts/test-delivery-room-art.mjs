import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { checkDeliveryRoomArt } = await import("../.pi/lib/delivery-room-art.ts");
const { textRoomBackground, textRoomBackgroundAlternatives } = await import("../.pi/lib/text-room-background.ts");
const { writeRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
const { crc32 } = await import("node:zlib");
hooks.deregister();

const roomPath = "GameModules/BeaconNight/Room/BeaconPlatform.txt";
const projectPath = "Project_Depersonal/Assets";
const configPath = projectPath + "/Resources/Config";
const coverRef = { ReferenceType: 1013, Key: "shore" };
const cover = await readFile(new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png", import.meta.url));
const otherArt = await readFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url));
const dataPng = bytes => `data:image/png;base64,${bytes.toString("base64")}`;
const art = (sources = [], unavailable = false, fallbackSources) => ({ sources, unavailable, fallbackSources });

async function fixture(t, roomValue = { __type: "TextRoomConfig,Assembly-CSharp", ResTrigger: { DefaultRoomCover: coverRef } }) {
  const parent = await mkdtemp(join(tmpdir(), "dp-delivery-room-art-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  async function write(relative, value) {
    const file = join(parent, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  }
  await write(`${configPath}/${roomPath}`, { Room: { value: roomValue } });
  await write(`${configPath}/InternalConfigure.txt`, { ResourceReferenceConfigure: { value: {
    ResourceMap: { 1013: [{ Key: "shore", Path: "Resources/Texture/TextModScene/shore", Ext: ".png" }] },
  } } });
  await write(`${projectPath}/Resources/Texture/TextModScene/shore.png`, cover);
  await write(".preview/rooms/shore background.png", cover);
  await write(".preview/rooms/npc.png", otherArt);
  return { parent, write };
}

test("reads the default separately from conditional backgrounds and preserves their configured order", () => {
  const value = {
    ResTrigger: {
      DefaultRoomCover: coverRef,
      TriggerDatas: [{ RoomCoverRes: { ReferenceType: 1013, Key: "ebb" } }, null,
        { RoomCoverRes: { ReferenceType: 1013, Key: "flood" } }],
    },
  };
  assert.deepEqual(textRoomBackground(value), { type: 1013, key: "shore" });
  assert.deepEqual(textRoomBackgroundAlternatives(value), [
    { index: 0, reference: { type: 1013, key: "ebb" } },
    { index: 2, reference: { type: 1013, key: "flood" } },
  ]);
});

test("updated room types accept the same backdrop with edited PNG metadata", async t => {
  const { parent, write } = await fixture(t, {
    __type: "TextRoomConfig, Project.Scripts.Runtime", ResTrigger: { DefaultRoomCover: coverRef }
  });
  const png = writeRgbaPng({ width: 1, height: 1, rgba: Buffer.from([34, 64, 98, 255]) });
  const text = Buffer.from("tEXtAuthor\0player");
  const chunk = Buffer.alloc(text.length + 8);
  chunk.writeUInt32BE(text.length - 4);
  text.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(text), chunk.length - 4);
  const preview = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
  await write(`${projectPath}/Resources/Texture/TextModScene/shore.png`, png);
  await write(".preview/backdrop.png", preview);
  const check = source => checkDeliveryRoomArt(parent, roomPath, art([source]));
  assert.equal(await check(dataPng(otherArt)), "mismatch");
  assert.equal(await check(dataPng(preview)), undefined);
  assert.equal(await check("backdrop.png"), undefined);
});

test("verifies the pixels of a registered backdrop, accepts a safe PNG link, and rejects a substituted NPC", async t => {
  const { parent } = await fixture(t);
  const check = preview => checkDeliveryRoomArt(parent, roomPath, preview);
  assert.equal(await check(art([dataPng(cover)])), undefined);
  assert.equal(await check(art(["./rooms/shore%20background.png"])), undefined);
  assert.equal(await check(art([dataPng(otherArt)])), "mismatch");
  assert.equal(await check(art(["rooms/npc.png"])), "mismatch");
  assert.equal(await check(art(["%2e%2e/Project_Depersonal/Assets/Resources/Texture/TextModScene/shore.png"])), "mismatch");
  assert.equal(await check(art([], false, [dataPng(otherArt)])), "mismatch");
  assert.equal(await check(art([], false, [dataPng(cover)])), undefined);
  assert.equal(await check(art([], false, [dataPng(cover), dataPng(otherArt)])), "missing");
  assert.equal(await check(art([], true)), "missing");
  assert.equal(await check(art([dataPng(cover), dataPng(otherArt)])), "mismatch");
});

test("ignores exploration and absent records, and distinguishes unavailable art from unverified art", async t => {
  const exploration = await fixture(t, { __type: "ExploreRoomConfig,Assembly-CSharp" });
  assert.equal(await checkDeliveryRoomArt(exploration.parent, roomPath, art([dataPng(otherArt)])), undefined);
  assert.equal(await checkDeliveryRoomArt(exploration.parent, "GameModules/Foo/Room/None.txt", art()), undefined);
  const text = await fixture(t, { __type: "TextRoomConfig,Assembly-CSharp", ResTrigger: { DefaultRoomCover: { ...coverRef, Key: "missing" } } });
  assert.equal(await checkDeliveryRoomArt(text.parent, roomPath, art([dataPng(otherArt)])), "unverified");
  assert.equal(await checkDeliveryRoomArt(text.parent, roomPath, art([], true)), undefined);
  assert.equal(await checkDeliveryRoomArt(text.parent, roomPath, art()), "unverified");
});

const beacon = process.env.DP_DELIVERY_ROOM_ART_BEACON;
test("matches the original and corrected Tide Beacon images to the delivered project's actual background", {
  skip: !beacon && "Set DP_DELIVERY_ROOM_ART_BEACON to the preserved beacon-art-cards parent.",
}, async () => {
  const parent = resolve(beacon, "finished-copy");
  const page = "room-BeaconPlatform.modpage.html";
  const original = await readFile(resolve(beacon, "as-generated", page), "utf8");
  const corrected = await readFile(join(parent, ".preview", page), "utf8");
  const embedded = text => [...text.matchAll(/src="(data:image\/png;base64,[^"]+)"/g)].map(([, src]) => src);
  assert.equal(await checkDeliveryRoomArt(parent, roomPath, art([], false, embedded(original))), "mismatch");
  assert.equal(await checkDeliveryRoomArt(parent, roomPath, art(embedded(corrected).slice(0, 1))), undefined);
});
