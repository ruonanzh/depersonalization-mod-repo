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

test("new idle uses exact cycle length, original idle reads each hold and old-mode intervals", async (t) => {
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
  assert.equal(defaultTiming.durationsMs.length, 18);
  assert.ok(Math.abs(defaultTiming.durationsMs.reduce((a, b) => a + b) - 5200) < 1e-7);
  await save(
    "nonuniform",
    { IntervalTime: 0.75, SpriteDatas: [{ ShowCount: 1 }, { ShowCount: 3 }, { ShowCount: 1.5 }] },
    2,
  );
  assert.deepEqual(
    (await readIdleAnimationTiming(root, root, { replacementModel: "nonuniform" })).durationsMs,
    [50, 150, 75],
  );
  await save("old", { IsUseOldMode: true, IntervalTime: 0.24, Sprites: [{}, {}] });
  assert.deepEqual(
    (await readIdleAnimationTiming(root, root, { replacementModel: "old" })).durationsMs,
    [240, 240],
  );
  await assert.rejects(readIdleAnimationTiming(root, root, { replacementModel: "missing" }));
  await save("reverse", { SpriteDatas: [{ ShowCount: 3 }, { ShowCount: 1 }], IsLoop: false }, -1);
  const reverse = await readIdleAnimationTiming(root, root, { replacementModel: "reverse" });
  assert.deepEqual(reverse.durationsMs, [100, 300]);
  assert.equal(reverse.loop, false);
  await assert.rejects(readIdleAnimationTiming(root, root, { replacementModel: "nonuniform", frameCount: 8 }));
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
  await assert.rejects(readIdleAnimationInput(root, root, hi), /IDLE_INPUT_INVALID/);
});
