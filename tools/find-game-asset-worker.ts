import { parentPort, workerData } from "node:worker_threads";
import { pinyinTable } from "../.pi/lib/pinyin.ts";
import { findCharacterItem } from "./find-character-item.ts";
import { findRoomContent } from "./find-room-content.ts";
import { renderProjectRoom } from "./project-room-preview.ts";
import { resolveRoomPreviewTexture } from "./room-preview-textures.ts";
import { buildRoomCopy } from "./copy-room.ts";
import { resolveIndexedRoom, searchRooms } from "./room-search-index.ts";
import { readRoomProps } from "./room-props.ts";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";
import { registeredResource } from "../.pi/lib/editor-assets.ts";

const { assets, kind, keywords, roomId } = workerData;
async function execute() {
  if (workerData.source === "mod" && kind === "room" && workerData.modParent)
    return (await import("./find-mod.ts")).listModRooms(workerData.modParent);
  if(workerData.modParent && keywords && !roomId)
    return (await import("./find-mod.ts")).findWithMod(workerData.modParent,kind,keywords);
  if (!assets && keywords && !roomId)
    return (await import("./find-snapshot.ts")).findSnapshot(kind, keywords);
  if (kind === "prefab-preview")
    return (await import("./room-npc-model.ts")).previewPrefab(assets, workerData.key);
  if (kind === "battle-action-preview")
    return (await import("./battle-action-preview.ts")).battleActionPreview(assets, workerData.action);
  if (kind === "current-idle") {
    const { gameIdleSprite } = await import("../.pi/lib/idle-reference.ts");
    return gameIdleSprite(assets, workerData.first);
  }
  if (kind === "idle-reference") {
    const { prepareReference } = await import("../.pi/lib/idle-reference.ts");
    return prepareReference(assets, workerData.model, workerData.size);
  }
  if (kind === "room" && !roomId) return searchRooms(assets, keywords, pinyinTable());
  if (kind === "skill" || kind === "buff")
    return (await import("./find-skill-buff.ts")).findSkillBuff(assets, kind, keywords, pinyinTable());
  if (kind === "mythicalItem")
    return (await import("./find-mythical-item.ts")).findMythicalItem(assets, keywords, pinyinTable());
  if (kind === "effect") return (await import("./find-effect.ts")).findEffect(assets, keywords, pinyinTable());
  if (kind === "image") return (await import("./find-image.ts")).findImage(assets, keywords, pinyinTable());
  if (kind === "magic") return (await import("./find-magic.ts")).findMagic(assets, keywords, pinyinTable());
  if (kind === "music" || kind === "sound")
    return (await import("./find-audio.ts")).findAudio(assets, kind, keywords, pinyinTable());
  if (kind === "animation") return (await import("./find-animation.ts")).findAnimation(assets, keywords, pinyinTable());
  if (kind === "room") {
    const { choice, summaryOnly } = await resolveIndexedRoom(assets, roomId);
    if (summaryOnly)
      return {
        stage: "detail",
        rooms: [{ roomId, name: choice.name, branch: choice.branch, summaryOnly: true }],
        unreadable: [],
        missing: [choice.name],
      };
    return { stage: "detail", ...(await findRoomContent(assets, keywords, roomId, choice)) };
  }
  if (kind === "editor-scene") return (await import("./editor-scene.ts")).editorScene(workerData);
  if (kind === "scene-library") return (await import("./game-sprites.ts")).sceneLibraryPreviews(assets, workerData.keys);
  if (kind === "project-room") return renderProjectRoom(workerData);
  if (kind === "room-preview-texture") return resolveRoomPreviewTexture(workerData.root, workerData.reference, assets);
  if (kind === "original-texture-preview") {
    if (workerData.reference.scene)
      return (await import("./room-preview.ts")).sceneStyle(assets, workerData.reference.scene);
    const { type, key, resourcePath, sprite } = workerData.reference;
    if (resourcePath) {
      const { fillGamePreviews } = await import("./game-sprites.ts");
      const target: Parameters<typeof fillGamePreviews>[1][number]["target"] = { preview: null };
      await fillGamePreviews(assets, [{ key: resourcePath, scene: { resourcePath }, target }], [], true, sprite);
      if (target.preview) return { previewFile: target.preview.image, source: "game", geometry: target.geometry };
      return;
    }
    if (!await registeredResource([assets], type, key)) return;
    const request = { type, key, source: "game", previewFile: null as string | null };
    await fillEditorTexturePreviews(assets, [request]);
    return request.previewFile ?? undefined;
  }
  if (kind === "copy-room" || kind === "room-props") {
    const match = await resolveIndexedRoom(assets, roomId);
    if (match.summaryOnly) throw new Error("ROOM_TOO_LARGE: Select a room with full detail.");
    if (kind === "room-props") return readRoomProps(match.choice, workerData.refs);
    return buildRoomCopy(assets, roomId, workerData.moduleKey, workerData.roomKey, match.choice);
  }
  return findCharacterItem(assets, kind, keywords, pinyinTable());
}

parentPort!.postMessage(await execute());
