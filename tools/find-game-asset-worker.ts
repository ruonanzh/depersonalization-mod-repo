import { parentPort, workerData } from "node:worker_threads";
import { findCharacterItem } from "./find-character-item.ts";
import { findRoomContent } from "./find-room-content.ts";

const { assets, kind, keywords, roomId } = workerData;
const result = kind === "room" ? await findRoomContent(assets, keywords, roomId) : await findCharacterItem(assets, kind, keywords);
parentPort!.postMessage(result);
