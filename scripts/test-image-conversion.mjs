import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { preparePng, readRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { identifyStillImage, orientPixels } from "../.pi/lib/still-image.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { manageAssets } = await import("../.pi/lib/manage-mod-assets.ts");
hooks.deregister();

// 12 x 8 color swatches. JPEG has red/blue halves. WebP has three alpha bands.
const jpg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAIAAwDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAQI/8QAGRABAAIDAAAAAAAAAAAAAAAAAAIENIGx/8QAFQEBAQAAAAAAAAAAAAAAAAAABwj/xAAdEQAABQUAAAAAAAAAAAAAAAAAAwQIdAI2N7O0/9oADAMBAAIRAxEAPwDHFLJjvi8FXtisJTJr1EhafxmFDAK6FQ//2Q==", "base64");
const webp = Buffer.from("UklGRkQAAABXRUJQVlA4WAoAAAAQAAAACwAABwAAVlA4TCUAAAAvC8ABEBcgEEgy3J9mjRkZbwFB0XOmB8wdBAKESZNKJUT0P7AXAA==", "base64");
const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
const native = process.platform === "win32" && process.arch === "x64" ||
  process.platform === "darwin" && process.arch === "arm64" || !!process.env.UNFAKE_BIN;

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "dp-images-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "avatar.png");
  return { dir, file, async convert(bytes, signal) {
    await writeFile(file, bytes);
    return preparePng(file, signal);
  } };
}

function rotatedJpeg() {
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex");
  return Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
}

test("PNG is byte-preserving even without Unfake, other images need the executable", async t => {
  const { dir, convert } = await fixture(t);
  const previous = process.env.UNFAKE_BIN;
  process.env.UNFAKE_BIN = join(dir, "missing");
  t.after(() => {
    if (previous === undefined) delete process.env.UNFAKE_BIN;
    else process.env.UNFAKE_BIN = previous;
  });
  const data = await readFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url));
  assert.deepEqual(await convert(data), { bytes: data, width: 126, height: 177, converted: false });
  await assert.rejects(convert(data.subarray(0, 30)), /INVALID_PNG/);
  await assert.rejects(convert(jpg), /UNFAKE_REQUIRED/);
  await assert.rejects(convert(webp, AbortSignal.abort()), { name: "AbortError" });
});

test("still-image conversion rejects bogus data, multi-frame GIF and animated WebP", async t => {
  const { convert } = await fixture(t);
  const two = Buffer.concat([gif.subarray(0, -1), gif.subarray(19)]);
  const animated = Buffer.from(webp);
  animated[20] |= 2;
  for (const bytes of [Buffer.from("not a photo"), two, animated])
    await assert.rejects(convert(bytes), /IMAGE_CONVERSION_FAILED/);
});

test("all eight EXIF orientations map complete RGBA pixels to their displayed positions", () => {
  const rgba = Buffer.from([1, 2, 3, 4, 5, 6].flatMap(x => [x, 100, 200, x * 2]));
  const patterns = ["123456", "321654", "654321", "456123", "142536", "415263", "635241", "362514"];
  for (const [i, order] of patterns.entries()) {
    const image = orientPixels({ width: 3, height: 2, rgba }, i + 1);
    assert.deepEqual([image.width, image.height], i < 4 ? [3, 2] : [2, 3]);
    assert.deepEqual([...image.rgba], [...order].flatMap(x => [+x, 100, 200, x * 2]));
  }
  assert.equal(identifyStillImage(rotatedJpeg()).orientation, 6);
});

test("Unfake respects the file signature, JPEG orientation, static GIF and WebP alpha", { skip: !native }, async t => {
  const { convert } = await fixture(t);
  const original = await convert(jpg);
  assert.deepEqual([original.width, original.height, original.converted], [12, 8, true]);
  const rotated = await convert(rotatedJpeg());
  assert.deepEqual(readRgbaPng(rotated.bytes), orientPixels(readRgbaPng(original.bytes), 6));
  const alpha = await convert(webp);
  const { rgba, width, height } = readRgbaPng(alpha.bytes);
  assert.deepEqual([width, height], [12, 8]);
  assert.deepEqual([rgba[3], rgba[19], rgba[35]], [0, 128, 255]);
  const still = await convert(gif);
  assert.deepEqual([still.width, still.height], [1, 1]);
  await assert.rejects(convert(jpg.subarray(0, 12)), /IMAGE_CONVERSION_FAILED/);
});

test("preview and register use exactly the same converted bytes without a system image converter", { skip: !native }, async t => {
  const { dir, file } = await fixture(t);
  const oldPath = process.env.PATH;
  process.env.PATH = dir;
  t.after(() => { process.env.PATH = oldPath; });
  const modDir = "your_mods/picture", parent = join(dir, modDir);
  const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
  const action = request => manageAssets(dir, entries, { modDir, ...request });
  await mkdir(parent, { recursive: true });
  await writeFile(file, webp);
  const preview = await action({ action: "preview", sourcePath: file });
  assert.deepEqual([preview.width, preview.height, preview.converted], [12, 8, true]);
  assert.deepEqual(await readdir(parent), [".preview"]);
  const project = join(parent, "Project_Depersonal");
  await mkdir(join(project, "Assets/Resources/Config"), { recursive: true });
  const row = await action({ action: "register", type: 1001, key: "icon_new", sourcePath: preview.previewPath });
  assert.deepEqual(await readFile(join(project, row.file)), await readFile(join(dir, preview.previewPath)));
  const direct = await action({ action: "register", type: 1001, key: "icon_direct", sourcePath: file });
  assert.equal(direct.converted, true);
  assert.equal(direct.hash, row.hash);
  assert.deepEqual(await readFile(join(project, direct.file)), await readFile(join(dir, preview.previewPath)));
  assert.deepEqual(await readFile(file), webp);
  await writeFile(file, rotatedJpeg());
  const updated = await action({ action: "replace", type: 1001, key: "icon_direct", sourcePath: file });
  assert.deepEqual([updated.width, updated.height, updated.converted], [8, 12, true]);
  assert.deepEqual(await readFile(join(project, direct.file)), (await preparePng(file)).bytes);
  assert.equal((await readdir(join(parent, ".preview"))).length, 1);
});
