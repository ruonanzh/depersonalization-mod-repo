import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { renderReference, prepareReference, groundPreview, expandPreview } from "../tools/idle-frame.mjs";

const red = Buffer.from([250, 30, 60, 255]);
const png = (width, height, rgba) => writeRgbaPng({ width, height, rgba });
const patch = png(2, 1, Buffer.concat([red, Buffer.from([100, 0, 0, 128])]));
const geometry = { width: 2, height: 1, rectWidth: 48, rectHeight: 64, offsetX: 13.05, offsetY: 1.1 };

test("idle references restore the bottom-origin sprite rect before integer enlargement", () => {
  const padded = png(2, 2, Buffer.concat([red, red, Buffer.alloc(8)]));
  const rect = { ...geometry, height: 2 };
  assert.equal(renderReference(padded, rect).bottomGap, 2);
  assert.equal(renderReference(padded, rect, "96x128").bottomGap, 4);
  const { bytes, size, factor } = renderReference(patch, geometry);
  assert.equal(size, "48x64");
  assert.equal(factor, 18);
  const { width, height, rgba } = readRgbaPng(bytes);
  assert.deepEqual([width, height], [864, 1152]);
  const pixel = (x, y) => rgba.readUInt32BE(4 * (y * width + x));
  assert.equal(pixel(13 * 18, 62 * 18), red.readUInt32BE());
  assert.equal(pixel(14 * 18 - 1, 63 * 18 - 1), red.readUInt32BE());
  assert.equal(pixel(14 * 18, 62 * 18), 0x64000080);
  assert.equal(pixel(14 * 18, 63 * 18), 0);
  assert.equal(pixel(13 * 18 - 1, 62 * 18), 0);
  const override = renderReference(patch, geometry, "96x128");
  assert.equal(override.factor, 9);
  assert.equal(override.size, "96x128");
  assert.deepEqual(override.bytes, bytes);
  const custom = renderReference(patch, geometry, "60x80");
  const result = readRgbaPng(custom.bytes);
  for (let x = 0; x < result.width; x++) {
    const i = 4 * ((result.height - custom.factor - 1) * result.width + x);
    assert.equal(result.rgba.readUInt32BE(i), result.rgba.readUInt32BE(i - 4 * (x % custom.factor)));
  }
  assert.throws(() => renderReference(patch, { ...geometry, offsetX: 48 }), /IDLE_FRAME_INVALID/);
  assert.throws(() => renderReference(patch, geometry, "0x64"), /ASSET_SIZE_INVALID/);
});

test("investigator references pad tight sprites at native scale before 18x enlargement", () => {
  const tight = { width: 2, height: 1, rectWidth: 19, rectHeight: 56, offsetX: 1, offsetY: 0 };
  const model = "Model_Custom_005";
  const ref = renderReference(patch, tight, undefined, model);
  assert.equal(ref.expand, true);
  assert.equal(ref.bottomGap, 0);
  assert.equal(ref.size, "48x64");
  assert.equal(ref.factor, 18);
  const explicit = renderReference(patch, tight, "48x64", model);
  assert.equal(explicit.expand, false);
  assert.ok(explicit.bytes.equals(ref.bytes));
  const { width, height, rgba } = readRgbaPng(ref.bytes);
  assert.deepEqual([width, height], [864, 1152]);
  const expected = Buffer.alloc(rgba.length);
  for (let y = 63 * 18; y < height; y++) {
    for (let x = 15 * 18; x < 17 * 18; x++) {
      expected.writeUInt32BE(x < 16 * 18 ? 0xfa1e3cff : 0x64000080, 4 * (y * width + x));
    }
  }
  assert.ok(rgba.equals(expected));
  assert.equal(renderReference(patch, tight, undefined, "Model_NPC_005").size, "19x56");
  assert.equal(renderReference(patch, tight, "96x128", model).size, "96x128");
  assert.throws(() => renderReference(patch, { ...tight, rectHeight: 65 }, "48x64", model), /IDLE_FRAME_INVALID/);
});

test("grounding preserves every visible pixel, leaves both original files alone and skips grounded frames", t => {
  const cwd = mkdtempSync(join(tmpdir(), "dp-idle-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "your_mods", "demo", ".preview");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "asset-generated-11111111-1111-4111-a111-111111111111.png");
  const raw = file.replace(".png", ".raw.png");
  const buf = Buffer.alloc(4 * 4 * 5);
  red.copy(buf, 4 * 5);
  buf[4 * 9 + 3] = 80;
  const image = png(4, 5, buf);
  for (const f of [file, raw]) writeFileSync(f, image);
  const result = groundPreview(file, cwd);
  assert.equal(result.offsetY, 2);
  const output = readFileSync(join(cwd, result.previewPath));
  assert.deepEqual(readRgbaPng(output).rgba, Buffer.concat([Buffer.alloc(32), buf.subarray(0, 48)]));
  for (const f of [file, raw]) assert.deepEqual(readFileSync(f), image);
  assert.throws(() => groundPreview(raw, cwd), /IDLE_PREVIEW_INVALID/);
  assert.throws(() => groundPreview(file, dir), /IDLE_PREVIEW_INVALID/);
  writeFileSync(file, output);
  assert.equal(groundPreview(file, cwd).offsetY, 0);
  writeFileSync(file, png(4, 5, Buffer.alloc(80)));
  assert.throws(() => groundPreview(file, cwd), /IDLE_FRAME_INVALID/);
});

function humanPair(t, gap, rawGap) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-idle-pair-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "your_mods", "demo", ".preview");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "asset-generated-11111111-1111-4111-a111-111111111111.png");
  const raw = file.replace(".png", ".raw.png");
  for (const [target, k, margin] of [[file, 1, gap], [raw, 18, rawGap]]) {
    const width = 48 * k, height = 64 * k;
    const rgba = Buffer.alloc(width * height * 4);
    red.copy(rgba, 0);
    rgba.writeUInt32BE(0x63352080 + k, ((height - margin) * width - 1) * 4);
    writeFileSync(target, png(width, height, rgba));
  }
  return { cwd, dir, file, raw };
}

test("expand pads Unfake and original pixels separately at bottom center without resampling", async t => {
  for (const [gap, rawGap] of [[0, 0], [3, 50]]) {
    const { cwd, file, raw } = humanPair(t, gap, rawGap);
    const low = readFileSync(file), high = readFileSync(raw);
    const result = await expandPreview(file, cwd);
    assert.deepEqual([result.factor, result.offsetY, result.rawOffsetY], [18, gap, rawGap]);
    assert.equal(result.chromaKey, "#FF00FF");
    assert.equal(join(cwd, result.unfakePath), file);
    assert.equal(join(cwd, result.rawPath), raw);
    assert.deepEqual(readFileSync(file), low);
    assert.deepEqual(readFileSync(raw), high);
    for (const [path, k, dy] of [[result.previewPath, 1, gap], [result.firstFramePath, 18, rawGap]]) {
      const { width, height, rgba } = readRgbaPng(readFileSync(join(cwd, path)));
      assert.deepEqual([width, height], [128 * k, 96 * k]);
      const expected = Buffer.alloc(width * height * 4);
      if (k > 1) expected.fill(Buffer.from([255, 0, 255, 255]));
      red.copy(expected, 4 * ((32 * k + dy) * width + 40 * k));
      expected.writeUInt32BE(k > 1 ? 0x633520ff : 0x63352081, 4 * ((height - 1) * width + 88 * k - 1));
      assert.ok(rgba.equals(expected));
    }
    await assert.rejects(expandPreview(result.previewPath, cwd), /IDLE_PREVIEW_INVALID/);
  }
});

test("expand rejects unrelated paths, missing or mismatched sources and blank frames before writing", async t => {
  const { cwd, dir, file, raw } = humanPair(t, 0, 0);
  await assert.rejects(expandPreview(raw, cwd), /IDLE_PREVIEW_INVALID/);
  await assert.rejects(expandPreview(file, dir), /IDLE_PREVIEW_INVALID/);
  const original = readFileSync(raw);
  rmSync(raw);
  await assert.rejects(expandPreview(file, cwd), /IDLE_PAIR_INVALID/);
  writeFileSync(raw, readFileSync(file));
  await assert.rejects(expandPreview(file, cwd), /IDLE_PAIR_INVALID/);
  writeFileSync(raw, original);
  writeFileSync(file, patch);
  await assert.rejects(expandPreview(file, cwd), /IDLE_PAIR_INVALID/);
  writeFileSync(file, png(48, 64, Buffer.alloc(48 * 64 * 4)));
  await assert.rejects(expandPreview(file, cwd), /IDLE_FRAME_INVALID/);
  assert.equal(readdirSync(dir).length, 2);
});

test("unknown reference cannot silently select another model", async () => {
  await assert.rejects(prepareReference("missing-folder", "missing"), /IDLE_REFERENCE_MISSING/);
});

const game = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("original idle sources supply the published game-size canvas and scale", { skip: !game }, async () => {
  for (const [model, size, scale] of [["Model_NPC_049", "48x64", 18], ["Model_NPC_047", "48x64", 18], ["Model_NPC_148", "64x64", 15],
    ["Model_NPC_080", "96x64", 13], ["Model_NPC_032", "80x96", 11], ["Model_NPC_040", "128x128", 8],
    ["Model_NPC_004", "192x160", 6], ["Model_NPC_145", "256x256", 4]]) {
    const result = await prepareReference(game, model);
    assert.equal(result.size, size);
    assert.equal(result.factor, scale);
    assert.equal(result.expand, false);
    if (model === "Model_NPC_148") assert.equal(result.bottomGap, 9);
    if (model === "Model_NPC_145") assert.equal(result.bottomGap, 47);
    assert.deepEqual(result.bytes, readFileSync(result.gameReference));
    const { width, height } = readRgbaPng(readFileSync(result.gameReference));
    assert.deepEqual([width, height], size.split("x").map(n => Number(n) * scale));
  }
});

test("all eight original investigator references retain their silhouette and baseline", { skip: !game }, async () => {
  const shapes = [[28, 52], [28, 52], [19, 51], [24, 55], [23, 49], [19, 56], [20, 54], [23, 51]];
  for (const [index, shape] of shapes.entries()) {
    const model = "Model_Custom_00" + index;
    const result = await prepareReference(game, model);
    assert.deepEqual([result.size, result.factor], ["48x64", 18], model);
    const { width, height, rgba } = readRgbaPng(readFileSync(result.gameReference));
    assert.deepEqual([width, height], [864, 1152]);
    let left = 48, right = -1, top = 64, bottom = -1;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
      if (!rgba[4 * (y * 18 * width + x * 18) + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    assert.deepEqual([right - left + 1, bottom - top + 1, bottom], [...shape, 63], model);
  }
});

test("idle generation uses a dedicated type and shares the generated page", () => {
  const read = name => readFileSync(new URL("../.pi/" + name, import.meta.url), "utf8");
  const guidance = read("extensions/generate-2d-asset.ts").match(/promptGuidelines:\s*\[([\s\S]*?)\]/)?.[1];
  assert.match(guidance, /animation-art-design for an NPC or monster idle first frame/);
  const skill = read("skills/animation-art-design/SKILL.md");
  const example = JSON.parse(skill.match(/~~~json\s*([\s\S]*?)~~~/)[1]);
  assert.equal(example.type, "idleFrame");
  assert.equal(example.size, undefined);
  assert.match(guidance, /idleFrame.*pagePath/);
  const tool = read("extensions/generate-2d-asset.ts");
  assert.match(tool, /Share this page link in your final reply/);
  assert.ok(tool.includes("[查看待机首帧](<${result.pagePath}>)"));
  assert.equal(example.modelName, "<modelName>");
  assert.equal(example.size, undefined);
  assert.match(skill, /新建和替换首帧都省略 .size./);
  assert.doesNotMatch(skill, /data-idle-size|替换已有首帧时，用 .size./);
  assert.match(tool, /new and replacement idleFrame images, omit size unless/);
  assert.match(tool, /For idleFrame, including replacements, omit unless/);
  assert.equal(example.gameReference, undefined);
  assert.doesNotMatch(skill, /idle-frame\.mjs|gameReference|floating:/);
  for (const key of ["023", "048", "151", "148", "080", "032", "040", "004", "145"])
    assert.ok(skill.includes("Model_NPC_" + key));
  assert.deepEqual([...skill.matchAll(/Model_Custom_\d{3}/g)].map(m => m[0]).sort(),
    Array.from({ length: 8 }, (_, i) => "Model_Custom_00" + i));
  assert.doesNotMatch(skill, /Model_NPC_04[79]|81%|46%/);
  assert.doesNotMatch(skill, /idle-frame\.mjs (ground|expand)|将返回的 .size. 和/);
  assert.match(skill, /查看待机首帧.*pagePath/);
  assert.match(skill, /保留工具生成的全部 PNG 和页面原样/);
  assert.match(skill, /firstFramePath.*chromaKey/);
  assert.match(skill, /grounded: false/);
  assert.match(skill, /grounded: true/);
});
