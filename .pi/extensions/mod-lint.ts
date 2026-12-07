import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readState } from "../lib/game-paths";
import { recordedGame } from "../lib/native-runtime";
import {
  InvalidProject,
  MOD_DIR_PARAMETER,
  projectParent,
  projectTree,
  reportText,
  validateProject,
} from "../lib/native-project";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "validate_mod",
    label: "Validate Mod",
    description:
      "Read a Depersonalization project to check its directory structure, supported ES3 keys, and room references. Does not change project files. Reports PASS, FAIL, or PARTIAL for the static checks only.",
    promptSnippet: "Check a native Depersonalization project and its room references",
    promptGuidelines: [
      "Use validate_mod after changing the native project. Report gameplay as verified only after the player or a tester observes it in game.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const parent = await projectParent(ctx.cwd, params.modDir);
      try {
        const entries = await projectTree(parent, signal);
        const game = readState(ctx.cwd).gameDir ? recordedGame(ctx.cwd) : undefined;
        const report = await validateProject(parent, entries, signal, game?.ok ? game.streamingAssets : undefined, game?.ok ? game.managedDir : undefined);
        const ok = !report.errors.length && !report.partial;
        const ending = report.errors.length
          ? "NEXT: Correct the reported project paths or keys, then run validate_mod again."
          : report.partial
            ? "PARTIAL: Some ES3 keys could not be checked.\nNEXT: Review the reported files. To verify their effect, test the installed mod in game."
            : `PASS: Static project checks passed for ${parent}.`;
        const text = reportText(report, ending);
        return { content: [{ type: "text", text }], details: { ok, errors: report.errors, warnings: report.warnings, references: report.references } };
      } catch (error) {
        if (error instanceof InvalidProject) {
          const text = `FAIL: ${error.message}\nNEXT: Check that modDir contains Project_Depersonal. Correct the reported path, then run validate_mod again.`;
          return {
            content: [{ type: "text", text }],
            details: { ok: false, errors: [error.message], warnings: [] },
          };
        }
        if (signal?.aborted) throw error;
        throw new Error(`PROJECT_READ_FAILED: ${(error as Error).message}`);
      }
    },
  });
}
