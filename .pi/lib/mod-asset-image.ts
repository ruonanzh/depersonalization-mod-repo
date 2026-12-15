import { readFile, stat } from "node:fs/promises";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { findUnfake, runUnfake } from "./static-asset-unfake.ts";
import { identifyStillImage, orientPixels } from "./still-image.ts";

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const imageLimit = 64 * 1024 * 1024;
const layouts: Record<number, { channels: number; depths: number[] }> = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] }, 2: { channels: 3, depths: [8, 16] },
  3: { channels: 1, depths: [1, 2, 4, 8] }, 4: { channels: 2, depths: [8, 16] },
  6: { channels: 4, depths: [8, 16] },
};
const adam7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
  [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

function readPng(bytes: Buffer) {
  const bad = () => new Error("INVALID_PNG: The PNG is incomplete or has invalid image data.");
  if (!bytes.subarray(0, 8).equals(pngSignature) || bytes.length < 45 ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") throw bad();
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  const depth = bytes[24], color = bytes[25], layout = layouts[color], interlace = bytes[28];
  if (!width || !height || !layout?.depths.includes(depth) || bytes[26] || bytes[27] || interlace > 1) throw bad();
  const passes = (interlace ? adam7 : [[0, 0, 1, 1]]).map(([x, y, dx, dy]) => {
    const count = Math.max(0, Math.ceil((height - y) / dy));
    const pixels = Math.max(0, Math.ceil((width - x) / dx));
    return pixels ? { count, row: 1 + Math.ceil(pixels * depth * layout.channels / 8) } : { count: 0, row: 0 };
  });
  const size = passes.reduce((total, pass) => total + pass.row * pass.count, 0);
  if (size > imageLimit * 4) throw new Error("PNG_TOO_LARGE: The decoded PNG exceeds the editor's image limit.");
  const chunks: Buffer[] = [];
  let ended = false, palette = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset), dataEnd = offset + 8 + length;
    if (dataEnd + 4 > bytes.length || crc32(bytes.subarray(offset + 4, dataEnd)) !== bytes.readUInt32BE(dataEnd)) throw bad();
    const name = bytes.toString("ascii", offset + 4, offset + 8);
    if (name === "PLTE" && !chunks.length && length > 0 && length <= 768 && length % 3 === 0) palette = true;
    if (name === "IDAT") chunks.push(bytes.subarray(offset + 8, dataEnd));
    offset = dataEnd + 4;
    if (name === "IEND") { ended = length === 0 && offset === bytes.length; break; }
  }
  if (!ended || !chunks.length || color === 3 && !palette) throw bad();
  let pixels: Buffer;
  try { pixels = inflateSync(Buffer.concat(chunks), { maxOutputLength: size }); }
  catch { throw bad(); }
  if (pixels.length !== size) throw bad();
  let offset = 0;
  for (const { count, row } of passes) {
    for (let y = 0; y < count; y++, offset += row) if (pixels[offset] > 4) throw bad();
  }
  return { width, height, pixels };
}

export function pngInfo(bytes: Buffer) {
  const { width, height } = readPng(bytes);
  return { width, height };
}

type RgbaPng = { width: number; height: number; rgba: Buffer };

// PNG row reconstruction follows the decoder used by AOTA's art tools.
function paeth(left: number, above: number, diagonal: number) {
  const estimate = left + above - diagonal;
  const dl = Math.abs(estimate - left), da = Math.abs(estimate - above), dd = Math.abs(estimate - diagonal);
  return dl <= da && dl <= dd ? left : da <= dd ? above : diagonal;
}

export function readRgbaPng(bytes: Buffer): RgbaPng | undefined {
  if (bytes[24] !== 8 || bytes[25] !== 6 || bytes[28] !== 0) return;
  const { width, height, pixels } = readPng(bytes);
  const stride = width * 4;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const source = y * (stride + 1);
    const target = y * stride;
    const filter = pixels[source];
    pixels.copy(rgba, target, source + 1, source + 1 + stride);
    if (filter === 0) continue;
    for (let x = 0; x < stride; x++) {
      const i = target + x;
      const left = x >= 4 ? rgba[i - 4] : 0;
      const above = y > 0 ? rgba[i - stride] : 0;
      const diagonal = y > 0 && x >= 4 ? rgba[i - stride - 4] : 0;
      switch (filter) {
        case 1: rgba[i] += left; break;
        case 2: rgba[i] += above; break;
        case 3: rgba[i] += (left + above) >> 1; break;
        case 4: rgba[i] += paeth(left, above, diagonal); break;
      }
    }
  }
  return { width, height, rgba };
}

function pngChunk(type: string, data: Buffer) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

export function writeRgbaPng({ width, height, rgba }: RgbaPng) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([pngSignature, pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
}

const conversionFailed = () => new Error(
  "IMAGE_CONVERSION_FAILED: Unfake could not convert the source to a still PNG. Provide a valid PNG or another supported still image.");

export async function preparePng(path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const source = await stat(path);
  if (!source.isFile() || source.size > imageLimit)
    throw new Error("IMAGE_SOURCE_INVALID: Select a readable image file up to 64 MiB.");
  const input = await readFile(path, { signal });
  if (input.subarray(0, 8).equals(pngSignature)) return { bytes: input, ...pngInfo(input), converted: false };

  const image = identifyStillImage(input);
  if (!image) throw conversionFailed();
  const command = await findUnfake();
  try {
    // At scale 1 Unfake copies the decoded pixels without grid fitting or quantization.
    const plan = { factor: 1, inputFormat: image.format, maxOutputBytes: imageLimit };
    const bytes = await runUnfake(command, input, plan, signal);
    if (image.orientation === 1) return { bytes, ...pngInfo(bytes), converted: true };
    const decoded = readRgbaPng(bytes);
    if (decoded) {
      const oriented = orientPixels(decoded, image.orientation);
      const png = writeRgbaPng(oriented);
      if (png.length <= imageLimit)
        return { bytes: png, width: oriented.width, height: oriented.height, converted: true };
    }
  } catch {
    signal?.throwIfAborted();
  }
  throw conversionFailed();
}
