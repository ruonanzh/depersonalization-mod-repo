import { parentPort, workerData } from "node:worker_threads";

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
  if ((kind === "room" && roomId) || kind === "copy-room" || kind === "room-props") {
    const { resolveIndexedRoom } = await import("./room-search-index.ts");
    const { choice, summaryOnly } = await resolveIndexedRoom(assets, roomId);
    if (kind !== "room") {
      if (summaryOnly) throw new Error("ROOM_TOO_LARGE: Select a room with full detail.");
      if (kind === "room-props") return (await import("./room-props.ts")).readRoomProps(choice, workerData.refs);
      return (await import("./copy-room.ts")).buildRoomCopy(assets, roomId, workerData.moduleKey, workerData.roomKey, choice);
    }
    if (summaryOnly)
      return {
        stage: "detail",
        rooms: [{ roomId, name: choice.name, branch: choice.branch, summaryOnly: true }],
        unreadable: [],
        missing: [choice.name],
      };
    const { findRoomContent } = await import("./find-room-content.ts");
    return { stage: "detail", ...(await findRoomContent(assets, keywords, roomId, choice)) };
  }
  if (kind === "editor-scene") return (await import("./editor-scene.ts")).editorScene(workerData);
  if (kind === "scene-library") return (await import("./game-sprites.ts")).sceneLibraryPreviews(assets, workerData.keys);
  if (kind === "project-room") return (await import("./project-room-preview.ts")).renderProjectRoom(workerData);
  if (kind === "room-preview-texture") {
    const { resolveRoomPreviewTextures } = await import("./room-preview-textures.ts");
    return resolveRoomPreviewTextures(workerData.root, workerData.references, assets);
  }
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
    const { registeredResource } = await import("../.pi/lib/editor-assets.ts");
    if (!await registeredResource([assets], type, key)) return;
    const { fillEditorTexturePreviews } = await import("./editor-texture-previews.ts");
    const request = { type, key, source: "game", previewFile: null as string | null };
    await fillEditorTexturePreviews(assets, [request]);
    return request.previewFile ?? undefined;
  }

  const { pinyinTable } = await import("../.pi/lib/pinyin.ts");
  if (kind === "room") return (await import("./room-search-index.ts")).searchRooms(assets, keywords, pinyinTable());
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
  return (await import("./find-character-item.ts")).findCharacterItem(assets, kind, keywords, pinyinTable());
}

parentPort!.postMessage(await execute());
