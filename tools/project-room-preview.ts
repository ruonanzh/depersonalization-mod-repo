import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { buildRoomPreviews } from "./room-preview.ts";
import { roomStructure } from "./room-structure.ts";
import type { PreviewEdits } from "./room-edit-outlines.ts";
import { maxDetailBytes, readLargeRoomSection } from "./room-search-index.ts";

export interface ProjectRoom {
  assets: string;
  root: string;
  moduleKey: string;
  roomKey: string;
  branchId: number;
  edits?: PreviewEdits;
}

function readRecord(file: string, key: string): Record<string, any> | undefined {
  return recordValue(parseEs3(readFileSync(file, "utf8")), key);
}

function recordValue(data: Record<string, unknown> | undefined, key: string) {
  return (data?.[key] as { value?: Record<string, any> })?.value;
}

function records(directory: string) {
  return existsSync(directory) ? readdirSync(directory, { withFileTypes: true }) : [];
}

// The editor transliterates some filenames. Resolve the saved keys in the ES3 records.
async function findRecord(directory: string, section: "Room" | "Data", field: string, key: string) {
  const files = records(directory).filter((f) => f.isFile() && /[._]txt$/i.test(f.name));
  files.sort((a, b) => Number(b.name === key + ".txt") - Number(a.name === key + ".txt"));
  for (const entry of files) {
    const file = join(directory, entry.name);
    const summaryOnly = statSync(file).size > maxDetailBytes;
    const value = summaryOnly
      ? recordValue(await readLargeRoomSection(file, section), section)
      : readRecord(file, section);
    if (value?.[field] === key) return { file, value, summaryOnly };
  }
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

export async function renderProjectRoom({ assets, root, moduleKey, roomKey, branchId, edits }: ProjectRoom) {
  const room = await findProjectRoom(root, moduleKey, roomKey);
  if (!room) return { missing: [moduleKey + "/" + roomKey] };
  if (room.summaryOnly) return { missing: [relative(root, room.file)] };
  const branches = room.value.ArtBranchConfig;
  const branch = (branches?.length ? branches : [{ BranchId: 0 }]).find((b) => b.BranchId === branchId);
  if (!branch) return { missing: [roomKey + "#" + branchId] };
  const scene = branch.BranchSceneKey;
  let sceneFile: string | undefined;
  if (scene) {
    for (const config of [root, assets]) {
      const template = await findRecord(join(config, "Game", "SceneTemplate"), "Data", "TemplateName", scene);
      if (template) {
        if (!template.summaryOnly) sceneFile = template.file;
        break;
      }
    }
  }
  const result = await buildRoomPreviews(
    assets,
    [
      {
        roomId: roomKey,
        name: roomKey,
        branch: branchId,
        file: room.file,
        root,
        scene,
        sceneFile,
        template: false,
        matches: 0,
        exact: true,
      },
    ],
    [],
    false,
    root,
    edits,
  );
  const sources = [room.file, ...(sceneFile ? [sceneFile] : [])];
  const records = Object.fromEntries(
    sources.flatMap((file) => {
      const data = parseEs3(readFileSync(file, "utf8"));
      return data ? [[relative(root, file), data]] : [];
    }),
  );
  return {
    image: result.image,
    editImage: result.editImage,
    unseen: result.unseen,
    missing: result.missing,
    inactiveNpcs: result.inactiveNpcs,
    rendered: result.rooms[0]?.rendered ?? 0,
    roomStructure: roomStructure(records, branchId, []),
  };
}
