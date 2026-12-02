import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, realpath, rename, rm } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { Type } from "typebox";
import {
  DELIVERY_DIR,
  InvalidProject,
  MOD_DIR_PARAMETER,
  PROJECT_NAME,
  type ProjectEntry,
  projectForDelivery,
  projectParent,
  projectTree,
  reportText,
  statIfPresent,
  validateProject,
} from "../lib/native-project";

async function deliveryRoot(parent: string): Promise<string> {
  const directory = join(parent, DELIVERY_DIR);
  try {
    await mkdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw new Error(`DELIVERY_IO_FAILED: ${(error as Error).message}`);
    }
  }
  if (
    !(await statIfPresent(directory))?.isDirectory() ||
    relative(parent, await realpath(directory)) !== DELIVERY_DIR
  ) {
    throw new Error(`INVALID_DELIVERY_DIR: ${directory} must be a real directory inside the bound mod.`);
  }
  return directory;
}

async function copyProject(
  parent: string,
  outputParent: string,
  entries: ProjectEntry[],
  signal?: AbortSignal,
): Promise<number> {
  const source = join(parent, PROJECT_NAME);
  const target = join(outputParent, PROJECT_NAME);
  await mkdir(target);
  let files = 0;
  for (const entry of entries) {
    signal?.throwIfAborted();
    const from = join(source, entry.path);
    const to = join(target, entry.path);
    const stat = await lstat(from);
    if (
      relative(from, await realpath(from)) !== "" ||
      stat.isSymbolicLink() ||
      (entry.directory ? !stat.isDirectory() : !stat.isFile())
    ) {
      throw new InvalidProject(`Project path changed or became a link during copy: ${entry.path}.`);
    }
    if (entry.directory) {
      await mkdir(to);
      continue;
    }
    await copyFile(from, to, constants.COPYFILE_EXCL);
    const after = await lstat(from);
    if (
      !after.isFile() ||
      stat.dev !== after.dev ||
      stat.ino !== after.ino ||
      stat.mtimeMs !== after.mtimeMs ||
      stat.size !== after.size ||
      relative(from, await realpath(from)) !== ""
    ) {
      throw new InvalidProject(`Project file changed during copy: ${entry.path}.`);
    }
    files++;
  }
  return files;
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "Prepare Editor Project",
    description:
      "Prepare a standalone Depersonalization editor project inside the session's bound mod directory. Copies native project files, skips uploader metadata and private files, and creates a fresh delivery folder per call. Reports the folder to open in the editor. Steam publishing and installation are separate actions.",
    promptSnippet: "Prepare a separate native project for editor playtesting",
    promptGuidelines: [
      "Use install_mod to hand off a validated editor project from the bound mod directory. Report playtesting or a Steam installation only after observing that event.",
      "For follow-up questions about a delivered copy, carry forward its reported validation status (PASS or PARTIAL). A Workshop status inquiry uses read-only evidence. steam_workshop_prepare creates publishing directories and requires a request to prepare publication.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const input = await projectParent(ctx.cwd, params.modDir);
      const entries = ctx.sessionManager.getEntries();
      if (entries.some((entry) => entry.type === "custom" && entry.customType === "game-helper")) {
        throw new Error("HELPER_READ_ONLY: Prepare a delivery project from a mod-development session.");
      }
      const parent = await projectForDelivery(ctx.cwd, input, entries);
      let staging: string | undefined;
      try {
        const manifest = await projectTree(parent, signal);
        const directory = await deliveryRoot(parent);
        staging = await mkdtemp(join(directory, ".staging-"));
        const files = await copyProject(parent, staging, manifest, signal);
        const report = await validateProject(staging, manifest, signal);
        if (report.errors.length) {
          const text = reportText(
            report,
            "NEXT: Run validate_mod and correct the reported paths or keys before preparing the project.",
          );
          return {
            content: [{ type: "text", text }],
            details: { ok: false, reason: "INVALID_PROJECT" },
          };
        }
        signal?.throwIfAborted();
        const targetDir = join(directory, basename(staging).replace(".staging-", "project-"));
        await rename(staging, targetDir);
        staging = undefined;
        const facts = [
          "NOTE: The copy contains Project_Depersonal with uploader metadata and reserved private paths excluded.",
          `NOTE: In the built-in editor, select the folder containing ${PROJECT_NAME}.`,
          "NOTE: For a playable module, select the module and room before the playtest. For table changes, check the edited entry through its game feature.",
          "NOTE: This call created a local editor copy. In-game playtesting, Steam publication history, item visibility, and subscription status were not checked. The author can verify a Workshop item in their published files.",
        ];
        const text = reportText(
          report,
          report.partial
            ? [
                `PARTIAL: Prepared an editor project at ${targetDir} (${files} files). Some ES3 keys could not be checked.`,
                ...facts,
                "NEXT: Inspect the reported files in the built-in editor before reporting validation or playtest success.",
              ].join("\n")
            : [`PASS: Prepared an editor project at ${targetDir} (${files} files).`, ...facts].join("\n"),
        );
        return {
          content: [{ type: "text", text }],
          details: {
            ok: !report.partial,
            ...(report.partial ? { reason: "UNCHECKED_PROJECT" } : {}),
            modName: basename(parent),
            targetDir,
            files,
          },
        };
      } catch (error) {
        if (error instanceof InvalidProject) {
          const text = `FAIL: ${error.message}\nNEXT: Run validate_mod and correct the reported project path, then retry install_mod.`;
          return { content: [{ type: "text", text }], details: { ok: false, reason: "INVALID_PROJECT" } };
        }
        if (
          signal?.aborted ||
          (error as Error).message.startsWith("INVALID_DELIVERY_DIR:") ||
          (error as Error).message.startsWith("DELIVERY_IO_FAILED:")
        )
          throw error;
        throw new Error(`DELIVERY_IO_FAILED: ${(error as Error).message}`);
      } finally {
        if (staging) await rm(staging, { recursive: true, force: true });
      }
    },
  });
}
