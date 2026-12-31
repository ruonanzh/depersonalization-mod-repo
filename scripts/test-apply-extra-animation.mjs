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
const { writeRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const modDir = "your_mods/Effects";
const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
const file = "Game/ExtraAnim/火花.txt", segment = 2, actionKey = "点燃";
const original = {
  EffectName: "火花", AnimSpeed: 2, AnimSize: { x: 45, y: 70 }, SortOrder: 5, DefaultPlayAnim: "熄灭",
  AnimationList: [
    { AnimName: "熄灭", IsLoop: false, ExtraAnims: [] },
    { AnimName: actionKey, IsLoop: false, ExtraAnims: [
      { ShowCount: 0.5, IsInternal: true, ResLoadPath: "old" },
      { ShowCount: 2.5, AnimSprite: { ReferenceType: 1021, Key: "source" } },
    ] },
  ],
};
const pngs = [0, 255].map(a => writeRgbaPng({ width: 1, height: 1, rgba: Buffer.from([0, 0, a, a]) }));

async function fixture(t, type = "loop", durationsMs = [25, 125]) {
  const cwd = await mkdtemp(join(tmpdir(), "dp-extra-apply-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, modDir);
  const config = join(root, "Project_Depersonal/Assets/Resources/Config");
  const target = join(config, file);
  const save = value => writeFile(target, JSON.stringify({ Data: { value } }));
  await mkdir(dirname(target), { recursive: true });
  await save(original);
  const timing = { actionKey, durationsMs, loop: type === "loop" };
  const recipe = { version: 1, mode: "local", type, gameWidth: 1, gameHeight: 1, extra: { file, segment }, timing };
  const job = modDir + "/.preview/" + animationJobName(type, recipe);
  const manifestPath = job + "/result/manifest.json", frameFiles = ["frame-01.png", "frame-02.png"];
  await mkdir(join(cwd, job, "result"), { recursive: true });
  await writeFile(join(cwd, job, "recipe.json"), JSON.stringify(recipe));
  for (const [i, name] of frameFiles.entries()) await writeFile(join(cwd, job, "result", name), pngs[i]);
  await writeFile(join(cwd, manifestPath), JSON.stringify({ version: 1, type, width: 1, height: 1, timing, frameFiles }));
  const apply = options => applyIdle(cwd, entries, { modDir, file, type, manifestPath, ...options });
  const read = async () => parseEs3(await readFile(target, "utf8")).Data.value;
  return { root, config, save, apply, read };
}

test("approved effect registers 1023 frames and changes only the selected segment in the latest ES3", async t => {
  const { config, apply, save, read } = await fixture(t);
  const latest = { ...original, SortOrder: 13 };
  await save(latest);
  const result = await apply();
  assert.equal(result.file, file);
  assert.equal(result.actionKey, actionKey);
  const saved = await read(), clip = saved.AnimationList[1];
  const expected = structuredClone(latest);
  Object.assign(expected.AnimationList[1], { ExtraAnims: clip.ExtraAnims, IsLoop: true });
  assert.deepEqual(saved, expected);
  assert.deepEqual(clip.ExtraAnims.map(f => f.ShowCount), [0.5, 2.5]);
  const registry = parseEs3(await readFile(join(config, "InternalConfigure.txt"), "utf8"));
  const rows = registry.ResourceReferenceConfigure.value.ResourceMap[1023];
  for (const [i, f] of clip.ExtraAnims.entries()) {
    assert.equal(f.AnimSprite.ReferenceType, 1023);
    assert.equal(f.IsInternal, false);
    assert.equal(f.UseAtals, false);
    const asset = rows.find(a => a.Key === f.AnimSprite.Key);
    assert.deepEqual(await readFile(join(config, "../..", asset.Path + asset.Ext)), pngs[i]);
  }
});

test("a renamed or moved segment and a different target file stop before any registration", async t => {
  const { config, apply, save, read } = await fixture(t);
  const other = "Game/ExtraAnim/另一份.txt";
  await writeFile(join(config, other), JSON.stringify({ Data: { value: original } }));
  for (const target of [other, "Game/RoleModel/火花.txt", undefined]) {
    await assert.rejects(apply({ file: target }), /INVALID_IDLE/);
  }
  const moved = { ...original, AnimationList: [...original.AnimationList].reverse() };
  await save(moved);
  await assert.rejects(apply(), /INVALID_IDLE/);
  assert.deepEqual(await read(), moved);
  assert.deepEqual(await readdir(config), ["Game"]);
});

test("negative playback speed stores the approved background in reverse without changing other segments", async t => {
  const { readExtraAnimationTiming } = await import("../.pi/lib/extra-animation-target.ts");
  const { root, config, save, apply, read } = await fixture(t, "background", [125, 25]);
  await save({ ...original, AnimSpeed: -2 });
  const timing = await readExtraAnimationTiming(root, { file, segment, type: "background" });
  assert.deepEqual(timing.durationsMs, [125, 25]);
  await apply();
  const saved = await read();
  assert.equal(saved.AnimSpeed, -2);
  assert.equal(saved.AnimationList[1].IsLoop, false);
  const frames = saved.AnimationList[1].ExtraAnims;
  assert.deepEqual(frames.map(f => f.ShowCount), [0.5, 2.5]);
  assert.deepEqual(await readFile(join(config, "../Texture/ModAssets/1023", frames[0].AnimSprite.Key + ".png")), pngs[1]);
});

test("effect timing uses real holds, the requested mode, explicit overrides and defaults for an empty segment", async t => {
  const { readExtraAnimationTiming } = await import("../.pi/lib/extra-animation-target.ts");
  const { root } = await fixture(t);
  const timing = options => readExtraAnimationTiming(root, { file, segment, type: "loop", ...options });
  const base = await timing({});
  assert.deepEqual(base.durationsMs, [25, 125]);
  assert.equal(base.actionKey, actionKey);
  assert.equal(base.loop, true);
  assert.equal((await timing({ type: "background" })).loop, false);
  assert.deepEqual((await timing({ segment: 1 })).durationsMs, Array(12).fill(100));
  const once = await timing({ type: "once", frameCount: 3, frameDuration: 0.08 });
  assert.deepEqual(once.durationsMs, [80, 80, 80]);
  assert.equal(once.loop, false);
});
