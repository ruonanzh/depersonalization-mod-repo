import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { maxDetailBytes, readLargeRoomSection } from "./room-search-index.ts";
import { officialFiles } from "../.pi/lib/game-config-files.ts";

function readRecord(file: string, key: string): Record<string, any> | undefined {
  return recordValue(parseCompatibleEs3(readFileSync(file, "utf8")), key);
}

function recordValue(data: Record<string, unknown> | undefined, key: string) {
  return (data?.[key] as { value?: Record<string, any> })?.value;
}

function records(directory: string) {
  return existsSync(directory) ? readdirSync(directory, { withFileTypes: true }) : [];
}

function recordFiles(directory: string, key: string) {
  const files = officialFiles(directory).filter(file => /[._]txt$/i.test(file));
  return files.sort((a, b) => Number(basename(b) === key + ".txt") - Number(basename(a) === key + ".txt"));
}

// The editor transliterates some filenames. Resolve the saved keys in the ES3 records.
export function findRecord(directory: string, section: "Room" | "Data", field: string, key: string) {
  return findInFiles(recordFiles(directory, key), section, field, key);
}

async function loadRecord(file: string, section: "Room" | "Data") {
  const summaryOnly = statSync(file).size > maxDetailBytes;
  const value = summaryOnly
    ? recordValue(await readLargeRoomSection(file, section), section)
    : readRecord(file, section);
  if (value) return { file, value, summaryOnly };
}

async function findInFiles(files: string[], section: "Room" | "Data", field: string, key: string) {
  for (const file of files) {
    const record = await loadRecord(file, section);
    if (record && record.value[field] === key) return record;
  }
}

export type TemplateHint = { key: string; file: string; stamp: string };

export async function findSceneTemplate(roots: string[], key: string, hint?: TemplateHint) {
  const files = roots.flatMap(root => recordFiles(join(root, "Game", "SceneTemplate"), key));
  // As in roomIndex, check file metadata rather than parsing every ES3 document.
  // Only earlier candidates can override the match. Always reread the match itself.
  function stamp(file: string) {
    const hash = createHash("sha256");
    for (const path of files) {
      if (path === file) break;
      const { size, mtimeMs, ctimeMs } = statSync(path);
      hash.update(JSON.stringify([path, size, mtimeMs, ctimeMs]));
    }
    return hash.digest("hex");
  }
  if (hint?.key === key && files.includes(hint.file) && stamp(hint.file) === hint.stamp) {
    const match = await findInFiles([hint.file], "Data", "TemplateName", key);
    if (match) return { ...match, hint };
  }
  const match = await findInFiles(files, "Data", "TemplateName", key);
  if (match) return { ...match, hint: { key, file: match.file, stamp: stamp(match.file) } };
}

export async function readProjectRoomFile(root: string, file: string) {
  const room = await loadRecord(join(root, file), "Room");
  if (!room) return;
  const form = join(dirname(dirname(room.file)), "ModuleForm.txt");
  const moduleKey = existsSync(form) ? readRecord(form, "Module")?.ModuleKey : room.value.ModuleKey;
  return { ...room, moduleKey };
}

export async function findProjectRoom(root: string, moduleKey: string, roomKey: string) {
  const modules = join(root, "GameModules");
  const mod = records(modules).find((entry) => {
    if (!entry.isDirectory()) return false;
    const form = join(modules, entry.name, "ModuleForm.txt");
    return existsSync(form) && readRecord(form, "Module")?.ModuleKey === moduleKey;
  });
  if (mod) return findRecord(join(modules, mod.name, "Room"), "Room", "RoomKey", roomKey);
}
