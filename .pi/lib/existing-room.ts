import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { readAssetConfig } from "./editor-assets";
import { isSafeSegment } from "./native-project";
import { editorTransliterates } from "./pinyin";
import { object } from "./room-design";

// Editing an existing room does not require predicting how the game names
// new files. Resolve Chinese registrations once per module, within its Room folder.
export function existingRoomFile(moduleDir: string, relative: string, moduleKey: unknown, allowed?: Set<string>) {
  let index: Promise<Map<string, string | undefined>> | undefined;
  async function scan() {
    const result = new Map<string, string | undefined>();
    const dir = join(moduleDir, "Room");
    if (!(await lstat(dir).catch(error => {
      if (error.code !== "ENOENT") throw error;
    }))?.isDirectory()) return result;
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".txt") || !isSafeSegment(entry.name) ||
          (allowed && !allowed.has(relative + "/Room/" + entry.name))) continue;
      const data = await readAssetConfig(join(dir, entry.name));
      const room = object(object(data?.Room)?.value);
      const key = room?.RoomKey;
      if (typeof key !== "string" || (room?.ModuleKey && room.ModuleKey !== moduleKey)) continue;
      result.set(key, result.has(key) ? undefined : entry.name);
    }
    return result;
  }
  return async (key: string) => {
    if (!isSafeSegment(key)) return;
    if (editorTransliterates(key)) return (await (index ??= scan())).get(key);
    const filename = key + ".txt";
    if (!allowed || allowed.has(relative + "/Room/" + filename)) return filename;
  };
}
