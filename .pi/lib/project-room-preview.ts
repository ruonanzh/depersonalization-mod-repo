import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, rename, rm } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import { runAssetWorker } from "./asset-worker";
import type { RenderedRoomPreview } from "../../tools/project-room-preview";
import type { PreviewEdits } from "../../tools/room-edit-outlines";
import {
  boundProjectParent,
  configDir,
  es3ConfigRelativePath,
  InvalidProject,
  isSafeSegment,
  PROJECT_NAME,
  projectParent,
  projectTree,
} from "./native-project";
import { gameNotReady, recordedGame } from "./native-runtime";
import { boundedText } from "./tool-output";

async function savePreview(parent: string, moduleKey: string, filename: string, image: string, signal?: AbortSignal) {
  let dir = parent;
  for (const part of [".preview", "rooms", moduleKey]) {
    dir = join(dir, part);
    try {
      await mkdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    if (!(await lstat(dir)).isDirectory()) throw new Error("INVALID_PREVIEW_DIR: " + dir);
  }
  const temp = join(dir, randomUUID() + ".tmp");
  try {
    await copyFile(image, temp, constants.COPYFILE_EXCL);
    signal?.throwIfAborted();
    await rename(temp, join(dir, filename));
  } finally {
    await rm(temp, { force: true });
  }
  return ["your_mods", basename(parent), ".preview", "rooms", moduleKey, filename].join("/");
}

export interface RoomTarget {
  file?: string;
  moduleKey?: string;
  roomKey?: string;
}

interface RoomRequest extends RoomTarget {
  modDir: string;
  branchId: number;
  edits?: PreviewEdits;
}

type Preview = Omit<RenderedRoomPreview, "image" | "editImage"> & {
  path?: string;
  outlined?: boolean;
  preview?: { type: "image"; mimeType: "image/png"; data: string };
  gameError?: string;
};

export const invalidFile = "INVALID_ROOM_FILE: Check the room file under Config/GameModules/<module>/Room/.";

export function roomTarget(request: RoomTarget) {
  if (request.file !== undefined) {
    let file = es3ConfigRelativePath(request.file);
    const prefix = PROJECT_NAME + "/" + configDir + "/";
    if (file?.startsWith(prefix)) file = file.slice(prefix.length);
    if (!file || !/^GameModules\/[^/]+\/Room\/[^/]+[._]txt$/.test(file)) throw new Error(invalidFile);
    return { file };
  }
  const { moduleKey, roomKey } = request;
  if (moduleKey && roomKey && isSafeSegment(moduleKey) && isSafeSegment(roomKey)) return { moduleKey, roomKey };
}

export async function roomProjectTree(
  parent: string, file?: string, signal?: AbortSignal, scope: "room" | "preview" | "npc" | "project" = "preview",
) {
  if (!file) return projectTree(parent, signal);
  const path = configDir + "/" + file;
  // readProjectRoomFile also reads the module key.
  const form = posix.join(posix.dirname(path), "../ModuleForm.txt");
  const needed = [path, form];
  if (scope === "npc") needed.push(configDir + "/Game/Charator");
  if (scope === "preview") {
    needed.push(configDir + "/InternalConfigure.txt");
    for (const table of ["SceneTemplate", "Charator", "PartnerData", "RoleModel"]) needed.push(configDir + "/Game/" + table);
  }
  // Optional dependencies may also be opened by a case-insensitive filesystem.
  const paths = needed.map(p => p.toLowerCase());
  const files = await projectTree(parent, signal, scope === "project" ? undefined : name => {
    const key = name.toLowerCase();
    return paths.some(p => p === key || p.startsWith(key + "/") || key.startsWith(p + "/"));
  });
  if (!files.some(e => !e.directory && e.path === path)) throw new Error(invalidFile);
  return files;
}

export async function previewRoom(
  cwd: string,
  entries: readonly unknown[],
  request: RoomRequest,
  signal?: AbortSignal,
): Promise<Preview> {
  const { branchId } = request;
  const target = roomTarget(request);
  if (!Number.isSafeInteger(branchId) || !target) {
    throw new Error("INVALID_ROOM: Provide valid module and room keys and an integer branch ID.");
  }
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const game = recordedGame(cwd);
  if (game.ok === false) return { gameError: gameNotReady(game.reason), missing: [] };
  try {
    await roomProjectTree(parent, target.file, signal);
  } catch (error) {
    if (error instanceof InvalidProject) return { missing: [error.message] };
    throw error;
  }
  const result = await runAssetWorker<RenderedRoomPreview>(
    {
      kind: "project-room",
      assets: game.streamingAssets,
      root: join(parent, PROJECT_NAME, configDir),
      ...target,
      branchId,
      edits:request.edits,
    },
    signal,
  );
  const { file } = target;
  const { moduleKey, roomKey } = file ? result : target;
  if (typeof moduleKey !== "string" || typeof roomKey !== "string" || (file && (!isSafeSegment(moduleKey) || !isSafeSegment(roomKey)))) {
    throw new Error(invalidFile);
  }
  const typedPreview = {
    ...(file ? { moduleKey, roomKey } : {}),
    previewKind: result.previewKind, previewSource: result.previewSource,
    backgroundAlternatives: result.backgroundAlternatives, mapPreview: result.mapPreview,
  };
  if (!result.image) return { ...typedPreview, missing: result.missing, inactiveNpcs: result.inactiveNpcs, unseen:result.unseen };
  const path = await savePreview(parent, moduleKey, roomKey + "-" + branchId + ".png", result.image, signal);
  const preview = {
    type: "image" as const,
    mimeType: "image/png" as const,
    data: (await readFile(result.editImage ?? result.image)).toString("base64"),
  };
  return {
    ...typedPreview,
    path,
    outlined:Boolean(result.editImage),
    unseen:result.unseen,
    missing: result.missing,
    inactiveNpcs: result.inactiveNpcs,
    rendered: result.rendered,
    lightCounts: result.lightCounts,
    preview,
    roomStructure: result.roomStructure,
  };
}

export function previewMessage(result: Preview) {
  if (result.gameError) return result.gameError;
  if (!result.path) return boundedText(["FAIL: No room preview was generated.", ...result.missing].join("\n"),
    "NEXT: Check the room, branch, template, and sprite references.");
  const kind = result.previewKind, source = result.previewSource;
  const background = kind === "text-background" ? "Text-room background" : kind === "area-map" ? "Area-map background"
    : kind === "transfer-map" ? "Transfer map" : undefined;
  const places = result.mapPreview?.points;
  const status = result.missing.length ? "PARTIAL: Room preview saved with missing layers."
    : background ? `PASS: ${background} preview saved.`
    : result.inactiveNpcs?.length ? "WARN: Room preview saved with inactive NPCs." : "PASS: Room preview saved.";
  const href = result.path.split("/").map(encodeURIComponent).join("/").replaceAll("(", "%28").replaceAll(")", "%29");
  const {room, sceneTemplate} = result.lightCounts ?? {};
  return boundedText([status, "![" + (background ?? "Room preview") + "](" + href + ")",
    ...(places ? [`Places: ${places.length} at ${new Set(places.map(p => JSON.stringify(p.previewPosition))).size} positions. Display conditions are not evaluated.`] : []),
    ...(kind === "area-map" && result.backgroundAlternatives?.length ? ["Default background only. Background conditions are not evaluated."] : []),
    ...(result.mapPreview?.legacyBackground ? ["Legacy MapBgRes shown for reference only."] : []),
    ...(room ? [`Active lights: room ${room.global} global, ${room.local} local. Scene template ` +
      (sceneTemplate ? `${sceneTemplate.global} global, ${sceneTemplate.local} local.` : "unavailable.")] : []),
    ...(background && source ? [`Room type: ${kind}. Preview source: ${JSON.stringify(source.key)}.`] : []),
    ...(result.inactiveNpcs ?? []).map(
    npc => `NPC ${npc.roleKey} at ${npc.node}: active: false at ${npc.inactiveNode}`), ...result.missing].join("\n"),
    result.missing.length ? "NEXT: Show the preview and tell the player which layers are missing." : undefined);
}

// Saving succeeded before this call. A render failure must not invite a second write.
export async function previewAfterSave(cwd: string, entries: readonly unknown[], request: RoomRequest, signal?: AbortSignal) {
  let result: Preview;
  try {
    result = await previewRoom(cwd, entries, request, signal);
  } catch (error) {
    result = {missing: [error instanceof Error ? error.message : String(error)]};
  }
  const {preview, path, missing, rendered, inactiveNpcs, roomStructure, previewKind, previewSource, backgroundAlternatives, mapPreview} = result;
  const status = path ? previewMessage(result) : boundedText([
    "PARTIAL: Room preview unavailable.", ...(result.gameError ? [result.gameError.split("\n")[0]] : []), ...missing
  ].join("\n"), "NEXT: Run preview_mod_room to retry the preview.");
  const message = boundedText([status,
    ...(result.outlined ? ["NOTE: Green outlines show added objects or move destinations. Red outlines show removed objects or move origins. The linked panorama has no outlines."] : []),
    ...(result.unseen ?? []).map(o => `NOTE: No visible outline for ${JSON.stringify(o.name)} (${o.ref}).`),
  ].join("\n"));
  return {message, preview, path, missing, rendered, lightCounts: result.lightCounts, inactiveNpcs, roomStructure, previewKind, previewSource, backgroundAlternatives, mapPreview};
}
