import { checkGameDir, readModRepoConfig, readState } from "./game-paths";
import { boundedText } from "./tool-output";

export const GAME_PATH_NEXT = "run try_set_game_dir to locate the game, or use set_game_dir with its installation path.";
export const gameNotReady = (reason: string) =>
  boundedText("FAIL: GAME_DIRECTORY_NOT_FOUND: " + reason, "NEXT: " + GAME_PATH_NEXT);

export function recordedGame(cwd: string) {
  return checkGameDir(readState(cwd).gameDir, readModRepoConfig(cwd));
}
