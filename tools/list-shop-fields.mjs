import { readFile, readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, join, resolve } from "node:path";

const [filename, requested] = process.argv.slice(2);
const file = filename && resolve(filename);
if (!file || basename(file) !== "ModuleForm.txt" || basename(dirname(dirname(file))) !== "GameModules") {
  console.error("Usage: node tools/list-shop-fields.mjs <GameModules/.../ModuleForm.txt> [shop-key]");
  process.exit(1);
}
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { shopDefinitions } = await import("../.pi/lib/apply-shop-fields.ts");
const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
const { visitRecords } = await import("../.pi/lib/native-references.ts");
hooks.deregister();

const { moduleKey, shops } = shopDefinitions(await readFile(file, "utf8"), basename(dirname(file)));
const selected = requested === undefined ? shops : shops.filter(shop => shop.key === requested);
if (requested !== undefined && !selected.length) throw new Error(`SHOP_NOT_FOUND: ${requested}.`);
const entrances = new Map(selected.map(shop => [shop.key, []]));
const roomDir = join(dirname(file), "Room");
const rooms = await readdir(roomDir, { withFileTypes: true }).catch(error => {
  if (error.code === "ENOENT") return [];
  throw error;
});
const unreadableRooms = [];
for (const item of rooms) {
  if (!item.isFile() || !item.name.endsWith(".txt")) continue;
  const room = await readAssetConfig(join(roomDir, item.name));
  const roomKey = room?.Room?.value?.RoomKey;
  if (typeof roomKey !== "string") { unreadableRooms.push(item.name); continue; }
  visitRecords(room.Design?.value, "Design.value", (row, path) => {
    if (typeof row.__type !== "string" || row.__type.split(",")[0] !== "GamePlayEvent.EnterShopOption") return;
    const matches = entrances.get(row.OpenKey);
    if (matches) matches.push({ roomKey, name: room.Room.value.Localization_RoomName?.InputText ?? roomKey, file: `Room/${item.name}`, path });
  });
}
console.log(JSON.stringify({ moduleKey, shops: selected.map(shop => ({ ...shop, entrances: entrances.get(shop.key) })), unreadableRooms }, null, 2));
