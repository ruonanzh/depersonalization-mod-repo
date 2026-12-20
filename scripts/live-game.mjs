import { resolve } from "node:path";
import { checkGameDir, readModRepoConfig } from "../.pi/lib/game-paths.ts";

// Live fixtures must resolve code and data from the same installation.
export function liveGame(streamingAssets) {
  const gameDir = resolve(streamingAssets, process.platform === "darwin" ? "../../../.." : "../..");
  const game = checkGameDir(gameDir, readModRepoConfig(resolve(import.meta.dirname, "..")));
  if (!game.ok) throw new Error(game.reason);
  if (game.streamingAssets !== resolve(streamingAssets))
    throw new Error(`Expected StreamingAssets at ${game.streamingAssets}, got ${streamingAssets}`);
  return game;
}
