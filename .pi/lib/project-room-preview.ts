import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { runAssetWorker } from "./asset-worker";
import type { renderProjectRoom } from "../../tools/project-room-preview";
import {
  boundProjectParent,
  configDir,
  InvalidProject,
  isSafeSegment,
  PROJECT_NAME,
  projectParent,
  projectTree,
} from "./native-project";
import { gameNotReady, recordedGame } from "./native-runtime";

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

interface RoomRequest {
  modDir: string;
  moduleKey: string;
  roomKey: string;
  branchId: number;
}

export async function previewRoom(
  cwd: string,
  entries: readonly unknown[],
  request: RoomRequest,
  signal?: AbortSignal,
) {
  const { moduleKey, roomKey, branchId } = request;
  if (!isSafeSegment(moduleKey) || !isSafeSegment(roomKey) || !Number.isSafeInteger(branchId)) {
    throw new Error("INVALID_ROOM: Provide valid module and room keys and an integer branch ID.");
  }
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const game = recordedGame(cwd);
  if (!game.ok) return { gameError: gameNotReady(game.reason), missing: [] };
  try {
    await projectTree(parent, signal);
  } catch (error) {
    if (error instanceof InvalidProject) return { missing: [error.message] };
    throw error;
  }
  const result = await runAssetWorker<Awaited<ReturnType<typeof renderProjectRoom>>>(
    {
      kind: "project-room",
      assets: game.streamingAssets,
      root: join(parent, PROJECT_NAME, configDir),
      moduleKey,
      roomKey,
      branchId,
    },
    signal,
  );
  if (!result.image) return { missing: result.missing, inactiveNpcs: result.inactiveNpcs };
  const path = await savePreview(parent, moduleKey, roomKey + "-" + branchId + ".png", result.image, signal);
  const preview = {
    type: "image" as const,
    mimeType: "image/png" as const,
    data: (await readFile(result.image)).toString("base64"),
  };
  return {
    path,
    missing: result.missing,
    inactiveNpcs: result.inactiveNpcs,
    rendered: result.rendered,
    preview,
    roomStructure: result.roomStructure,
  };
}
