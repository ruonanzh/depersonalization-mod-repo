import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { renderReference, prepareReference, groundPreview } from "../tools/idle-frame.mjs";

const red = Buffer.from([250, 30, 60, 255]);
const png = (width, height, rgba) => writeRgbaPng({ width, height, rgba });
const patch = png(2, 1, Buffer.concat([red, Buffer.from([100, 0, 0, 128])]));
const geometry = { width: 2, height: 1, rectWidth: 48, rectHeight: 64, offsetX: 13.05, offsetY: 1.1 };

test("idle references restore the bottom-origin sprite rect before integer enlargement", () => {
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
    const { width, height } = readRgbaPng(readFileSync(result.gameReference));
    assert.deepEqual([width, height], size.split("x").map(n => Number(n) * scale));
  }
});

test("idle generation uses the matching guidance and the existing transparent general preset", () => {
  const read = name => readFileSync(new URL("../.pi/" + name, import.meta.url), "utf8");
  const guidance = read("extensions/generate-2d-asset.ts").match(/promptGuidelines:\s*\[([\s\S]*?)\]/)?.[1];
  assert.match(guidance, /animation-art-design for an NPC or monster idle first frame/);
  const skill = read("skills/animation-art-design/SKILL.md");
  const example = JSON.parse(skill.match(/~~~json\s*([\s\S]*?)~~~/)[1]);
  assert.equal(example.type, "general");
  assert.equal(example.background, "transparent");
  assert.equal(example.gameReference, "<gameReference>");
  assert.match(skill, /idle-frame\.mjs reference/);
  assert.match(skill, /idle-frame\.mjs ground/);
  assert.match(skill, /rawPath/);
});
