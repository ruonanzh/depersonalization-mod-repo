import { conversionFailed, imageLimit, pngInfo, pngHasTransparency, readRgbaPng, writeRgbaPng, type preparePng } from "./mod-asset-image.ts";
import { planStaticAsset, type StaticAssetType } from "./static-asset-plan.ts";
import { findUnfake, runUnfake } from "./static-asset-unfake.ts";

type Prepared = Awaited<ReturnType<typeof preparePng>>;

async function decode(input: Prepared, factor: number, signal?: AbortSignal, fractional = false) {
  const direct = factor === 1 && readRgbaPng(input.bytes);
  if (direct) return direct;
  // Normalize indexed, interlaced and other PNG layouts at scale 1.
  const command = await findUnfake();
  try {
    const bytes = await runUnfake(command, input.bytes, { factor, maxOutputBytes: imageLimit }, signal);
    const pixels = readRgbaPng(bytes);
    if (pixels && (fractional || (pixels.width * factor === input.width && pixels.height * factor === input.height))) return pixels;
  } catch {
    signal?.throwIfAborted();
  }
  throw conversionFailed();
}

function transparent(rgba: Buffer) {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return true;
  return false;
}

export async function fitAssetPng(input: Prepared, assetType: StaticAssetType | undefined, signal?: AbortSignal) {
  signal?.throwIfAborted();
  return fit(input, assetType && assetType !== "general" ? planStaticAsset(assetType).output : input, signal);
}

type Preview = { width: number; height: number; pixelate: boolean; image: string };

export async function previewPicture({ params }: { params: Preview }) {
  const { width, height, image, pixelate } = params;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) || width * height * 4 + height > imageLimit * 4)
    throw Error("INVALID_CANVAS");
  const bytes = Buffer.from(image, "base64");
  if (bytes.length > imageLimit) throw Error("PNG_TOO_LARGE");
  const result = await fit({bytes, ...pngInfo(bytes), converted: false}, params, undefined, pixelate);
  if (result.bytes.length > imageLimit) throw Error("PNG_TOO_LARGE");
  return result.bytes.toString("base64");
}

async function fit(input: Prepared, {width, height}: {width:number; height:number}, signal?: AbortSignal, pixelate?: boolean) {
  const originalSize = input.width + "x" + input.height;
  const resized = width !== input.width || height !== input.height;
  if (!resized && !pixelate) return { ...input, originalSize, resized, hasTransparency: pngHasTransparency(input.bytes) };
  const ratio = Math.max(1, input.width / width, input.height / height);
  // Keep the existing import behavior. The editor can explicitly choose Unfake's fractional grid.
  const factor = pixelate === undefined
    ? (Number.isInteger(ratio) && input.width % ratio === 0 && input.height % ratio === 0 ? ratio : 1)
    : pixelate ? Math.min(ratio > 1 ? ratio : 2, input.width, input.height) : 1;
  const source = await decode(input, factor, signal, pixelate);

  const w = Math.max(1, Math.round(input.width / ratio));
  const h = Math.max(1, Math.round(input.height / ratio));
  const rgba = nearest(source, width, height, w, h);
  const bytes = writeRgbaPng({ width, height, rgba });
  return { ...input, bytes, width, height, originalSize, resized, hasTransparency: transparent(rgba) };
}

export function nearest(source: Awaited<ReturnType<typeof decode>>, width: number, height: number, w = width, h = height) {
  const rgba = Buffer.alloc(width * height * 4);
  copyNearest(source, rgba, width, height, w, h);
  return rgba;
}

// Shared by PNG imports and the frame editor's ImageData preview.
export function copyNearest(
  source: {width: number; height: number; rgba: Uint8Array | Uint8ClampedArray},
  rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, w = width, h = height,
) {
  const src = new DataView(source.rgba.buffer, source.rgba.byteOffset, source.rgba.byteLength);
  const dst = new DataView(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const left = Math.floor((width - w) / 2), top = Math.floor((height - h) / 2);
  // Sample pixel centers like static-icon-framing, without trimming the original margins.
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y + 0.5) * source.height / h);
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x + 0.5) * source.width / w);
      const pixel = src.getUint32((sy * source.width + sx) * 4);
      dst.setUint32(((top + y) * width + left + x) * 4, pixel);
    }
  }
}

// Keep the input pixel grid intact. This does not change the output canvas.
export async function fitReference(input: Prepared, signal?: AbortSignal, requestedScale = 1) {
  const minimum = Math.ceil(16 / Math.min(input.width, input.height));
  // Limit enlargement only. Never shrink a supplied image to meet this budget.
  const maximum = Math.floor(Math.sqrt(2_000_000 / (input.width * input.height)));
  const factor = Math.max(minimum, Math.min(requestedScale, maximum));
  if (factor <= 1) return input.bytes;
  const width = input.width * factor, height = input.height * factor;
  if (width * height * 4 + height > imageLimit * 4) throw conversionFailed();
  const source = await decode(input, 1, signal);
  return writeRgbaPng({ width, height, rgba: nearest(source, width, height) });
}
