import { readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, join, resolve } from "node:path";

const file = process.argv[2] && resolve(process.argv[2]);
if (!file || basename(file) !== "ModuleForm.txt" || basename(dirname(dirname(file))) !== "GameModules") {
  console.error("Usage: node tools/list-module-fields.mjs <GameModules/.../ModuleForm.txt>");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { moduleDefinitions, settlementActions } = await import("../.pi/lib/apply-module-fields.ts");
  const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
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
  const { fields, ...result } = moduleDefinitions(form, basename(dirname(file)), settlements);
  console.log(JSON.stringify({ ...result, fields: [...fields.values()].map(({ field, text }) => ({ field, text })), unreadableRooms }, null, 2));
}
