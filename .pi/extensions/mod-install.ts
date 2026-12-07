import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { basename } from "node:path";
import { Type } from "typebox";
import { readState, recordVerifiedGame } from "../lib/game-paths";
import {
  installProject,
  InvalidInstallTarget,
  OccupiedInstallTarget,
} from "../lib/native-install";
import { InvalidInstallRecord } from "../lib/native-install-record";
import {
  boundProjectParent,
  InvalidProject,
  MOD_DIR_PARAMETER,
  projectParent,
  projectTree,
  reportText,
  validateProject,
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
      "Validate and copy the bound Depersonalization project into the recorded game's ExtraUGCProject folder. Replaces the installed Project_Depersonal for the same mod and returns the installed mod folder.",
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
      if (/^[0-9]+$/.test(modName)) {
        throw new Error(
          `INVALID_MOD_DIR: Numeric mod folder names can collide with bundled game projects (${modName}). Select a named mod folder from its mod-development session.`,
        );
      }
      const configured = readState(ctx.cwd).gameDir ? recordedGame(ctx.cwd) : undefined;
      try {
        const manifest = await projectTree(parent, signal);
        const report = await validateProject(parent, manifest, signal, configured?.ok ? configured.streamingAssets : undefined, configured?.ok ? configured.managedDir : undefined);
        if (report.errors.length)
          return failure("INVALID_PROJECT", reportText(report, PROJECT_NEXT));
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

      const game = configured ?? recordedGame(ctx.cwd);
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
        if (error instanceof OccupiedInstallTarget) {
          return failure(
            "TARGET_OCCUPIED",
            boundedText(
              `FAIL: TARGET_OCCUPIED: ${error.message}`,
              "NEXT: Check the existing project's ownership and free the install location before retrying install_mod.",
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
