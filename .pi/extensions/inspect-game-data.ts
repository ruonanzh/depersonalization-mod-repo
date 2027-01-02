import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { isFile } from "../lib/game-paths";
import { assetPath, recordPath, resourceKeys, samplePaths, tableNames, tableRecordPaths } from "../lib/native-data";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";
import { searchGameData } from "../lib/search-game-data";
import { boundProjectParent, projectParent, sessionModPath } from "../lib/native-project";
import { configSourceLine } from "../lib/game-config-files.ts";

const MAX_CONTEXT = 80;

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_data",
    label: "Inspect Game Data",
    description: "Search ES3 files in the bound mod, the game, its configuration hotfixes, or MDJX. Use search with source and file to find matches anywhere in one file. Read original table records, list resource keys or locate module samples.",
    promptSnippet: "Search complete ES3 files by text or field. Return matching lines and paths.",
    promptGuidelines: [
      "Use inspect_game_data action=samples to locate module and room examples. Its query filters ModuleForm.txt paths. Check each path to identify its source. Files under ExtraUGCProject can belong to local mods.",
      "Use inspect_game_data action=search with source=mod and file to find fields or references in a known mod file. Without source, search uses the original game tables. Set table and id for one record.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("tables"), Type.Literal("ids"), Type.Literal("record"), Type.Literal("search"), Type.Literal("resources"), Type.Literal("samples")], { description: "tables lists tables, ids lists record filenames, record reads raw text, search matches ES3 contents, resources lists keys, and samples lists module paths." }),
      source: Type.Optional(Type.Union([Type.Literal("game"), Type.Literal("base"), Type.Literal("hotfix"), Type.Literal("mdjx"), Type.Literal("mod")], { description: "For search, select game (with active config hotfixes), base (original files), hotfix (patch files only), mdjx or mod (bound project). Without source, search uses table and id or all original tables." })),
      file: Type.Optional(Type.String({ description: "Search one file relative to the selected source. For mod, you can pass the file from find_game_asset. Use source with file or directory instead of table and id." })),
      directory: Type.Optional(Type.String({ description: "Search this directory and its subdirectories. Use a path relative to the selected source. Without file or directory, search the entire selected source." })),
      offset: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, description: "For search, start at 0. Use next_offset from the previous result with the same search." })),
      table: Type.Optional(Type.String({ description: "Optional. Exact table directory or standalone .txt filename under Game/. Required for ids, record and any id. For resources, the default source is InternalConfigure.txt." })),
      id: Type.Optional(Type.String({ description: "Optional. Record filename with or without .txt. Requires table. Required for record and resources when table is a directory. Restricts search to one record." })),
      query: Type.Optional(Type.String({ description: "Optional. Case-insensitive substring for tables, ids, search, resources or samples. For search, supply exactly one of query and field." })),
      field: Type.Optional(Type.String({ description: "Optional. Exact case-sensitive field name at any nesting level. For search only, mutually exclusive with query." })),
      value: Type.Optional(Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()], {
        description: "Optional. Exact typed scalar for search. Requires field. Accepts a string, number, boolean or null.",
      })),
      // pi-schema coerces integer inputs by truncating fractions before validation.
      context: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: MAX_CONTEXT, description: "Optional. Lines before and after each search match. Defaults to 2. Keep context at 30 lines or fewer." })),
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, maximum: 200, description: "Optional. Maximum matches or list entries, 1 to 200. Defaults to 20 for search and 50 for lists. Excludes context lines. Unavailable for record." })),
    }, { additionalProperties: false }),
    async execute(_id, params, _signal, _update, ctx) {
      const { action, table, id, query } = params;
      const allowed = {
        tables: ["query", "limit"], samples: ["query", "limit"],
        ids: ["table", "query", "limit"], record: ["table", "id"],
        search: ["table", "id", "source", "file", "directory", "offset", "query", "field", "value", "context", "limit"],
        resources: ["table", "id", "query", "limit"],
      };
      if (!Object.hasOwn(allowed, action)) throw new Error("INVALID_DATA_PARAMETER: action");
      const invalid = Object.entries(params).find(([key, value]) => value !== undefined && key !== "action" && !allowed[action].includes(key));
      if (action === "record" && invalid?.[0] === "limit") {
        throw new Error("INVALID_DATA_PARAMETER: record does not accept limit. Remove limit to read the complete record, or use search to inspect matching lines.");
      }
      if (invalid) throw new Error("INVALID_DATA_PARAMETER: " + invalid[0]);
      if (params.limit !== undefined && (!Number.isInteger(params.limit) || params.limit < 1 || params.limit > 200)) {
        throw new Error("INVALID_DATA_PARAMETER: limit");
      }
      if (query !== undefined && typeof query !== "string") throw new Error("INVALID_DATA_PARAMETER: query");
      if (action === "search") {
        const { field, value, context, source, file, directory, offset } = params;
        if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0)) throw new Error("INVALID_DATA_PARAMETER: offset");
        if (source === undefined ? file !== undefined || directory !== undefined
          : table !== undefined || id !== undefined || (file !== undefined && directory !== undefined)) {
          throw new Error("INVALID_SEARCH_SCOPE: Use source with file or directory. Use table and id only without source.");
        }
        if (value !== undefined && field === undefined) throw new Error("MISSING_SEARCH_FIELD: Pass field when filtering by value.");
        if (query === undefined && field === undefined) throw new Error("MISSING_SEARCH_TERM: Pass either query or field.");
        if (query !== undefined && field !== undefined) throw new Error("INVALID_SEARCH_TERM: Pass either query or field, not both.");
        if (query !== undefined && !query.trim()) throw new Error("INVALID_SEARCH_QUERY: Pass non-empty search text.");
        if (field !== undefined && (typeof field !== "string" || !field.trim())) throw new Error("INVALID_SEARCH_FIELD: Pass a non-empty field name.");
        if (value !== undefined && value !== null && typeof value !== "boolean" && typeof value !== "string" && !Number.isFinite(value)) {
          throw new Error("INVALID_SEARCH_VALUE: Pass a string, number, boolean, or null.");
        }
        if (context !== undefined && (!Number.isInteger(context) || context < 0 || context > MAX_CONTEXT)) throw new Error("INVALID_DATA_PARAMETER: context");
      }
      for (const value of [table, id]) {
        if (value !== undefined && (typeof value !== "string" || !value.trim() || value === "." || value === ".." || /[\\/:\x00-\x1f]/.test(value))) {
          throw new Error("INVALID_DATA_KEY: Pass a single table name or record ID.");
        }
      }
      if (["ids", "record"].includes(action) && !table) throw new Error("MISSING_TABLE: Pass the table name from inspect_game_data action=tables.");
      if (action === "record" && !table?.endsWith(".txt") && !id) throw new Error("MISSING_RECORD_ID: Pass a record ID from inspect_game_data action=ids.");
      if ((action === "resources" || action === "search") && id !== undefined && !table) throw new Error("MISSING_TABLE: Pass the table containing the record.");
      if (action === "resources" && table && !table.endsWith(".txt") && !id) throw new Error("MISSING_RECORD_ID: Pass a record ID to read its resource keys.");

      if (action === "search" && params.source === "mod") {
        const entries = ctx.sessionManager?.getEntries() ?? [];
        const bound = sessionModPath(entries);
        if (!bound) throw new Error("MOD_DIRECTORY_REQUIRED: Open the mod-development session bound to this project.");
        const parent = await boundProjectParent(ctx.cwd, await projectParent(ctx.cwd, bound), entries);
        return searchGameData(undefined, params, _signal, parent);
      }
      const game = recordedGame(ctx.cwd);
      if (!game.ok) {
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      }
      const assets = game.streamingAssets;
      if (action === "search") return searchGameData(assets, params, _signal);
      const config = action === "resources" && !table ? "" : configSourceLine(assets);
      const limit = params.limit ?? 50;
      const matching = (value: string): boolean => !query || value.toLowerCase().includes(query.toLowerCase());
      const list = (entries: string[], scope = assets, complete = true) => {
        const matches = entries.filter(matching);
        const shown = matches.slice(0, limit);
        const lines = [
          (complete ? "PASS: " : "PARTIAL: stopped at an unreadable string. ") + shown.length + " of " + matches.length + " " + action + " matches.",
          "Source: " + scope,
          ...(config ? [config] : []),
          ...shown,
        ];
        if (shown.length < matches.length) lines.push("NOTE: narrow the list with query.");
        return {
          content: [{ type: "text" as const, text: boundedText(lines.join("\n"), complete ? undefined : "NEXT: verify the source file and repeat the resource scan.") }],
          details: { ok: complete, action, count: matches.length, entries: shown },
        };
      };
      const failure = (reason: string, text: string, next: string) => ({
        content: [{ type: "text" as const, text: boundedText("FAIL: " + text, "NEXT: " + next) }],
        details: { ok: false, reason },
      });
      const miss = (reason: string, text: string) => ({
        content: [{ type: "text" as const, text: boundedText("WARN: " + text + (config ? "\n" + config : "")) }],
        details: { ok: false, reason },
      });
      if (action === "tables") return list(tableNames(assets), join(assets, "Game"));
      if (action === "samples") return list(samplePaths(assets).map((path) => assetPath(assets, path)));
      if (action === "ids") {
        const paths = tableRecordPaths(assets, table!);
        if (!paths.length && !tableNames(assets).includes(table!)) {
          return miss("TABLE_NOT_FOUND", "table was not found in installed game data: " + table);
        }
        return list(paths.map((path) => basename(path)), join(assets, "Game", table!));
      }
      const file = table ? recordPath(assets, table, id) : join(assets, "InternalConfigure.txt");
      if (!file || !isFile(file)) {
        if (table) return miss("GAME_DATA_NOT_FOUND", "no record in installed game data for table=" + table + (id ? " id=" + id : ""));
        return failure("GAME_DATA_NOT_FOUND", "StreamingAssets/InternalConfigure.txt is missing.", "verify the game installation or specify a table and record to scan.");
      }
      if (action === "resources") {
        const { keys, complete } = resourceKeys(file);
        return list(keys, file, complete);
      }
      return {
        content: [{ type: "text", text: boundedText("PASS: read original record.\nSource: " + file + "\n" + (config ? config + "\n" : "") + readFileSync(file, "utf8")) }],
        details: { ok: true, file, action },
      };
    },
  });
}
