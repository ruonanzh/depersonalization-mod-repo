import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { textRoomBackground, textRoomBackgroundAlternatives } from "../.pi/lib/text-room-background.ts";
import mapProjection from "../editors/depersonalization_mod_page/map-projection.js";
import { buildRoomPreviews } from "./room-preview.ts";
import { resolveRoomPreviewTexture, type RoomPreviewReference } from "./room-preview-textures.ts";
import { roomStructure } from "./room-structure.ts";
import { branchScene } from "./room-layout.ts";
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

type Structure = ReturnType<typeof roomStructure>;
export type RenderedRoomPreview = Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "missing"> &
  Partial<Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "inactiveNpcs" | "unseen">> & {
    previewKind?: "exploration-panorama" | "text-background" | "area-map";
    previewSource?: RoomPreviewReference & { source: "project" | "bundled" | "game" };
    backgroundAlternatives?: ReturnType<typeof textRoomBackgroundAlternatives>;
    mapPreview?: ReturnType<typeof mapRoomPreview>;
    image?: string;
    editImage?: string;
    rendered?: number;
    roomStructure?: Structure;
  };

function mapRoomPreview(structure: Structure) {
  return {
    canvas: mapProjection.mapPreviewCanvas,
    points: (structure.mapNodes ?? []).map(point => {
      const position = mapProjection.projectMapPoint(point.coordinates?.x, point.coordinates?.y);
      return position ? { ...point, previewPosition: position } : point;
    }),
  };
}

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
  const files = records(directory).filter((f) => f.isFile() && /[._]txt$/i.test(f.name));
  files.sort((a, b) => Number(b.name === key + ".txt") - Number(a.name === key + ".txt"));
  return files.map(entry => join(directory, entry.name));
}

// The editor transliterates some filenames. Resolve the saved keys in the ES3 records.
export function findRecord(directory: string, section: "Room" | "Data", field: string, key: string) {
  return findInFiles(recordFiles(directory, key), section, field, key);
}

async function findInFiles(files: string[], section: "Room" | "Data", field: string, key: string) {
  for (const file of files) {
    const summaryOnly = statSync(file).size > maxDetailBytes;
    const value = summaryOnly
      ? recordValue(await readLargeRoomSection(file, section), section)
      : readRecord(file, section);
    if (value?.[field] === key) return { file, value, summaryOnly };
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
      const { size, mtimeMs } = statSync(path);
      hash.update(JSON.stringify([path, size, mtimeMs]));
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

export async function findProjectRoom(root: string, moduleKey: string, roomKey: string) {
  const modules = join(root, "GameModules");
  const mod = records(modules).find((entry) => {
    if (!entry.isDirectory()) return false;
    const form = join(modules, entry.name, "ModuleForm.txt");
    return existsSync(form) && readRecord(form, "Module")?.ModuleKey === moduleKey;
  });
  if (mod) return findRecord(join(modules, mod.name, "Room"), "Room", "RoomKey", roomKey);
}

export async function renderProjectRoom({ assets, root, moduleKey, roomKey, branchId, edits }: ProjectRoom): Promise<RenderedRoomPreview> {
  const room = await findProjectRoom(root, moduleKey, roomKey);
  if (!room) return { missing: [moduleKey + "/" + roomKey] };
  if (room.summaryOnly) return { missing: [relative(root, room.file)] };
  const roomType = room.value.__type?.split(",")[0];
  if (roomType === "TextRoomConfig" || roomType === "MapRoomConfig") {
    const textRoom = roomType === "TextRoomConfig";
    const previewKind = textRoom ? "text-background" as const : "area-map" as const;
    const ref = room.value.MapBgTrigger?.DefaultMapBg;
    const reference = textRoom ? textRoomBackground(room.value)
      : Number.isSafeInteger(ref?.ReferenceType) && typeof ref.Key === "string" && ref.Key.trim()
        ? { type: ref.ReferenceType as number, key: ref.Key } : undefined;
    const texture = reference && await resolveRoomPreviewTexture(root, reference, assets);
    const record = parseCompatibleEs3(readFileSync(room.file, "utf8"));
    const structure = roomStructure(record ? { [relative(root, room.file)]: record } : {}, branchId, []);
    return {
      previewKind, image: texture?.previewFile,
      previewSource: texture && reference ? { ...reference, source: texture.source } : undefined,
      backgroundAlternatives: textRoom ? textRoomBackgroundAlternatives(room.value) : undefined,
      mapPreview: textRoom ? undefined : mapRoomPreview(structure), roomStructure: structure,
      missing: texture ? [] : [reference ? reference.type + ":" + reference.key
        : textRoom ? "Room.value.ResTrigger.DefaultRoomCover" : "Room.value.MapBgTrigger.DefaultMapBg"],
    };
  }
  if (roomType !== "ExploreRoomConfig") return { missing: [relative(root, room.file) + " Room.value.__type"] };
  const previewKind = "exploration-panorama" as const;
  const branches = room.value.ArtBranchConfig;
  const branch = (branches?.length ? branches : [{ BranchId: 0 }]).find((b: { BranchId?: number }) => b.BranchId === branchId);
  if (!branch) return { previewKind, missing: [roomKey + "#" + branchId] };
  const scene = branchScene(branches, branchId);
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
      const data = parseCompatibleEs3(readFileSync(file, "utf8"));
      return data ? [[relative(root, file), data]] : [];
    }),
  );
  return {
    previewKind,
    image: result.image,
    editImage: result.editImage,
    unseen: result.unseen,
    missing: result.missing,
    inactiveNpcs: result.inactiveNpcs,
    rendered: result.rooms[0]?.rendered ?? 0,
    roomStructure: roomStructure(records, branchId, []),
  };
}
