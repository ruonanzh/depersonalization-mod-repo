import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { basename } from "node:path";
import { Type } from "typebox";
import {
  boundProjectParent,
  InvalidProject,
  MOD_DIR_PARAMETER,
  projectParent,
  projectTree,
  reportText,
  validateProject,
} from "../lib/native-project";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "Check Editor Project",
    description:
      "Check the bound Depersonalization project and return its existing parent folder for the built-in editor. Reads project files in place.",
    promptSnippet: "Locate the bound native project for editor playtesting",
    promptGuidelines: [
      "Use install_mod when the player needs the editor project path. Reopen the same folder after edits.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const input = await projectParent(ctx.cwd, params.modDir);
      const entries = ctx.sessionManager.getEntries();
      if (entries.some((entry) => entry.type === "custom" && entry.customType === "game-helper")) {
        throw new Error("HELPER_READ_ONLY: Select a project from its mod-development session.");
      }
      const parent = await boundProjectParent(ctx.cwd, input, entries);
      try {
        const manifest = await projectTree(parent, signal);
        const report = await validateProject(parent, manifest, signal);
        if (report.errors.length) {
          const text = reportText(report, "NEXT: Correct the reported paths or keys and run validate_mod again.");
          return { content: [{ type: "text", text }], details: { ok: false, reason: "INVALID_PROJECT" } };
        }
        signal?.throwIfAborted();
        const lines = [
          report.partial
            ? `PARTIAL: Editor project at ${parent}. Some ES3 keys could not be checked.`
            : `PASS: Editor project is ready to open at ${parent}.`,
          "NOTE: In the built-in editor, select this folder containing Project_Depersonal.",
          "NOTE: In-game playtesting, Steam publication history, item visibility, and subscription status were not checked.",
        ];
        if (report.partial) lines.push("NEXT: Inspect the reported files in the built-in editor.");
        return {
          content: [{ type: "text", text: reportText(report, lines.join("\n")) }],
          details: {
            ok: !report.partial,
            ...(report.partial ? { reason: "UNCHECKED_PROJECT" } : {}),
            modName: basename(parent),
            targetDir: parent,
            files: manifest.filter((entry) => !entry.directory).length,
          },
        };
      } catch (error) {
        if (error instanceof InvalidProject) {
          const text = `FAIL: ${error.message}\nNEXT: Correct the reported project path and run validate_mod again.`;
          return { content: [{ type: "text", text }], details: { ok: false, reason: "INVALID_PROJECT" } };
        }
        if (signal?.aborted) throw error;
        throw new Error(`PROJECT_READ_FAILED: ${(error as Error).message}`);
      }
    },
  });
}
