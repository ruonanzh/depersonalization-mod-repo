import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, relative, resolve } from "node:path";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";

const [filename, streamingAssets, ...candidates] = process.argv.slice(2);
const file = filename && resolve(filename);
if (!file || !file.endsWith(".txt") || basename(dirname(file)) !== "Magic" || basename(dirname(dirname(file))) !== "Game") {
  console.error("Usage: node tools/list-magic-fields.mjs <Game/Magic/record.txt> [StreamingAssets] [icon-key ...]");
  process.exit(1);
}

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { magicDefinitions } = await import("../.pi/lib/apply-magic-fields.ts");
const { registeredResource, resolveEditorTexture } = await import("../.pi/lib/editor-assets.ts");
hooks.deregister();

const data = magicDefinitions(await readFile(file, "utf8"));
const config = dirname(dirname(dirname(file)));
const project = resolve(config, "../../..");
const game = streamingAssets && resolve(streamingAssets);
const baseRecord = game && relative(game, config) === "";
const selected = data.fields.find(row => row.field.endsWith(".icon"))?.value;
const keys = [...new Set([selected, ...candidates].filter(Boolean))];
const icons = data.iconType === undefined ? [] : await Promise.all(keys.map(async key => {
  const request = { type: data.iconType, key, source: null, previewFile: null };
  if (baseRecord) {
    if (await registeredResource([game], data.iconType, key)) request.source = "game";
    return request;
  }
  return { ...request, ...await resolveEditorTexture(project, config, data.iconType, key, game) };
}));
await fillEditorTexturePreviews(game, icons);
console.log(JSON.stringify({ ...data, icons: icons.map(({ type, ...icon }) => icon) }, null, 2));
