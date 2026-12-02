import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ensureGameDir, readModRepoConfig, resolveUserPath } from "../lib/game-paths";
import { boundedText } from "../lib/tool-output";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "Set Game Directory",
    description: "Verify the supplied Depersonalization installation path and record it in .gamer-agent.local.json. If the path fails validation, locate the game automatically and report the actual path.",
    promptSnippet: "Verify and record a known game installation path",
    promptGuidelines: ["Use set_game_dir when the player gives an installation path. If set_game_dir returns WARN, report the actual recorded path."],
    parameters: Type.Object({
      path: Type.String({ minLength: 1, description: "Game directory to record. Relative paths use the workspace root." }),
    }),
    async execute(_id, params, _signal, _update, ctx) {
      const path = resolveUserPath(ctx.cwd, params.path);
      const result = ensureGameDir(ctx.cwd, readModRepoConfig(ctx.cwd), path);
      if (!result.ok) {
        return {
          content: [{ type: "text", text: boundedText("FAIL: GAME_DIRECTORY_NOT_FOUND: " + result.reason, "NEXT: ask the player for the game's installation folder, then call set_game_dir with that path.") }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND", wroteState: false },
        };
      }
      const note = result.rejectedPath
        ? "WARN: supplied game directory failed validation (" + result.rejectedPath + "). Using " + result.gameDir
        : "PASS: gameDir " + (result.wroteState ? "recorded" : "already correct") + " (" + result.gameDir + ")";
      return {
        content: [{ type: "text", text: boundedText(note + "\nmodInstallDir: " + result.modInstallDir) }],
        details: { ok: true, gameDir: result.gameDir, recorded: result.gameDir, modInstallDir: result.modInstallDir, wroteState: result.wroteState },
      };
    },
  });
}
