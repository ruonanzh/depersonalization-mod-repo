import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  appIdFor, checkGameDir, checkWorkshopDir, isWorkshopPath, manifestForGame,
  readModRepoConfig, readState, resolveUserPath, workshopPath, workshopSupported,
} from "../lib/game-paths";
import { boundedText } from "../lib/tool-output";
import { workshopItem } from "../lib/workshop";
import { installedHotfix } from "../lib/game-hotfix.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "Check Game Paths",
    description: "Verify a supplied game or Workshop content path, or use the recorded paths. With workshopItemId, report cached Steam subscription and local Workshop installation evidence separately. Reads local files without recording paths.",
    promptSnippet: "Verify game paths or inspect a local Workshop item",
    promptGuidelines: ["Use check_game_paths to recheck a path or to verify Steam installation evidence for a Workshop item."],
    parameters: Type.Object({
      gameDir: Type.Optional(Type.String({ minLength: 1, description: "Game installation directory." })),
      workshopDir: Type.Optional(Type.String({ minLength: 1, description: "Steam Workshop content directory for this app." })),
      workshopItemId: Type.Optional(Type.String({ pattern: "^[1-9][0-9]*$", description: "Steam Workshop item ID. Set this parameter only to check a specific item." })),
    }),
    async execute(_id, params, _signal, _update, ctx) {
      const cfg = readModRepoConfig(ctx.cwd);
      const state = readState(ctx.cwd);
      const appId = appIdFor(cfg);
      const { workshopItemId } = params;
      if (workshopItemId !== undefined && !/^[1-9]\d*$/.test(workshopItemId)) {
        throw new Error("INVALID_WORKSHOP_ITEM_ID: Pass a numeric Steam Workshop item ID.");
      }
      const gameDir = params.gameDir !== undefined ? resolveUserPath(ctx.cwd, params.gameDir) : state.gameDir;
      const inputWorkshop = params.workshopDir !== undefined ? resolveUserPath(ctx.cwd, params.workshopDir) : null;
      // An explicit Workshop path can be checked without validating the remembered game path.
      const game = params.gameDir !== undefined || inputWorkshop === null ? checkGameDir(gameDir, cfg) : null;
      const lines: string[] = [];
      let next: string | undefined;
      if (game?.ok) {
        const build = manifestForGame(game.gameDir, appId)?.buildId;
        lines.push("PASS: gameDir " + game.path + (build ? " (Steam build " + build + ")" : ""));
        lines.push("StreamingAssets: " + game.streamingAssets);
        const { hotfix, uncertain } = installedHotfix(game.streamingAssets);
        lines.push("Managed: " + (hotfix?.codeRoot ?? game.managedDir));
        if (hotfix) lines.push(`Installed hotfix: ${hotfix.appVersion} ${hotfix.branch}, config #${hotfix.configBuildId}, code/assets #${hotfix.codeAssetBuildId}`);
        if (uncertain) lines.push("WARN: Could not verify the installed hotfix. Check the game update and restart the game.");
        lines.push("modInstallDir: " + game.modInstallDir);
      } else if (game) {
        lines.push("FAIL: gameDir - " + game.reason);
        next = "NEXT: run try_set_game_dir to locate the game, or use set_game_dir with its installation path.";
      }
      const associatedWorkshop = gameDir ? workshopPath(gameDir, appId) : null;
      const candidate = inputWorkshop ?? (params.gameDir !== undefined ? associatedWorkshop : state.workshopDir ?? associatedWorkshop);
      const dir = workshopSupported(cfg) && candidate ? checkWorkshopDir(candidate, appId) : null;
      if (dir?.ok) lines.push("PASS: workshopDir " + dir.path);
      else if (dir && !dir.ok) lines.push("WARN: workshopDir " + dir.path + " - " + dir.reason);
      else if (workshopSupported(cfg) && !next) lines.push("WARN: Workshop content directory is unknown.");
      const workshop = workshopSupported(cfg) && workshopItemId
        ? workshopItem(workshopItemId, appId, candidate && isWorkshopPath(candidate, appId) ? candidate : null)
        : null;
      if (workshop) {
        lines.push("NOTE: Workshop item " + workshop.id + ": subscription " + workshop.subscription + "; installation " + workshop.installation + ".");
        if (workshop.manifestPath) lines.push("Steam metadata: " + workshop.manifestPath);
        if (workshop.installation === "installed") lines.push("Installed item path: " + workshop.path);
        if (workshop.staged) lines.push("NOTE: Steam has a staged download directory for this item.");
      }
      return {
        content: [{ type: "text", text: boundedText(lines.join("\n"), next) }],
        details: { ok: !next, checked: { gameDir: game, workshopDir: dir }, modInstallDir: game?.ok ? game.modInstallDir : null, workshop, wroteState: false },
      };
    },
  });
}
