// Unfake chooses its decoder by extension. Identify the bytes before naming the
// temporary file, and reject animations instead of silently picking a frame.
export type StillImage = { format: "jpg" | "webp" | "gif" | "bmp" | "tiff"; orientation: number };

function tiffInfo(data: Buffer) {
  const little = data.toString("latin1", 0, 2) === "II";
  const u16 = (n: number) => little ? data.readUInt16LE(n) : data.readUInt16BE(n);
  const u32 = (n: number) => little ? data.readUInt32LE(n) : data.readUInt32BE(n);
  if (data.length < 8 || (!little && data.toString("latin1", 0, 2) !== "MM") || u16(2) !== 42) return;
  const first = u32(4);
  if (first < 8 || first + 2 > data.length) return;
  const end = first + 2 + 12 * u16(first);
  if (end + 4 > data.length) return;
  let orientation = 1;
  for (let i = first + 2; i < end; i += 12) {
    if (u16(i) !== 0x112 || u16(i + 2) !== 3 || u32(i + 4) !== 1) continue;
    const value = u16(i + 8);
    if (value >= 1 && value <= 8) orientation = value;
    break;
  }
  return { orientation, multiple: u32(end) !== 0 };
}

function exifOrientation(data: Buffer) {
  const start = data.toString("latin1", 0, 6) === "Exif\0\0" ? 6 : 0;
  return tiffInfo(data.subarray(start))?.orientation ?? 1;
}

function jpegOrientation(data: Buffer) {
  for (let i = 2; i + 4 <= data.length && data[i] === 0xff;) {
    while (data[i] === 0xff) i++;
    const marker = data[i++];
    if (marker === 0xda || marker === 0xd9 || i + 2 > data.length) break;
    const length = data.readUInt16BE(i);
    if (length < 2 || i + length > data.length) break;
    if (marker === 0xe1 && data.toString("latin1", i + 2, i + 8) === "Exif\0\0")
      return exifOrientation(data.subarray(i + 2, i + length));
    i += length;
  }
  return 1;
}

function singleFrameGif(data: Buffer) {
  const paletteBytes = (flags: number) => flags & 0x80 ? 3 * (2 << (flags & 7)) : 0;
  let seen = false, i = 13 + paletteBytes(data[10]);
  while (i < data.length) {
    const block = data[i++];
    if (block === 0x3b) return seen;
    if (block === 0x2c) {
      if (seen || i + 10 > data.length) return false;
      seen = true;
      i += 9 + paletteBytes(data[i + 8]) + 1; // descriptor, local palette, LZW code size
    } else if (block === 0x21) {
      i++; // extension label
    } else return false;
    while (i < data.length && data[i]) i += 1 + data[i];
    i++;
  }
  return false;
}

export function identifyStillImage(data: Buffer): StillImage | undefined {
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return { format: "jpg", orientation: jpegOrientation(data) };
  const tag = data.toString("latin1", 0, 4);
  if (tag === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    let orientation = 1;
    for (let i = 12; i + 8 <= data.length;) {
      const kind = data.toString("latin1", i, i + 4);
      const size = data.readUInt32LE(i + 4);
      if (i + 8 + size > data.length) return;
      if (kind === "ANIM" || kind === "ANMF" || (kind === "VP8X" && (data[i + 8] & 2))) return;
      if (kind === "EXIF") orientation = exifOrientation(data.subarray(i + 8, i + 8 + size));
      i += 8 + size + (size & 1);
    }
    return { format: "webp", orientation };
  }
  if (tag === "GIF8" && singleFrameGif(data)) return { format: "gif", orientation: 1 };
  if (tag.startsWith("BM")) return { format: "bmp", orientation: 1 };
  const tiff = tiffInfo(data);
  if (tiff && !tiff.multiple) return { format: "tiff", orientation: tiff.orientation };
}

// EXIF orientations 5–8 exchange the axes. Move entire RGBA pixels without resampling.
export function orientPixels(image: { width: number; height: number; rgba: Buffer }, orientation: number) {
  const { width: w, height: h, rgba: src } = image;
  const swap = orientation >= 5;
  const width = swap ? h : w, height = swap ? w : h;
  const flipX = [2, 3, 6, 7].includes(orientation);
  const flipY = [3, 4, 7, 8].includes(orientation);
  const rgba = Buffer.alloc(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = swap ? y : x, v = swap ? x : y;
      const dx = flipX ? width - 1 - u : u;
      const dy = flipY ? height - 1 - v : v;
      rgba.writeUInt32LE(src.readUInt32LE((y * w + x) * 4), (dy * width + dx) * 4);
    }
  }
  return { width, height, rgba };
}
