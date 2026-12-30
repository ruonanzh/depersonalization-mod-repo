import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { basename } from "node:path";
import { Type } from "typebox";
import { recordVerifiedGame } from "../lib/game-paths";
import {
  installProject,
  InvalidInstallTarget,
} from "../lib/native-install";
import { InvalidInstallRecord } from "../lib/native-install-record";
import {
  boundProjectParent,
  InvalidProject,
  MOD_DIR_PARAMETER,
  projectParent,
  projectTree,
  reportText,
} from "../lib/native-project";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";

const PROJECT_NEXT =
  "NEXT: Correct the reported project paths or keys and run validate_mod again.";

function failure(reason: string, text: string) {
  return {
    content: [{ type: "text" as const, text }],
    details: { ok: false, reason },
  };
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "Install Mod",
    description:
      "Validate and install the bound project in the recorded game's ExtraUGCProject folder. Reuse the recorded folder for updates. Choose an unused name for new installs and return the actual path.",
    promptSnippet: "Install the bound native project into the recorded game",
    promptGuidelines: [
      "Use install_mod when the player asks to put this version in their game, update their installed copy, or try this version in game now.",
      "When the player approves a design or asks to see the project, deliver the workspace files and verification results. Use install_mod only if their request also covers installation.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const input = await projectParent(ctx.cwd, params.modDir);
      const entries = ctx.sessionManager.getEntries();
      if (
        entries.some(
          (entry) =>
            entry.type === "custom" && entry.customType === "game-helper",
        )
      ) {
        throw new Error(
          "HELPER_READ_ONLY: Select a project from its mod-development session.",
        );
      }
      const parent = await boundProjectParent(ctx.cwd, input, entries);
      const modName = basename(parent);
      try {
        // Reject links and invalid source paths before creating any game directories.
        await projectTree(parent, signal);
      } catch (error) {
        if (error instanceof InvalidProject) {
          return failure(
            "INVALID_PROJECT",
            boundedText(`FAIL: ${error.message}`, PROJECT_NEXT),
          );
        }
        if (signal?.aborted) throw error;
        throw new Error(`PROJECT_READ_FAILED: ${(error as Error).message}`);
      }

      const game = recordedGame(ctx.cwd);
      if (!game.ok)
        return failure("GAME_DIRECTORY_NOT_FOUND", gameNotReady(game.reason));

      try {
        recordVerifiedGame(ctx.cwd, game);
        const { report, targetDir, files } = await installProject(
          parent,
          game,
          signal,
        );
        if (targetDir === undefined)
          return failure("INVALID_PROJECT", reportText(report, PROJECT_NEXT));
        const lines = [
          report.partial
            ? `PARTIAL: Installed the mod at ${targetDir} (${files} files). Some ES3 keys could not be checked.`
            : `PASS: Installed the mod at ${targetDir} (${files} files).`,
          "NOTE: In-game verification is pending.",
        ];
        if (report.partial)
          lines.push("NEXT: Check the reported content in game.");
        return {
          content: [
            { type: "text", text: reportText(report, lines.join("\n")) },
          ],
          details: {
            ok: !report.partial,
            ...(report.partial ? { reason: "UNCHECKED_PROJECT" } : {}),
            modName,
            targetDir,
            files,
          },
        };
      } catch (error) {
        if (error instanceof InvalidProject) {
          return failure(
            "INVALID_PROJECT",
            boundedText(`FAIL: ${error.message}`, PROJECT_NEXT),
          );
        }
        if (error instanceof InvalidInstallTarget) {
          return failure(
            "TARGET_INVALID",
            boundedText(
              `FAIL: TARGET_INVALID: ${error.message}`,
              "NEXT: Check the reported path and record the game using set_game_dir.",
            ),
          );
        }
        if (error instanceof InvalidInstallRecord) {
          return failure(
            "INSTALL_RECORD_INVALID",
            boundedText(
              `FAIL: INSTALL_RECORD_INVALID: ${error.message}`,
              "NEXT: Correct the mod's workspace install record before retrying install_mod.",
            ),
          );
        }
        if (signal?.aborted) throw error;
        return failure(
          "COPY_FAILED",
          boundedText(
            `FAIL: COPY_FAILED: ${(error as Error).message}`,
            "NEXT: Check access to the reported paths, close the game if it has the mod open, and retry install_mod.",
          ),
        );
      }
    },
  });
}
