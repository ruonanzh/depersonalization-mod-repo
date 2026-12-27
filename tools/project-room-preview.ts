import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { textRoomBackground, textRoomBackgroundAlternatives } from "../.pi/lib/text-room-background.ts";
import mapProjection from "../editors/depersonalization_mod_page/map-projection.js";
import { buildRoomPreviews } from "./room-preview.ts";
import { resolveRoomPreviewTexture, type RoomPreviewReference } from "./room-preview-textures.ts";
import { roomStructure } from "./room-structure.ts";
import { branchScene } from "./room-layout.ts";
import type { PreviewEdits } from "./room-edit-outlines.ts";
import { findProjectRoom, findSceneTemplate, readProjectRoomFile } from "./project-room-records.ts";
import { roomConfigRoots } from "./shipped-configs.ts";

export type ProjectRoom = {
  assets: string;
  root: string;
  branchId: number;
  edits?: PreviewEdits;
} & ({ file: string } | { moduleKey: string; roomKey: string });

type Structure = ReturnType<typeof roomStructure>;
export type RenderedRoomPreview = Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "missing"> &
  Partial<Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "inactiveNpcs" | "unseen">> & {
    moduleKey?: string;
    roomKey?: string;
    previewKind?: "exploration-panorama" | "text-background" | "area-map";
    previewSource?: RoomPreviewReference & { source: "project" | "bundled" | "game" };
    backgroundAlternatives?: ReturnType<typeof textRoomBackgroundAlternatives>;
    mapPreview?: ReturnType<typeof mapRoomPreview>;
    image?: string;
    editImage?: string;
    rendered?: number;
    lightCounts?: {room: {global: number; local: number}; sceneTemplate?: {global: number; local: number}};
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


export async function renderProjectRoom(input: ProjectRoom): Promise<RenderedRoomPreview> {
  const { root } = input;
  if ("file" in input) {
    const { file } = input;
    const room = await readProjectRoomFile(root, file);
    if (!room) return { missing: [file] };
    return { ...await renderRecord(input, room), moduleKey: room.moduleKey, roomKey: room.value.RoomKey };
  }
  const { moduleKey, roomKey } = input;
  const room = await findProjectRoom(root, moduleKey, roomKey);
  if (!room) return { missing: [moduleKey + "/" + roomKey] };
  return renderRecord(input, room);
}

async function renderRecord({ assets, root, branchId, edits }: ProjectRoom, room: NonNullable<Awaited<ReturnType<typeof findProjectRoom>>>): Promise<RenderedRoomPreview> {
  const roomKey = room.value.RoomKey;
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
  const template = scene && await findSceneTemplate([root, ...roomConfigRoots(assets, root).slice(0,-1)], scene);
  const sceneFile = template && !template.summaryOnly ? template.file : undefined;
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
  const counts = result.rooms[0]?.lightCounts;
  const templateData = sceneFile ? records[relative(root, sceneFile)]?.SceneTemplate as {value?: unknown} | undefined : undefined;
  return {
    previewKind,
    lightCounts: counts && scene && !templateData?.value ? {room: counts.room} : counts,
    image: result.image,
    editImage: result.editImage,
    unseen: result.unseen,
    missing: result.missing,
    inactiveNpcs: result.inactiveNpcs,
    rendered: result.rooms[0]?.rendered ?? 0,
    roomStructure: roomStructure(records, branchId, []),
  };
}
