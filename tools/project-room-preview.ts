import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { textRoomBackground, textRoomBackgroundAlternatives } from "../.pi/lib/text-room-background.ts";
import mapProjection from "../editors/depersonalization_mod_page/map-projection.js";
import { areaMapImage, buildRoomPreviews } from "./room-preview.ts";
import { resolveRoomPreviewTexture, type RoomPreviewReference } from "./room-preview-textures.ts";
import { roomStructure } from "./room-structure.ts";
import { activatePreviewRoots, branchScene } from "./room-layout.ts";
import { areaBackground, transferBranches, transferLayout } from "./transfer-map-layout.mjs";
import type { PreviewEdits } from "./room-edit-outlines.ts";
import { findProjectRoom, findSceneTemplate, readProjectRoomFile } from "./project-room-records.ts";
import { roomConfigRoots } from "./shipped-configs.ts";

export type ProjectRoom = {
  assets?: string;
  root: string;
  branchId: number;
  edits?: PreviewEdits;
} & ({ file: string } | { moduleKey: string; roomKey: string });

type Structure = ReturnType<typeof roomStructure>;
export type RenderedRoomPreview = Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "missing"> &
  Partial<Pick<Awaited<ReturnType<typeof buildRoomPreviews>>, "inactiveNpcs" | "unseen">> & {
    moduleKey?: string;
    roomKey?: string;
    previewKind?: "exploration-panorama" | "text-background" | "area-map" | "transfer-map";
    previewSource?: RoomPreviewReference & { source: "project" | "bundled" | "game" };
    backgroundAlternatives?: ReturnType<typeof textRoomBackgroundAlternatives>;
    mapPreview?: ReturnType<typeof mapRoomPreview>;
    image?: string;
    editImage?: string;
    rendered?: number;
    lightCounts?: {room: {global: number; local: number}; sceneTemplate?: {global: number; local: number}};
    roomStructure?: Structure;
  };

function mapRoomPreview(structure: Structure, legacy: boolean) {
  return {
    canvas: mapProjection.mapPreviewCanvas,
    ...(legacy && { legacyBackground: true }),
    points: (structure.mapNodes ?? []).filter(p => p.inPreviewBranch && p.active).map(({ref,name,key,coordinates}) => ({
      ref, name, key, coordinates,
      previewPosition: mapProjection.projectMapPoint(coordinates?.x, coordinates?.y),
    })),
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
    const record = parseCompatibleEs3(readFileSync(room.file, "utf8"));
    if (!textRoom && record && !transferBranches(record).some(b => b.BranchId === branchId))
      return { previewKind, missing: [roomKey + "#" + branchId] };
    const ref = areaBackground(room.value);
    const reference = textRoom ? textRoomBackground(room.value)
      : ref && Number.isSafeInteger(ref.ReferenceType) && typeof ref.Key === "string" && ref.Key.trim()
        ? { type: ref.ReferenceType, key: ref.Key } : undefined;
    const texture = reference && await resolveRoomPreviewTexture(root, reference, assets);
    const structure = roomStructure(record ? { [relative(root, room.file)]: record } : {}, branchId, []);
    const mapPreview = textRoom ? undefined : mapRoomPreview(structure, !room.value.MapBgTrigger && !!ref);
    return {
      previewKind, image: mapPreview && texture ? await areaMapImage(texture.previewFile, mapPreview) : texture?.previewFile,
      previewSource: texture && reference ? { ...reference, source: texture.source } : undefined,
      backgroundAlternatives: textRoomBackgroundAlternatives(textRoom ? room.value : {ResTrigger:room.value.MapBgTrigger}),
      mapPreview, roomStructure: structure,
      missing: texture ? [] : [reference ? reference.type + ":" + reference.key
        : textRoom ? "Room.value.ResTrigger.DefaultRoomCover" : "Room.value.MapBgTrigger.DefaultMapBg"],
    };
  }
  const transfer = roomType === "TransferMapConfig";
  if (!transfer && roomType !== "ExploreRoomConfig") return { missing: [relative(root, room.file) + " Room.value.__type"] };
  const previewKind = transfer ? "transfer-map" as const : "exploration-panorama" as const;
  const record: Record<string, any> | undefined = parseCompatibleEs3(readFileSync(room.file, "utf8"));
  const branches = room.value.ArtBranchConfig;
  const map = transfer && record ? transferLayout(record, branchId) : undefined;
  const valid = transfer ? map : (branches?.length ? branches : [{ BranchId: 0 }]).some((b: { BranchId?: number }) => b.BranchId === branchId);
  if (!valid) return { previewKind, missing: [roomKey + "#" + branchId] };
  const scene = branchScene(branches, branchId, transfer);
  const template = scene && await findSceneTemplate([root, ...roomConfigRoots(assets, root).slice(0,-1).filter(Boolean)], scene);
  const sceneFile = template && !template.summaryOnly ? template.file : undefined;
  const shared = sceneFile ? parseCompatibleEs3(readFileSync(sceneFile, "utf8")) : undefined;
  // Some standalone rooms (e.g. the school gate) ship with both roots off.
  // As in the editor, only activate the freshly parsed preview copy.
  const dormant = !scene && record?.Design?.value?.active === false && record.Art?.value?.active === false;
  if (record && (map || dormant)) activatePreviewRoots(record, sceneFile);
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
        records: {record, shared},
        transfer: map,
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
  const records = {
    ...(record && { [relative(root, room.file)]: record }),
    ...(sceneFile && shared && { [relative(root, sceneFile)]: shared }),
  };
  const counts = result.rooms[0]?.lightCounts;
  const templateData = shared?.SceneTemplate as {value?: unknown} | undefined;
  return {
    previewKind,
    mapPreview: result.rooms[0]?.mapPreview,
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
