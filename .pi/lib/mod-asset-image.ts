import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { crc32, inflateSync } from "node:zlib";

const run = promisify(execFile);
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const imageLimit = 64 * 1024 * 1024;
const layouts: Record<number, { channels: number; depths: number[] }> = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] }, 2: { channels: 3, depths: [8, 16] },
  3: { channels: 1, depths: [1, 2, 4, 8] }, 4: { channels: 2, depths: [8, 16] },
  6: { channels: 4, depths: [8, 16] },
};
const adam7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
  [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

export function pngInfo(bytes: Buffer) {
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
  return { width, height };
}

const convert = `
from PIL import Image, ImageOps
import sys
with Image.open(sys.argv[1]) as im:
    if getattr(im, 'n_frames', 1) != 1:
        raise ValueError('Choose a still image.')
    im = ImageOps.exif_transpose(im)
    im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB').save(sys.stdout.buffer, 'PNG')
`;

export async function preparePng(path: string, signal?: AbortSignal) {
  const source = await stat(path);
  if (!source.isFile() || source.size > imageLimit)
    throw new Error("IMAGE_SOURCE_INVALID: Select a readable image file up to 64 MiB.");
  let bytes = await readFile(path);
  let converted = false;
  if (!bytes.subarray(0, 8).equals(pngSignature)) {
    for (const command of process.platform === "win32" ? ["py", "python"] : ["python3", "python"]) {
      try {
        bytes = (await run(command, ["-c", convert, path], { encoding: "buffer", windowsHide: true, signal, maxBuffer: imageLimit })).stdout;
        converted = true;
        break;
      } catch {
        signal?.throwIfAborted();
      }
    }
    if (!converted)
      throw new Error("IMAGE_CONVERSION_FAILED: The source could not be decoded as a still image. Provide a valid PNG or use Python with Pillow to convert it.");
  }
  return { bytes, ...pngInfo(bytes), converted };
}
