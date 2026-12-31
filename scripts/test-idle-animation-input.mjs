import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { registerHooks } from "node:module";
const hooks = registerHooks({
  resolve(s, c, next) {
    return next(c.parentURL?.includes("/.pi/") && s.startsWith(".") && !s.endsWith(".ts") ? s + ".ts" : s, c);
  },
});
const { idleFrameMetadata, readIdleAnimationTiming, readIdleAnimationInput } =
  await import("../.pi/lib/idle-animation-input.ts");
const { writeRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
hooks.deregister();

test("new animations use defaults and replacements inherit frame timing, speed and loop mode", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "idle-timing-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const config = join(root, "Game", "RoleModel");
  await mkdir(config, { recursive: true });
  const save = (model, anim, speed = 1) =>
    writeFile(
      join(config, model + ".txt"),
      JSON.stringify({
        Data: {
          __type: "RoleModelData,Assembly-CSharp",
          value: { ModelName: model, AnimSpeed: speed, AnimationList: [{ Key: "idle", IsLoop: true, ...anim }] },
        },
      }),
    );
  const defaultTiming = await readIdleAnimationTiming(root, root, {});
  await save("keeper", { Key:"查看怀表", IsLoop:true, SpriteDatas:[] }, 2);
  const once = await readIdleAnimationTiming(root, root, { type:"once", replacementModel:"keeper", actionKey:"查看怀表" });
  assert.equal(once.loop, false);
  assert.equal(once.actionKey, "查看怀表");
  assert.equal(once.showCounts[0], 2);
  await save("keeper", { Key:"瞄准", IsLoop:true, SpriteDatas:[{ShowCount:7}] }, 2);
  const pose = await readIdleAnimationTiming(root, root, {type:"pose", replacementModel:"keeper", actionKey:"瞄准"});
  assert.deepEqual(pose.durationsMs, [350]);
  assert.equal(pose.loop, true);
  for (const [type, ms] of Object.entries({ attack:300, shoot:800, magic:1000, throw:300, brawl:300, death:100 })) {
    const fresh = await readIdleAnimationTiming(root, root, { type });
    assert.deepEqual(fresh.durationsMs, [ms]);
    assert.equal(fresh.loop, type === "death");
    await assert.rejects(readIdleAnimationTiming(root, root, { type, frameCount: 2 }), /TIMING_INVALID/);
    await save(type, { Key:type, IsLoop:false, SpriteDatas:[{ ShowCount: 5 }] }, 2);
    const matched = await readIdleAnimationTiming(root, root, { type, replacementModel:type });
    assert.deepEqual(matched.durationsMs,[250]);
    assert.equal(matched.loop,false);
    assert.deepEqual(matched.showCounts,[5]);
  }
  for (const type of ["walk", "move", "run"]) {
    const fresh = await readIdleAnimationTiming(root, root, { type });
    const expected = Array(type === "run" ? 36 : 18).fill(100);
    assert.deepEqual(fresh.durationsMs, expected);
    await save(type, { Key: type, IsLoop: false, SpriteDatas: [{ ShowCount: 3 }, { ShowCount: 3 }] }, 2);
    const match = await readIdleAnimationTiming(root, root, { type, replacementModel: type });
    assert.deepEqual(match.durationsMs, [150, 150]);
    await save(type + "-long", { Key: type, SpriteDatas: Array(48).fill({ ShowCount: 2 }) });
    const longer = await readIdleAnimationTiming(root, root, { type, replacementModel: type + "-long" });
    assert.deepEqual(longer.durationsMs, Array(48).fill(200));
    assert.equal(match.loop, false);
    const other = await readIdleAnimationTiming(root, root, { type, replacementModel: "walk", frameCount: 4, frameDuration: 0.08 });
    assert.deepEqual(other.durationsMs, Array(4).fill(80));
    assert.equal(other.loop, type !== "walk");
  }
  await save("walk-only", { Key: "walk" }, 2);
  const added = await readIdleAnimationTiming(root, root, { replacementModel: "walk-only" });
  assert.equal(added.showCounts[0], 2);
  assert.deepEqual(defaultTiming.durationsMs, Array(18).fill(100));
  await save("nonuniform", { SpriteDatas: [{ ShowCount: 1 }, { ShowCount: 3 }] }, 2);
  const idle = { replacementModel: "nonuniform" };
  const inherited = await readIdleAnimationTiming(root, root, idle);
  assert.deepEqual(inherited.durationsMs, [50, 150]);
  assert.deepEqual(inherited.showCounts, [1, 3]);
  assert.deepEqual((await readIdleAnimationTiming(root, root, { ...idle, frameCount: 2 })).durationsMs, [50, 150]);
  assert.deepEqual((await readIdleAnimationTiming(root, root, { ...idle, frameCount: 3 })).durationsMs, [100, 100, 100]);
  assert.deepEqual((await readIdleAnimationTiming(root, root, { ...idle, frameDuration: 0.08 })).durationsMs, [80, 80]);
  await save("keeper", { Key: "查看怀表", SpriteDatas: [{ ShowCount: 1 }, { ShowCount: 2.5 }, { ShowCount: 3 }] }, 2);
  const watch = { type: "once", replacementModel: "keeper", actionKey: "查看怀表" };
  assert.deepEqual((await readIdleAnimationTiming(root, root, watch)).durationsMs, [50, 125, 150]);
  const first = await readIdleAnimationTiming(root, root, { type: "once", actionKey: "查看怀表" });
  assert.deepEqual(first.durationsMs, defaultTiming.durationsMs);
  const replacement = await readIdleAnimationTiming(root, root, {
    replacementModel: "nonuniform", frameCount: 8, frameDuration: 0.2,
  });
  assert.deepEqual(replacement.durationsMs, Array(8).fill(200));
  assert.deepEqual(replacement.showCounts, Array(8).fill(4));
  await save("old", { IsUseOldMode: true, IntervalTime: 0.24, Sprites: [{}, {}], IsLoop: false });
  const old = await readIdleAnimationTiming(root, root, { replacementModel: "old" });
  assert.deepEqual(old.durationsMs, defaultTiming.durationsMs);
  assert.equal(old.loop, false);
  await assert.rejects(readIdleAnimationTiming(root, root, { replacementModel: "missing" }));
  for (const frameDuration of [0, -1, Infinity, NaN, 0.0001, 66])
    await assert.rejects(readIdleAnimationTiming(root, root, { frameDuration }));
});

test("legacy idle PNG pair is resolved inside the bound preview and supplies its verified scale and key", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "idle-input-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const preview = join(root, ".preview");
  await mkdir(preview);
  const id = "a379d0f9-3344-43e9-87f4-f8f23e6cc257";
  const hi = join(preview, "asset-video-" + id + ".png"),
    lo = join(preview, "asset-expanded-" + id + ".png");
  const rgba = Buffer.alloc(16, Buffer.from([255, 0, 255, 255]));
  await writeFile(hi, writeRgbaPng({ width: 2, height: 2, rgba }));
  await writeFile(lo, writeRgbaPng({ width: 1, height: 1, rgba: Buffer.from([77, 77, 77, 255]) }));
  const verified = await readIdleAnimationInput(root, root, hi);
  assert.equal(verified.scale, 2);
  assert.equal(verified.chromaKey, "#FF00FF");
  assert.equal(verified.gameFramePath, await realpath(lo));
  await assert.rejects(readIdleAnimationInput(root, root, lo));
  const small = { width: 1, height: 1, rgba: Buffer.from([77, 77, 77, 255]) };
  const sidecar = idleFrameMetadata(
    { file: lo, bytes: writeRgbaPng(small) },
    { file: hi, bytes: writeRgbaPng({ width: 2, height: 2, rgba }) },
    "#FF00FF",
  );
  await writeFile(sidecar.file, sidecar.bytes);
  assert.deepEqual(await readIdleAnimationInput(root, root, hi), verified);
  small.rgba[0] = 0;
  await writeFile(lo, writeRgbaPng(small));
  rgba[0] = 10;
  await writeFile(hi, writeRgbaPng({ width: 2, height: 2, rgba }));
  const edited = await readIdleAnimationInput(root, root, hi);
  assert.notEqual(edited.sha256, verified.sha256);
  assert.notEqual(edited.gameSha256, verified.gameSha256);
  await writeFile(lo, "broken");
  await assert.rejects(readIdleAnimationInput(root, root, hi));
});
