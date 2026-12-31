import { readFile, stat } from "node:fs/promises";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { findUnfake, runUnfake } from "./static-asset-unfake.ts";
import { identifyStillImage, orientPixels } from "./still-image.ts";

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
export const imageLimit = 64 * 1024 * 1024;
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
    return { count: pixels ? count : 0, columns: pixels, row: 1 + Math.ceil(pixels * depth * layout.channels / 8) };
  });
  const size = passes.reduce((total, pass) => total + pass.row * pass.count, 0);
  if (size > imageLimit * 4) throw new Error("PNG_TOO_LARGE: The decoded PNG exceeds the editor's image limit.");
  const chunks: Buffer[] = [];
  let key: Buffer | undefined;
  let ended = false, palette = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset), dataEnd = offset + 8 + length;
    if (dataEnd + 4 > bytes.length || crc32(bytes.subarray(offset + 4, dataEnd)) !== bytes.readUInt32BE(dataEnd)) throw bad();
    const name = bytes.toString("ascii", offset + 4, offset + 8);
    if (name === "acTL" || name === "fcTL" || name === "fdAT") throw bad();
    if (name === "tRNS") {
      if (color === 3 ? length > 256 : ![0, 2].includes(color) || length !== layout.channels * 2) throw bad();
      key = bytes.subarray(offset + 8, dataEnd);
    }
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
  return { width, height, pixels, passes, key, color, depth, channels: layout.channels };
}

export function pngInfo(bytes: Buffer) {
  const { width, height } = readPng(bytes);
  return { width, height };
}

type RgbaPng = { width: number; height: number; rgba: Buffer };

// Area sampling in premultiplied alpha keeps the transparent padding from tinting edges.
export function resizeRgba(image: RgbaPng, width: number, height: number) {
  const sx = image.width / width, sy = image.height / height;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const top = y * sy, bottom = Math.min(image.height, (y + 1) * sy);
    for (let x = 0; x < width; x++) {
      const left = x * sx, right = Math.min(image.width, (x + 1) * sx);
      let r = 0, g = 0, b = 0, a = 0;
      for (let i = Math.floor(top); i < bottom; i++) {
        const dy = Math.min(bottom, i + 1) - Math.max(top, i);
        for (let j = Math.floor(left); j < right; j++) {
          const k = (i * image.width + j) * 4;
          const weight = dy * (Math.min(right, j + 1) - Math.max(left, j)) * image.rgba[k + 3];
          a += weight;
          r += weight * image.rgba[k];
          g += weight * image.rgba[k + 1];
          b += weight * image.rgba[k + 2];
        }
      }
      if (!a) continue;
      const out = (y * width + x) * 4;
      rgba[out] = Math.round(r / a);
      rgba[out+1] = Math.round(g / a);
      rgba[out+2] = Math.round(b / a);
      rgba[out+3] = Math.round(a / (sx * sy));
    }
  }
  return { rgba, width, height };
}

// PNG row reconstruction follows the decoder used by AOTA's art tools.
function paeth(left: number, above: number, diagonal: number) {
  const estimate = left + above - diagonal;
  const dl = Math.abs(estimate - left), da = Math.abs(estimate - above), dd = Math.abs(estimate - diagonal);
  return dl <= da && dl <= dd ? left : da <= dd ? above : diagonal;
}

function unfilter(pixels: Buffer, start: number, row: number, step: number, first: boolean) {
  const filter = pixels[start];
  if (!filter) return;
  for (let i = start + 1; i < start + row; i++) {
    const left = i > start + step ? pixels[i - step] : 0;
    const above = first ? 0 : pixels[i - row];
    const diagonal = !first && i > start + step ? pixels[i - row - step] : 0;
    switch (filter) {
      case 1: pixels[i] += left; break;
      case 2: pixels[i] += above; break;
      case 3: pixels[i] += (left + above) >> 1; break;
      case 4: pixels[i] += paeth(left, above, diagonal); break;
    }
  }
}

export function pngHasTransparency(bytes: Buffer) {
  const { pixels, passes, key, color, depth, channels } = readPng(bytes);
  if (!key && color !== 4 && color !== 6) return false;
  const step = Math.ceil(depth * channels / 8);
  const max = (1 << depth) - 1;
  let offset = 0;
  for (const { count, columns, row } of passes) {
    for (let y = 0; y < count; y++, offset += row) {
      unfilter(pixels, offset, row, step, y === 0);
      const start = offset + 1;
      for (let x = 0; x < columns; x++) {
        const pos = start + x * step;
        if (!key) {
          const end = pos + step;
          if (pixels[end - 1] !== 255 || depth === 16 && pixels[end - 2] !== 255) return true;
        } else if (color === 3 || depth < 8) {
          const bit = x * depth;
          const sample = (pixels[start + (bit >> 3)] >> (8 - depth - bit % 8)) & max;
          if (color === 3 ? key[sample] < 255 : key.readUInt16BE() === sample) return true;
        } else {
          let c = 0;
          while (c < channels && pixels.readUIntBE(pos + c * depth / 8, depth / 8) === key.readUInt16BE(c * 2)) c++;
          if (c === channels) return true;
        }
      }
    }
  }
  return false;
}

export function readRgbaPng(bytes: Buffer): RgbaPng | undefined {
  if (bytes[24] !== 8 || bytes[25] !== 6 || bytes[28] !== 0) return;
  const { width, height, pixels } = readPng(bytes);
  const stride = width * 4;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const source = y * (stride + 1);
    unfilter(pixels, source, stride + 1, 4, y === 0);
    pixels.copy(rgba, y * stride, source + 1, source + 1 + stride);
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

function rgbaPngHeader(width: number, height: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return header;
}

function compressedRgbaRows({ width, height, rgba }: RgbaPng) {
  const stride = width * 4;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return deflateSync(rows);
}

export function writeRgbaPng(image: RgbaPng) {
  return Buffer.concat([pngSignature, pngChunk("IHDR", rgbaPngHeader(image.width, image.height)),
    pngChunk("IDAT", compressedRgbaRows(image)), pngChunk("IEND", Buffer.alloc(0))]);
}

// Full-canvas APNG frames follow the encoding used by AOTA's video tool.
export function writeRgbaApng(frames: readonly RgbaPng[], durationsMs: readonly number[], loop: boolean) {
  if (!frames.length || frames.length !== durationsMs.length) throw new Error("APNG_FRAME_COUNT");
  const { width, height } = frames[0];
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(frames.length, 0);
  animation.writeUInt32BE(loop ? 0 : 1, 4);
  const chunks = [pngSignature, pngChunk("IHDR", rgbaPngHeader(width, height)), pngChunk("acTL", animation)];
  let sequence = 0;
  for (const [index, frame] of frames.entries()) {
    if (frame.width !== width || frame.height !== height || frame.rgba.length !== width * height * 4) {
      throw new Error("APNG_FRAME_SIZE");
    }
    const delay = durationsMs[index];
    if (!Number.isInteger(delay) || delay < 1 || delay > 65535) throw new Error("APNG_FRAME_DELAY");
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence++, 0);
    control.writeUInt32BE(width, 4);
    control.writeUInt32BE(height, 8);
    control.writeUInt16BE(delay, 20);
    control.writeUInt16BE(1000, 22);
    chunks.push(pngChunk("fcTL", control));
    // The full canvas replaces the prior frame, including transparent pixels.
    const compressed = compressedRgbaRows(frame);
    if (index === 0) {
      chunks.push(pngChunk("IDAT", compressed));
    } else {
      const frameSequence = Buffer.alloc(4);
      frameSequence.writeUInt32BE(sequence++);
      chunks.push(pngChunk("fdAT", Buffer.concat([frameSequence, compressed])));
    }
  }
  chunks.push(pngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

export const conversionFailed = () => new Error(
  "IMAGE_CONVERSION_FAILED: Unfake could not convert the source to a still PNG. Provide a valid PNG or another supported still image.");

export async function preparePng(path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const source = await stat(path);
  if (!source.isFile() || source.size > imageLimit)
    throw new Error("IMAGE_SOURCE_INVALID: Select a readable image file up to 64 MiB.");
  return preparePngBytes(await readFile(path, { signal }), signal);
}

export async function preparePngBytes(input: Buffer, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (input.length > imageLimit) throw new Error("IMAGE_SOURCE_INVALID: Select a readable image file up to 64 MiB.");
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
