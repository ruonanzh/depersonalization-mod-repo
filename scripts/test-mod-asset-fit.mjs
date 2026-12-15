import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { pngInfo, readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { fitAssetPng } = await import("../.pi/lib/mod-asset-fit.ts");
hooks.deregister();

const native = process.platform === "win32" && process.arch === "x64" ||
  process.platform === "darwin" && process.arch === "arm64" || !!process.env.UNFAKE_BIN;

function solid(width, height) {
  const rgba = Buffer.alloc(width * height * 4, 255);
  return { width, height, bytes: writeRgbaPng({ width, height, rgba }), converted: false };
}

test("finished images keep exact bytes without a target or at target size", async () => {
  const input = solid(25, 25);
  for (const type of [undefined, "general", "item"]) {
    const result = await fitAssetPng(input, type);
    assert.equal(result.bytes, input.bytes);
    assert.equal(result.resized, false);
    assert.equal(result.hasTransparency, false);
  }
});

test("odd aspect ratios and small images are centered with transparent margins", async () => {
  for (const [w,h,dw,dh] of [[103,41,25,10],[3,5,3,5],[1,101,1,25]]) {
    const result = await fitAssetPng(solid(w,h), "item");
    assert.equal(result.originalSize, w + "x" + h);
    assert.equal(result.resized, true);
    assert.equal(result.hasTransparency, true);
    const { width, height, rgba } = readRgbaPng(result.bytes);
    assert.deepEqual([width,height], [25,25]);
    const left = Math.floor((25-dw)/2), top = Math.floor((25-dh)/2);
    for (let y=0;y<25;y++) for (let x=0;x<25;x++) {
      const inside = x>=left && x<left+dw && y>=top && y<top+dh;
      assert.equal(rgba.readUInt32BE((y*25+x)*4), inside ? 0xffffffff : 0);
    }
  }
});

test("integer shrink produces the exact icon canvas", { skip: !native }, async () => {
  const result = await fitAssetPng(solid(128,128), "npc-icon");
  assert.deepEqual([result.width, result.height], [64, 64]);
  assert.equal(result.hasTransparency, false);
});

test("indexed PNG transparency depends on the used palette entry", async (t) => {
  disableUnfake(t);
  const prefix = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAABlBMVEX/AAAA/wDSh+9xAAAAAnRSTlP/AOW3MEoAAAAKSURBVHic";
  for (const [suffix, alpha] of [["Y2AAAAACAAFIr6RxAAAAAElFTkSuQmCC",false],["Y2gAAACCAIF3zXK2AAAAAElFTkSuQmCC",true]]) {
    const bytes = Buffer.from(prefix + suffix, "base64");
    const result = await fitAssetPng({ width:1, height:1, bytes, converted:false }, "general");
    assert.equal(result.bytes, bytes);
    assert.equal(result.hasTransparency, alpha);
  }
});

function disableUnfake(t) {
  const old = process.env.UNFAKE_BIN;
  process.env.UNFAKE_BIN = "missing-unfake-test";
  t.after(() => {
    if (old === undefined) delete process.env.UNFAKE_BIN;
    else process.env.UNFAKE_BIN = old;
  });
}

function chunk(name, data) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(name, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)), bytes.length - 4);
  return bytes;
}

test("RGB color keys use reconstructed pixels without an executable", async t => {
  disableUnfake(t);
  const base = solid(25,25).bytes;
  const header = base.subarray(16,29);
  header[9] = 2;
  const rows = Buffer.alloc(76 * 25);
  rows.set([1, 1, 2, 3, 1, 1, 1]);
  for (const key of [undefined, 2, 7]) {
    const bytes = Buffer.concat([base.subarray(0,8), chunk("IHDR", header),
      ...(key ? [chunk("tRNS", Buffer.from([0,key,0,3,0,4]))] : []),
      chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
    const result = await fitAssetPng({ width:25, height:25, bytes, converted:false }, "item");
    assert.equal(result.bytes, bytes);
    assert.equal(result.hasTransparency, key === 2);
  }
});

test("reject APNG animation control chunks", () => {
  const base = solid(5,5).bytes;
  const control = chunk("acTL", Buffer.from("0000000200000000", "hex"));
  assert.throws(() => pngInfo(Buffer.concat([base.subarray(0,33), control, base.subarray(33)])), /INVALID_PNG/);
});
