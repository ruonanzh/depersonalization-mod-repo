import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, symlink, unlink, utimes, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { diffDeliverySnapshots, readDeliverySnapshot } = await import("../.pi/lib/delivery-snapshot.ts");
const { configDir, projectTree, PROJECT_NAME } = await import("../.pi/lib/native-project.ts");
hooks.deregister();

async function fixture(t) {
  const parent = await mkdtemp(join(tmpdir(), "dp-delivery-snapshot-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const write = async (name, content) => {
    const file = join(parent, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    return file;
  };
  const config = (name, content) => write(join(PROJECT_NAME, configDir, name), content);
  return { parent, config, write };
}

test("finds net additions, modifications, and deletions by content", async t => {
  const { parent, config } = await fixture(t);
  const npc = await config("Game/Charator/937105.txt", "first");
  const room = await config("GameModules/BeaconNight/Room/Platform.txt", "room");
  const unchanged = await config("Game/Item/937107.txt", "item");
  const before = await readDeliverySnapshot(parent);
  const oldStat = await stat(npc);
  await writeFile(npc, "other");
  await utimes(npc, oldStat.atime, oldStat.mtime);
  await utimes(unchanged, new Date(), new Date());
  await unlink(room);
  await config("Game/Item/937109.txt", "new item");
  await config("Game/Item/937108.txt", "another new item");
  const after = await readDeliverySnapshot(parent);
  assert.deepEqual(diffDeliverySnapshots(before, after), {
    added: ["Game/Item/937108.txt", "Game/Item/937109.txt"],
    modified: ["Game/Charator/937105.txt"],
    deleted: ["GameModules/BeaconNight/Room/Platform.txt"],
  });
  await writeFile(npc, "first");
  assert.deepEqual(diffDeliverySnapshots(before, await readDeliverySnapshot(parent)).modified, []);
});

test("starts an empty project and scans only config text files with or without an inventory", async t => {
  const { parent, config, write } = await fixture(t);
  const empty = await readDeliverySnapshot(parent);
  assert.equal(empty.size, 0);
  await write(join(PROJECT_NAME, "Project.rtmeta"), "project metadata");
  assert.equal((await readDeliverySnapshot(parent)).size, 0);
  await config("Game/Item/937106.txt", "item");
  await config("GameModules/Translation.xlsx", "translation");
  await config("GameModules/Thumb.png", "image");
  await config("Game/Item/folder.txt/readme.md", "not a text record");
  await write(join(PROJECT_NAME, "Assets/Resources/Texture/Note.txt"), "outside Config");
  await write(join(".preview", "scratch.txt"), "outside the project");
  const configOnly = await readDeliverySnapshot(parent);
  const fromTree = await readDeliverySnapshot(parent, await projectTree(parent));
  assert.deepEqual(configOnly, fromTree);
  assert.deepEqual([...configOnly.keys()], ["Game/Item/937106.txt"]);
  assert.deepEqual(diffDeliverySnapshots(empty, configOnly), {
    added: ["Game/Item/937106.txt"], modified: [], deleted: [],
  });
});

test("does not snapshot a config directory reached through a link", async t => {
  const { parent, config, write } = await fixture(t);
  await config("Game/Item/937106.txt", "item");
  const outside = await write(join("outside", "private.txt"), "outside");
  await symlink(dirname(outside), join(parent, PROJECT_NAME, configDir, "Outside"), "junction");
  await assert.rejects(readDeliverySnapshot(parent), /Link or special file.*Outside/);
});
