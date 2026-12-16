import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { roleModelData } from "../.pi/lib/role-model.ts";
import { cachePng } from "./asset-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";
import { sceneSprite } from "./scene-sprite-references.ts";
import { tableFiles } from "./shipped-configs.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { planStaticAsset } = await import("../.pi/lib/static-asset-generation.ts");
const { applyWrites } = await import("../.pi/lib/copy-room.ts");
hooks.deregister();

const invalid = () => new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");
const missing = () => new Error("IDLE_REFERENCE_MISSING: Choose an original RoleModel with a readable idle first frame.");

export function renderReference(bytes, geometry, requested, model) {
  const image = readRgbaPng(bytes);
  const { width, height, rectWidth, rectHeight } = geometry;
  const left = Math.round(geometry.offsetX);
  const top = rectHeight - height - Math.round(geometry.offsetY);
  if (!image || image.width !== width || image.height !== height ||
    ![rectWidth, rectHeight, left, top].every(Number.isSafeInteger) ||
    left < 0 || top < 0 || left + width > rectWidth || top + height > rectHeight) throw invalid();

  const investigator = /^Model_Custom_00[0-7]$/.test(model);
  const size = requested ?? (investigator ? "48x64" : rectWidth + "x" + rectHeight);
  const { factor, source, output } = planStaticAsset("general", size, "transparent");
  // Unity's textureRectOffset starts at the bottom left. Fit the full rect,
  // including the transparent margins, without stretching on a different canvas.
  // Some investigators use a tight sprite rect. Preserve their relative heights.
  const native = investigator && output.width === 48 && output.height === 64;
  const scale = native ? 1 : Math.min(output.width / rectWidth, output.height / rectHeight);
  if (native && (rectWidth > output.width || rectHeight > output.height)) throw invalid();
  const x0 = (output.width - rectWidth * scale) / 2;
  const y0 = output.height - rectHeight * scale;
  const rgba = Buffer.alloc(source.width * source.height * 4);
  for (let y = 0; y < source.height; y++) {
    const sy = Math.floor((Math.floor(y / factor) + 0.5 - y0) / scale) - top;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < source.width; x++) {
      const sx = Math.floor((Math.floor(x / factor) + 0.5 - x0) / scale) - left;
      if (sx < 0 || sx >= width) continue;
      const color = image.rgba.readUInt32BE((sy * width + sx) * 4);
      rgba.writeUInt32BE(color, (y * source.width + x) * 4);
    }
  }
  return { bytes: writeRgbaPng({ ...source, rgba }), size, factor };
}

export async function prepareReference(assets, model, requested) {
  const files = tableFiles(join(assets, "Game", "RoleModel"));
  const exact = join(assets, "Game", "RoleModel", model + ".txt");
  files.sort((a, b) => Number(b === exact) - Number(a === exact));
  for (const file of files) {
    const record = roleModelData(parseEs3(readFileSync(file, "utf8"))?.Data);
    if (!record || record.ModelName !== model) continue;
    const first = record.AnimationList?.find(a => a.Key === "idle")?.SpriteDatas?.[0];
    const scene = sceneSprite(first?.AnimSprite, first?.Sprite?._ES3Ref);
    if (!scene.resourceKey && !scene.spriteRef) throw missing();
    const target = { preview: null };
    await fillGamePreviews(assets, [{ key: scene.resourceKey || "", scene, target }], [], true);
    if (!target.preview?.image || !target.geometry) throw missing();
    const { bytes, size, factor } = renderReference(readFileSync(target.preview.image), target.geometry, requested, model);
    return { model, frame: scene.resourceKey || scene.spriteRef, size, factor, gameReference: cachePng(bytes) };
  }
  throw missing();
}

function generatedPreview(input, cwd) {
  const file = resolve(cwd, input);
  const name = relative(cwd, file).split(sep).join("/");
  if (!/^your_mods\/[^/]+\/\.preview\/asset-generated-[0-9a-f-]+\.png$/i.test(name) ||
    relative(realpathSync(cwd), realpathSync(file)) !== relative(cwd, file)) {
    throw new Error("IDLE_PREVIEW_INVALID: Use the generated PNG preview in your mod's .preview folder.");
  }
  const image = readRgbaPng(readFileSync(file));
  if (!image) throw invalid();
  return { file, name, image };
}

function bottomGap({ width, height, rgba }) {
  let bottom = width * height - 1;
  while (bottom >= 0 && !rgba[bottom * 4 + 3]) bottom--;
  if (bottom < 0) throw invalid();
  return height - 1 - Math.floor(bottom / width);
}

function expandedFrame(image, k, offsetY) {
  const width = 128 * k, height = 96 * k;
  const left = (width - image.width) / 2;
  const top = height - image.height + offsetY;
  const rgba = Buffer.alloc(width * height * 4);
  const stride = image.width * 4;
  for (let y = 0; y < image.height - offsetY; y++) {
    image.rgba.copy(rgba, ((top + y) * width + left) * 4, y * stride, (y + 1) * stride);
  }
  return writeRgbaPng({ width, height, rgba });
}

export async function expandPreview(input, cwd = process.cwd()) {
  const { file, name, image } = generatedPreview(input, cwd);
  const raw = file.replace(/\.png$/i, ".raw.png");
  const { source, output, factor } = planStaticAsset("general", "48x64", "transparent");
  const pairError = () => new Error("IDLE_PAIR_INVALID: Use a 48x64 generated PNG and its matching original .raw.png in the same preview folder.");
  if (image.width !== output.width || image.height !== output.height ||
    !lstatSync(raw, { throwIfNoEntry: false })?.isFile()) throw pairError();
  const original = readRgbaPng(readFileSync(raw));
  if (!original || original.width !== source.width || original.height !== source.height) throw pairError();

  // Unfake can round the shoe edge. Measure each source to avoid clipping subpixel detail.
  const offsetY = bottomGap(image);
  const rawOffsetY = bottomGap(original);
  const stem = join(dirname(file), "asset-expanded-" + randomUUID());
  const frame = stem + ".png", hires = stem + ".hires.png";
  await applyWrites([
    { file: frame, bytes: expandedFrame(image, 1, offsetY) },
    { file: hires, bytes: expandedFrame(original, factor, rawOffsetY) },
  ]);
  const portable = path => relative(cwd, path).split(sep).join("/");
  return { previewPath: portable(frame), firstFramePath: portable(hires), rawPath: portable(raw),
    unfakePath: name, factor, offsetY, rawOffsetY };
}

export function groundPreview(input, cwd = process.cwd()) {
  const { file, name, image } = generatedPreview(input, cwd);
  const { width, height, rgba } = image;
  const offsetY = bottomGap(image);
  if (!offsetY) return { previewPath: name, offsetY };
  const out = join(dirname(file), "asset-grounded-" + randomUUID() + ".png");
  const shifted = Buffer.alloc(rgba.length);
  rgba.copy(shifted, offsetY * width * 4);
  writeFileSync(out, writeRgbaPng({ width, height, rgba: shifted }), { flag: "wx" });
  return { previewPath: relative(cwd, out).split(sep).join("/"), offsetY };
}

if (import.meta.main) {
  const [action, ...args] = process.argv.slice(2);
  try {
    if (action === "reference" && [2, 3].includes(args.length)) console.log(JSON.stringify(await prepareReference(...args)));
    else if (action === "ground" && args.length === 1) console.log(JSON.stringify(groundPreview(args[0])));
    else if (action === "expand" && args.length === 1) console.log(JSON.stringify(await expandPreview(args[0])));
    else throw new Error("Usage: node tools/idle-frame.mjs reference <StreamingAssets> <ModelName> [WIDTHxHEIGHT] | ground <previewPath> | expand <previewPath>");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
