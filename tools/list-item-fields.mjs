import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { fillGamePreviews } from "./game-sprites.ts";

const [filename, streamingAssets, ...candidates] = process.argv.slice(2);
const file = filename && resolve(filename);
if (!file || !file.endsWith(".txt") || basename(dirname(file)) !== "Item" || basename(dirname(dirname(file))) !== "Game") {
  console.error("Usage: node tools/list-item-fields.mjs <Game/Item/record.txt> [StreamingAssets] [icon-key ...]");
  process.exit(1);
}

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { itemDefinitions, resolveItemIcon } = await import("../.pi/lib/apply-item-fields.ts");
hooks.deregister();

const data = itemDefinitions(await readFile(file, "utf8"));
const config = dirname(dirname(dirname(file)));
const project = resolve(config, "../../..");
const game = streamingAssets && resolve(streamingAssets);
const selected = data.fields.find(row => row.field.endsWith(".icon"))?.value;
const requested = [...new Set([selected, ...candidates].filter(Boolean))];
const icons = await Promise.all(requested.map(async key => {
  const icon = await resolveItemIcon(project, data.iconType, key, game);
  return { key, ...(icon ?? { source: null, previewFile: null }) };
}));
const gameIcons = icons.filter(icon => icon.source === "game").map(icon => ({
  key: icon.key,
  scene: { resourceType: data.iconType, resourceKey: icon.key },
  target: { preview: null },
  icon,
}));
if (gameIcons.length) {
  await fillGamePreviews(game, gameIcons, [], true);
  for (const { icon, target } of gameIcons) icon.previewFile = target.preview?.image ?? null;
}
console.log(JSON.stringify({ ...data, icons }, null, 2));
