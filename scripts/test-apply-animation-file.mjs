import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyIdle } = await import("../.pi/lib/manage-mod-assets.ts");
const { animationJobName } = await import("../.pi/lib/idle-animation-job.ts");
const { idleFrameMetadata, readIdleAnimationTiming } = await import("../.pi/lib/idle-animation-input.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const modDir = "your_mods/Actor";
const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
const file = "Game/RoleModel/舞者.txt", modelName = "Shared", actionKey = "挥手告别";
const png = await readFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url));
const original = {
  ModelName: modelName, AnimSpeed: 2, DefaultName: "idle",
  AnimationList: [
    { Key: "idle", SpriteDatas: [] },
    { Key: actionKey, SpriteDatas: [], IsUseOldMode: true, IsLoop: true },
    { Key: "move", SpriteDatas: [] },
  ],
  PointPosDatas: [{ AnimKeys: ["idle", actionKey], HeadPos: { x: 0, y: 0.9, z: 3 }, BasePos: { x: 0, y: 0, z: 0 } }],
};

async function write(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

async function fixture(t, type, overrides) {
  const cwd = await mkdtemp(join(tmpdir(), "dp-apply-file-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const config = join(cwd, modDir, "Project_Depersonal/Assets/Resources/Config");
  const target = join(config, file);
  const before = JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: original } });
  await write(target, before);
  const pose = type === "pose";
  const timing = { durationsMs: pose ? [150] : [150, 250], loop: type === "loop", ...overrides };
  const recipe = { version: 1, type, mode: pose ? "combat" : "ark", firstFramePath: "first-frame.png", gameFramePath: "game-frame.png", timing };
  const job = modDir + "/.preview/" + animationJobName(type, recipe);
  const manifestPath = job + "/result/manifest.json", frameFiles = timing.durationsMs.map((_, i) => "frame-0" + (i + 1) + ".png");
  if (pose) await write(join(cwd, job, "palette.gpl"), "GIMP Palette\n0 0 0\n");
  await write(join(cwd, job, "recipe.json"), JSON.stringify(recipe));
  for (const path of ["first-frame.png", "game-frame.png", ...frameFiles.map(name => "result/" + name)])
    await write(join(cwd, job, path), png);
  await write(join(cwd, manifestPath), JSON.stringify({
    version: 1, type, width: png.readUInt32BE(16), height: png.readUInt32BE(20), timing, frameFiles,
  }));
  const apply = options => applyIdle(cwd, entries, { modDir, file, type, manifestPath, ...options });
  const read = async () => parseEs3(await readFile(target, "utf8")).Data.value;
  return { cwd, config, target, before, apply, read };
}

test("apply a Chinese action to an unbound RoleModel without changing idle, move or point groups", async t => {
  const { apply, read, config } = await fixture(t, "move", { actionKey });
  assert.deepEqual(await apply(), { file, modelName, actionKey, frameCount: 2 });
  const saved = await read(), clip = saved.AnimationList[1];
  assert.deepEqual(clip.SpriteDatas.map(frame => frame.ShowCount), [3, 5]);
  const registry = await readFile(join(config, "InternalConfigure.txt"), "utf8");
  for (const frame of clip.SpriteDatas) {
    assert.equal(frame.AnimSprite.ReferenceType, 1018);
    assert.ok(registry.includes(frame.AnimSprite.Key));
  }
  const expected = structuredClone(original);
  Object.assign(expected.AnimationList[1], { SpriteDatas: clip.SpriteDatas, IsLoop: false, IsUseOldMode: false });
  assert.deepEqual(saved, expected);
});

test("negative role speed preserves preview frame order and holds when played from the end", async t => {
  const { apply, read, cwd, target } = await fixture(t, "once", { actionKey });
  const data = JSON.parse(await readFile(target, "utf8"));
  data.Data.value.AnimSpeed = -2;
  await write(target, JSON.stringify(data));
  await apply();
  const frames = (await read()).AnimationList[1].SpriteDatas;
  assert.deepEqual(frames.map(f => f.AnimSprite.Key.slice(-3)), ["002", "001"]);
  assert.deepEqual(frames.map(f => f.ShowCount), [5, 3]);
  const timing = await readIdleAnimationTiming(join(cwd, modDir), undefined, { type: "once", replacementModel: modelName, actionKey });
  assert.deepEqual(timing.durationsMs, [150, 250]);
});

test("apply a standard action to the selected shared file without cloning it or rebinding NPCs", async t => {
  const { apply, read, config } = await fixture(t, "move", { model: modelName });
  const characters = [101, 102].map(CharacterId => [join(config, "Game/Charator/" + CharacterId + ".txt"), JSON.stringify({
    Data: { __type: "MOD.CharacterData,Assembly-CSharp", value: { CharacterId, RoleModeName: modelName } },
  })]);
  for (const [path, data] of characters) await write(path, data);
  assert.equal((await apply()).actionKey, "move");
  assert.equal((await read()).AnimationList[2].SpriteDatas.length, 2);
  for (const [path, data] of characters) assert.equal(await readFile(path, "utf8"), data);
  assert.deepEqual(await readdir(join(config, "Game/RoleModel")), ["舞者.txt"]);
});

test("a starting frame can add idle but cannot replace another action", async t => {
  const { apply, read, cwd, target, before } = await fixture(t, "idle");
  const data = JSON.parse(before);
  data.Data.value.AnimationList.shift();
  await write(target, JSON.stringify(data));
  const firstFramePath = modDir + "/.preview/asset-video-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png";
  const game = { file: firstFramePath.replace("-video-", "-generated-"), bytes: png };
  const video = { file: firstFramePath, bytes: png };
  for (const item of [game, video, idleFrameMetadata(game, video, "#00FF00")])
    await write(join(cwd, item.file), item.bytes);
  const source = { firstFramePath, manifestPath: undefined };
  await assert.rejects(apply({ ...source, type: "move" }), /INVALID_IDLE/);
  assert.equal((await apply(source)).actionKey, "idle");
  const clips = (await read()).AnimationList;
  assert.deepEqual(clips.slice(0, -1), original.AnimationList.slice(1));
  assert.equal(clips.at(-1).Key, "idle");
  assert.equal(clips.at(-1).SpriteDatas.length, 1);
});

test("once, loop and pose keep their actual action key and playback mode", async t => {
  for (const type of ["once", "loop", "pose"]) {
    const { apply, read } = await fixture(t, type, { actionKey });
    assert.equal((await apply()).actionKey, actionKey);
    const { AnimationList } = await read();
    assert.deepEqual(AnimationList.map(clip => clip.Key), ["idle", actionKey, "move"]);
    assert.equal(AnimationList[1].IsLoop, type === "loop");
    assert.equal(AnimationList[1].SpriteDatas.length, type === "pose" ? 1 : 2);
  }
});

test("a saved sprite preview cannot be applied after switching to Spine", async t => {
  const { apply, config, target, before } = await fixture(t, "once", { actionKey });
  const data = JSON.parse(before);
  data.Data.value.AnimType = 1;
  await write(target, JSON.stringify(data));
  await assert.rejects(apply(), /INVALID_IDLE/);
  assert.deepEqual(JSON.parse(await readFile(target, "utf8")), data);
  assert.deepEqual(await readdir(config), ["Game"]);
});

test("reject missing actions, stale models and non-RoleModel paths before registration", async t => {
  for (const timing of [{ actionKey: "已删除" }, { actionKey, model: "Other" }]) {
    const { apply, config, target, before } = await fixture(t, "move", timing);
    await assert.rejects(apply(), /INVALID_IDLE/);
    assert.equal(await readFile(target, "utf8"), before);
    assert.deepEqual(await readdir(config), ["Game"]);
  }
  const { apply, config, before } = await fixture(t, "move", { actionKey, model: modelName });
  await write(join(config, "Game/Item/舞者.txt"), before);
  for (const path of ["Game/Item/舞者.txt", "Game/RoleModel/../Item/舞者.txt", "Game/RoleModel/unknown.txt", join(config, file)])
    await assert.rejects(apply({ file: path }), /INVALID_IDLE/);
  assert.deepEqual(await readdir(config), ["Game"]);
});
