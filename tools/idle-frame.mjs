import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { readRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { bottomGap, groundedFrame, videoFrame } from "../.pi/lib/idle-frame.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { planStaticAsset } = await import("../.pi/lib/static-asset-generation.ts");
const { applyWrites } = await import("../.pi/lib/copy-room.ts");
export const { renderReference, prepareReference } = await import("../.pi/lib/idle-reference.ts");
hooks.deregister();

const invalid = () => new Error("IDLE_FRAME_INVALID: Check the sprite bounds and PNG format.");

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
  const video = videoFrame(original, false, factor);
  const stem = join(dirname(file), "asset-expanded-" + randomUUID());
  const frame = stem + ".png", hires = stem + ".hires.png";
  await applyWrites([
    { file: frame, bytes: groundedFrame(image, offsetY, 1) },
    { file: hires, bytes: video.hires },
  ]);
  const portable = path => relative(cwd, path).split(sep).join("/");
  return { previewPath: portable(frame), firstFramePath: portable(hires), rawPath: portable(raw),
    unfakePath: name, factor, offsetY, rawOffsetY: video.rawOffsetY, chromaKey: video.chromaKey };
}

export function groundPreview(input, cwd = process.cwd()) {
  const { file, name, image } = generatedPreview(input, cwd);
  const offsetY = bottomGap(image);
  if (!offsetY) return { previewPath: name, offsetY };
  const out = join(dirname(file), "asset-grounded-" + randomUUID() + ".png");
  writeFileSync(out, groundedFrame(image, offsetY), { flag: "wx" });
  return { previewPath: relative(cwd, out).split(sep).join("/"), offsetY };
}

if (import.meta.main) {
  const [action, ...args] = process.argv.slice(2);
  try {
    if (action === "reference" && [2, 3].includes(args.length)) {
      const { model, frame, size, factor, gameReference } = await prepareReference(...args);
      console.log(JSON.stringify({ model, frame, size, factor, gameReference }));
    }
    else if (action === "ground" && args.length === 1) console.log(JSON.stringify(groundPreview(args[0])));
    else if (action === "expand" && args.length === 1) console.log(JSON.stringify(await expandPreview(args[0])));
    else throw new Error("Usage: node tools/idle-frame.mjs reference <StreamingAssets> <ModelName> [WIDTHxHEIGHT] | ground <previewPath> | expand <previewPath>");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
