import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { relative, resolve } from "node:path";
import { inspectDelivery, type DeliveryPageIssue } from "../lib/delivery-page-check";
import { diffDeliverySnapshots, readDeliverySnapshot, type DeliveryChanges, type DeliverySnapshot } from "../lib/delivery-snapshot";
import { candidateIndex } from "../lib/candidate-index.ts";
import { checkLocalization, InvalidLocalizationFile } from "../lib/localization-check";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import {
  InvalidProject,
  MOD_DIR_PARAMETER,
  boundProjectParent,
  configDir,
  isSafeSegment,
  projectParent,
  projectTree,
  reportText,
  sessionModPath,
  validateProject,
} from "../lib/native-project";

type Baseline = { parent: string; snapshot: DeliverySnapshot | null } | { parent: null };
type DeliveryResult = { ok: boolean; changes?: DeliveryChanges; warnings: string[] };

function deliveryWarning(issue: DeliveryPageIssue, summary: string | undefined): string {
  switch (issue.kind) {
    case "summary-missing": return summary ? `DELIVERY_SUMMARY_MISSING: ${summary}` :
      'DELIVERY_SUMMARY_MISSING: Create the completion overview in .preview/ with <main data-page-type="delivery">.';
    case "summary-unclear": return 'DELIVERY_SUMMARY_UNCLEAR: Mark exactly one overview with <main data-page-type="delivery"> or pass deliveryPage.';
    case "editor-missing": return `DELIVERY_PAGE_MISSING: ${issue.path}`;
    case "entry-missing": return `DELIVERY_LINK_MISSING: ${summary} has no link to the editor for ${issue.path}.`;
    case "entry-deleted": return `DELIVERY_LINK_STALE: ${summary} still links to the editor for deleted ${issue.path}.`;
    case "broken-link": return `DELIVERY_LINK_BROKEN: ${issue.page} links to ${issue.path}. Use an existing same-directory file.`;
    case "back-link-missing": return `DELIVERY_BACK_LINK_MISSING: ${issue.page} has no return link to ${issue.path}.`;
    case "binding-invalid": return `DELIVERY_BINDING_INVALID: ${issue.page}: ${issue.path}. Use a supported field with a unique, nonempty name.`;
    case "css-invalid": return `DELIVERY_CSS_INVALID: ${issue.page}: ${issue.path}.`;
    case "room-preview-missing": return `DELIVERY_ROOM_PREVIEW_INVALID: ${issue.page} is missing the configured text-room background for ${issue.path}.`;
    case "room-preview-mismatch": return `DELIVERY_ROOM_PREVIEW_INVALID: ${issue.page} uses an image other than the configured text-room background for ${issue.path}.`;
    case "room-preview-unverified": return `DELIVERY_ROOM_PREVIEW_INVALID: Could not verify the configured text-room background for ${issue.path} on ${issue.page}.`;
  }
}

export default function (pi: ExtensionAPI) {
  const baselines = new Map<string, Baseline>();

  pi.on("before_agent_start", async (_event, ctx) => {
    const id = ctx.sessionManager.getSessionId();
    const entries = ctx.sessionManager.getEntries();
    const modPath = sessionModPath(entries);
    const previous = baselines.get(id);
    if (!modPath) {
      baselines.set(id, { parent: null });
      return;
    }
    const parent = resolve(ctx.cwd, modPath);
    if (previous?.parent === parent) return;
    if (previous?.parent === null) {
      baselines.set(id, { parent, snapshot: new Map() });
      return;
    }
    const baseline: Baseline = { parent, snapshot: null };
    baselines.set(id, baseline);
    try {
      const bound = await boundProjectParent(ctx.cwd, parent, entries);
      baseline.snapshot = await readDeliverySnapshot(bound);
    } catch {
      // A missing baseline is reported only when delivery is explicitly checked.
    }
  });

  pi.on("session_shutdown", (_event, ctx) => {
    baselines.delete(ctx.sessionManager.getSessionId());
  });

  pi.registerTool({
    name: "validate_mod",
    label: "Validate Mod",
    description:
      'Read a Depersonalization project to check its directory structure, supported ES3 keys, and room references. Does not change project files. Reports PASS, FAIL, or PARTIAL for the static checks only. For changed configurations with editors in the bound mod, validation looks for one overview marked with <main data-page-type="delivery">. Pass deliveryPage to select the overview explicitly. Delivery checks cover editor pages, links, field bindings, basic CSS, and room previews. Pass localizationFiles to check simplified Chinese localization for the listed configuration files.',
    promptSnippet: "Check a native Depersonalization project and its room references",
    promptGuidelines: [
      "Use validate_mod after changing the native project. Report gameplay as verified only after the player or a tester observes it in game.",
    ],
    parameters: Type.Object({
      installed: Type.Optional(Type.Boolean({ description: "Optional. Set true to check installed game and DLC files instead of the repository snapshot." })),
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      deliveryPage: Type.Optional(Type.String({ minLength: 1,
        description: "Completion overview path relative to the bound mod, for example .preview/index.modpage.html." })),
      localizationFiles: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1,
        description: "Config-relative .txt paths that require simplified Chinese localization." })),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      let parent = await projectParent(ctx.cwd, params.modDir);
      const given = params.deliveryPage;
      let summary: string | undefined;
      if (given !== undefined) {
        const match = /^\.preview\/([^/]+\.modpage\.html)$/i.exec(given);
        if (!match || !isSafeSegment(match[1]))
          throw new Error("INVALID_DELIVERY_PAGE: Use a .preview/<file>.modpage.html path relative to the bound mod.");
        summary = match[1];
        parent = await boundProjectParent(ctx.cwd, parent, ctx.sessionManager.getEntries());
      }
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
        let delivery: DeliveryResult | undefined;
        const modPath = summary || baselines.size ? sessionModPath(ctx.sessionManager.getEntries()) : undefined;
        const binding = modPath && resolve(ctx.cwd, modPath);
        // Missing game data can leave a project PARTIAL while its local pages are still checkable.
        if (binding && (summary || (!report.errors.length && relative(binding, parent) === ""))) {
          const id = ctx.sessionManager.getSessionId();
          const baseline = baselines.get(id);
          if (!summary) parent = await boundProjectParent(ctx.cwd, parent, ctx.sessionManager.getEntries());
          const before = baseline?.parent === null ? new Map<string, string>() :
            baseline?.parent === binding ? baseline.snapshot : null;
          const current = before ? await readDeliverySnapshot(parent, entries, signal).catch(error => {
            if (signal?.aborted) throw error;
            return null;
          }) : null;
          const changes = before && current ? diffDeliverySnapshots(before, current) : undefined;
          const configPrefix = configDir + "/";
          const configFiles = new Set(entries.filter(entry => !entry.directory && entry.path.startsWith(configPrefix))
            .map(entry => entry.path.slice(configPrefix.length)));
          const result = await inspectDelivery(parent, changes ? [
            ...changes.added.map(path => ({ path, kind: "added" as const })),
            ...changes.modified.map(path => ({ path, kind: "modified" as const })),
            ...changes.deleted.map(path => ({ path, kind: "deleted" as const })),
          ] : [], summary, signal, { configFiles, gameAssets: game?.ok ? game.streamingAssets : undefined });
          if (result) {
            const path = result.summary && ".preview/" + result.summary;
            const warnings = [...new Set(result.issues.map(issue => deliveryWarning(issue, path)))];
            if (!changes) warnings.unshift("DELIVERY_SNAPSHOT_UNAVAILABLE: The configuration baseline is unavailable.");
            delivery = { ok: ok && warnings.length === 0, ...(changes ? { changes } : {}), warnings };
            if (delivery.ok && current && baselines.get(id) === baseline) baselines.set(id, { parent: binding, snapshot: current });
            report.warnings.push(...delivery.warnings);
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
          ...(notes.length ? { notes } : {}), ...(delivery ? { delivery } : {}), ...(localization ? { localization } : {}) } };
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
