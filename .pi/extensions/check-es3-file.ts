import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { recordedGame } from "../lib/native-runtime";
import { Type } from "typebox";
import {
  boundProjectParent,
  checkEs3File,
  configDir,
  es3ConfigRelativePath,
  es3FileReportText,
  isSafeSegment,
  MOD_DIR_PARAMETER,
  PROJECT_NAME,
  projectParent,
} from "../lib/native-project";

const invalidPath = "INVALID_ES3_PATH: Use a Config-relative ES3 path and a candidate path inside the bound mod.";

function deliveryLinks(parent: string, configFile: string) {
  const name = basename(configFile);
  const href = [PROJECT_NAME, ...configFile.split("/")].map(encodeURIComponent).join("/");
  const label = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return [
    "Include this file in the Mod Page and your final reply if you changed it. Read mod-page before delivery.",
    `Mod Page HTML: <a href="../${href}">${label}</a>`,
    "Show this file in your final chat reply. Replace the label with the file's Chinese display name. Keep the link unchanged.",
    `[中文名称](<your_mods/${encodeURIComponent(basename(parent))}/${href}>)`,
  ].join("\n");
}

async function readBoundFile(parent: string, path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  try {
    const requested = join(...path.split("/"));
    const actual = await realpath(join(parent, requested));
    if (relative(parent, actual) !== requested || !(await lstat(actual)).isFile()) return undefined;
    return await readFile(actual, { encoding: "utf8", signal });
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error("ES3_FILE_READ_FAILED: " + (error instanceof Error ? error.message : String(error)));
  }
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_es3_file",
    label: "Check ES3 File",
    description:
      "Check one ES3 configuration file or candidate in the bound mod. Reports file-local checks without writing files or resolving cross-file references.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      file: Type.String({ minLength: 1, description: "ES3 file path relative to Assets/Resources/Config." }),
      candidate: Type.Optional(Type.String({
        minLength: 1,
        description: "Optional candidate file path relative to the bound mod directory.",
      })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const file = es3ConfigRelativePath(params.file);
      const candidate = params.candidate?.replaceAll("\\", "/");
      if (!file || (candidate !== undefined && !candidate.split("/").every(isSafeSegment))) throw new Error(invalidPath);
      const parent = await boundProjectParent(ctx.cwd, await projectParent(ctx.cwd, params.modDir), ctx.sessionManager.getEntries());
      const configFile = configDir + "/" + file;
      const source = await readBoundFile(parent, candidate ?? PROJECT_NAME + "/" + configFile, signal);
      if (source === undefined) throw new Error(invalidPath);
      const game = recordedGame(ctx.cwd);
      const report = checkEs3File(configFile, source, game.ok ? game.managedDir : undefined);
      const ok = !report.errors.length && !report.partial;
      const text = es3FileReportText(report);
      return {
        content: [{ type: "text", text: ok && candidate === undefined ? text + "\n" + deliveryLinks(parent, configFile) : text }],
        details: { ok, ...report },
      };
    },
  });
}
