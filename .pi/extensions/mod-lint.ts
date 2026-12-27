import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { candidateIndex } from "../lib/candidate-index.ts";
import { checkLocalization, InvalidLocalizationFile } from "../lib/localization-check";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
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
      'Read a Depersonalization project to check its directory structure, supported ES3 keys, and room references. Does not change project files. Reports PASS, FAIL, or PARTIAL for the static checks only. Pass localizationFiles to check simplified Chinese localization for the listed configuration files.',
    promptSnippet: "Check a native Depersonalization project and its room references",
    promptGuidelines: [
      "Use validate_mod after changing the native project. Report gameplay as verified only after the player or a tester observes it in game.",
    ],
    parameters: Type.Object({
      installed: Type.Optional(Type.Boolean({ description: "Optional. Set true to check installed game and DLC files instead of the repository snapshot." })),
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      localizationFiles: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1,
        description: "Config-relative .txt paths that require simplified Chinese localization." })),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const parent = await projectParent(ctx.cwd, params.modDir);
      try {
        const entries = await projectTree(parent, signal);
        const game = params.installed === true ? recordedGame(ctx.cwd) : undefined;
        if (game && !game.ok)
          return {
            content: [{ type: "text" as const, text: gameNotReady(game.reason) }],
            details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND", errors: [], warnings: [] },
          };
        const missingPortraits = new Set<string>();
        const report = await validateProject(parent, entries, signal, game?.ok ? game.streamingAssets : undefined,
          game?.ok ? game.managedDir : undefined, missingPortraits);
        const ok = !report.errors.length && !report.partial;
        const localization = params.localizationFiles ? await checkLocalization(parent, entries, params.localizationFiles, signal) : undefined;
        if (localization) {
          for (const { file, fields } of localization.missing) {
            report.warnings.push(`LOCALIZATION_CHINESE_MISSING: ${file} is missing simplified Chinese for ${fields.join(", ")}.`);
          }
          if (localization.unverified.length) {
            report.warnings.push(`LOCALIZATION_UNVERIFIED: Could not verify simplified Chinese in ${localization.unverified.join(", ")}.`);
          }
        }
        const ending = report.errors.length
          ? "NEXT: Correct the reported project paths or keys, then run validate_mod again."
          : report.partial
            ? "PARTIAL: Some ES3 keys could not be checked.\nNEXT: Review the reported files. To verify their effect, test the installed mod in game."
            : `PASS: Static project checks passed for ${parent}.`;
        const keys = [...missingPortraits].sort().map(key => /[\s,"]/.test(key) ? JSON.stringify(key) : key);
        const notes = keys.length ? [`NPC models ${keys.join(", ")} have no default portrait.`] : [];
        const snapshot = game ? undefined : candidateIndex();
        const extra = notes.map(note => "NOTE: " + note);
        if (snapshot) {
          extra.push("NOTE: Snapshot " + snapshot.build + " only. Installed files and DLC availability are unverified.");
        }
        if (report.usesMDJX) extra.push("NOTE: This mod references MDJX. Verify that players have this DLC.");
        const text = reportText(report, ending, extra);
        return { content: [{ type: "text", text }], details: { ok, errors: report.errors, warnings: report.warnings, references: report.references,
          usesMDJX: !!report.usesMDJX, ...(snapshot ? { snapshotBuild: snapshot.build } : {}),
          ...(notes.length ? { notes } : {}), ...(localization ? { localization } : {}) } };
      } catch (error) {
        if (error instanceof InvalidLocalizationFile) throw error;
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
