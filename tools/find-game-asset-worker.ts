import { parentPort, workerData } from "node:worker_threads";
import { findCharacterItem } from "./find-character-item.ts";
import { findRoomContent } from "./find-room-content.ts";
import { renderProjectRoom } from "./project-room-preview.ts";

const { assets, kind, keywords, roomId } = workerData;
const result = kind === "project-room"
  ? await renderProjectRoom(workerData)
  : kind === "room" ? await findRoomContent(assets, keywords, roomId) : await findCharacterItem(assets, kind, keywords);
parentPort!.postMessage(result);
