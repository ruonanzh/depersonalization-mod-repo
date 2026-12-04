import { parentPort, workerData } from "node:worker_threads";
import { findCharacterItem } from "./find-character-item.ts";
import { findRoomContent } from "./find-room-content.ts";

const { assets, kind, keywords } = workerData;
const result = kind === "room" ? findRoomContent(assets, keywords) : await findCharacterItem(assets, kind, keywords);
parentPort!.postMessage(result);
