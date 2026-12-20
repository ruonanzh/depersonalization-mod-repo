import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";

const [filename, streamingAssets, ...candidates] = process.argv.slice(2);
const file = filename && resolve(filename);
if (!file || !file.endsWith(".txt") || basename(dirname(file)) !== "Item" || basename(dirname(dirname(file))) !== "Game") {
  console.error("Usage: node tools/list-item-fields.mjs <Game/Item/record.txt> [StreamingAssets] [icon-key ...]");
  process.exit(1);
}

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { itemDefinitions } = await import("../.pi/lib/apply-item-fields.ts");
const { resolveFieldTexture } = await import("../.pi/lib/editor-assets.ts");
hooks.deregister();

const data = itemDefinitions(await readFile(file, "utf8"));
const config = dirname(dirname(dirname(file)));
const project = resolve(config, "../../..");
const game = streamingAssets && resolve(streamingAssets);
const selected = data.fields.find(row => row.field.endsWith(".icon"))?.value;
const requested = [...new Set([selected, ...candidates].filter(Boolean))];
const icons = await Promise.all(requested.map(async key => {
  const icon = await resolveFieldTexture(project, config, data.iconType, key, game);
  return { type: data.iconType, key, ...(icon ?? { source: null, previewFile: null }) };
}));
await fillEditorTexturePreviews(game, icons);
console.log(JSON.stringify({ ...data, icons: icons.map(({ type, ...icon }) => icon) }, null, 2));
