import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ensureGameDir, readModRepoConfig } from "../lib/game-paths";
import { boundedText } from "../lib/tool-output";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "Ensure Game Directory",
    description: "Find the Depersonalization installation in Steam libraries and record its verified paths in .gamer-agent.local.json. Checks previously recorded paths first. Takes no arguments.",
    promptSnippet: "Locate and record the game's installation directory",
    promptGuidelines: ["Use try_set_game_dir when you need the game location and have no installation path."],
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _update, ctx) {
      const result = ensureGameDir(ctx.cwd, readModRepoConfig(ctx.cwd));
      if (!result.ok) {
        return {
          content: [{ type: "text", text: boundedText("FAIL: GAME_DIRECTORY_NOT_FOUND: " + result.reason, "NEXT: ask the player for the game's installation folder, then call set_game_dir with that path.") }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND", wroteState: false },
        };
      }
      const lines = [
        "PASS: gameDir " + (result.wroteState ? "discovered and recorded" : "already correct") + " (" + result.gameDir + ")",
        "StreamingAssets: " + result.streamingAssets,
        "modInstallDir: " + result.modInstallDir,
        result.workshopDir ? "Workshop content: " + result.workshopDir : "WARN: no Workshop content directory was found.",
      ];
      return {
        content: [{ type: "text", text: boundedText(lines.join("\n")) }],
        details: { ok: true, gameDir: result.gameDir, workshopDir: result.workshopDir, modInstallDir: result.modInstallDir, wroteState: result.wroteState },
      };
    },
  });
}
