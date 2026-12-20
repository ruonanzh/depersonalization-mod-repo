import { readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";

const [filename, ...keys] = process.argv.slice(2);
const file = filename && resolve(filename);
const gameFlag = keys.indexOf("--game");
const gameArg = gameFlag === -1 ? null : keys.splice(gameFlag, 2)[1];
if (!file || basename(file) !== "ModuleForm.txt" || basename(dirname(dirname(file))) !== "GameModules" ||
    gameArg === undefined || gameArg === "--game" || keys.includes("--game")) {
  console.error("Usage: node tools/list-module-fields.mjs <GameModules/.../ModuleForm.txt> [--game <StreamingAssets>] [cover-key ...]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { moduleDefinitions, resolveModuleCover, settlementActions } = await import("../.pi/lib/apply-module-fields.ts");
  const { readAssetConfig, resolveFieldTexture } = await import("../.pi/lib/editor-assets.ts");
  hooks.deregister();
  const form = await readAssetConfig(file);
  if (!form) throw new Error("MODULE_FORM_NOT_FOUND: Cannot read the module form.");
  const path = join(dirname(file), "Room");
  const list = await readdir(path, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const settlements = [], unreadableRooms = [];
  for (const entry of list) {
    if (!entry.isFile() || !entry.name.endsWith(".txt")) continue;
    const room = await readAssetConfig(join(path, entry.name));
    if (!room?.Room?.value?.RoomKey) { unreadableRooms.push(entry.name); continue; }
    settlements.push(...settlementActions(room, `Room/${entry.name}`));
  }
  const { cover, fields, ...result } = moduleDefinitions(form, basename(dirname(file)), settlements);
  const config = resolve(dirname(file), "../..");
  const project = resolve(config, "../../..");
  const game = gameArg ? resolve(gameArg) : undefined;
  const candidates = [...new Set([cover.key, ...keys].filter(Boolean))];
  const images = await Promise.all(candidates.map(async key => {
    const image = config === game
      ? await resolveFieldTexture(project, config, cover.type, key, game)
      : await resolveModuleCover(project, cover.type, key, game);
    return { key, type: cover.type, ...(image ?? { source: null, previewFile: null }) };
  }));
  await fillEditorTexturePreviews(game, images);
  console.log(JSON.stringify({ ...result, cover: { ...cover,
    current: images.find(image => image.key === cover.key) ?? null,
    options: images.filter(image => image.source !== null),
    unavailable: images.filter(image => image.source === null).map(image => image.key),
  }, fields: [...fields.values()].map(({ field, text }) => ({ field, text })), unreadableRooms }, null, 2));
}
