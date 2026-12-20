import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { isFile } from "../lib/game-paths";
import { assetPath, recordPath, resourceKeys, samplePaths, tableNames, tableRecordPaths } from "../lib/native-data";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";
import { searchGameData } from "../lib/search-game-data";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_data",
    label: "Inspect Game Data",
    description: "Read original game data directly from StreamingAssets. Search table contents by text, exact field name, or exact field and value. Search results include full file paths, record IDs, field paths, line numbers, and surrounding lines. List tables and record IDs, read one record as raw text, extract serialized resource keys, or list built-in and bundled ModuleForm.txt paths. This tool reads files without creating an index on disk.",
    promptSnippet: "Search original game data by text, field, or value with file paths and context. Read records and find resource keys and module sample paths.",
    promptGuidelines: [
      "Use inspect_game_data with action=tables or ids to find original table and record names. Use action=record for exact fields and raw values.",
      "Use inspect_game_data with action=samples to find shipped module paths. When reading ES3, preserve its raw text and unknown fields.",
      "Use inspect_game_data action=search with query to find text, IDs, resource keys, or paths across original game tables. Use field to find an exact field name. Add value to find records with a specific field value.",
      "Use inspect_game_data action=search to search original game records. To search one record, pass both table and id. For example, use {\"action\":\"search\",\"table\":\"Buff\",\"id\":\"1\",\"field\":\"Duration\"}. Keep the same table and id when you change from query to field. To search an entire table, pass table without id. To search all tables, do not pass table or id.",
      "Use the field paths returned by inspect_game_data action=search to distinguish nested fields with the same name. Paths start at $ and use zero-based array indexes. Use context to inspect surrounding lines and action=record to verify the complete record. A matching value alone does not prove a reference relationship.",
      "Use find_game_asset to discover assets by category. Use inspect_game_data action=resources to list serialized resource keys in the registry or one record. Use action=search to find where a key appears in original game tables.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("tables"), Type.Literal("ids"), Type.Literal("record"), Type.Literal("search"), Type.Literal("resources"), Type.Literal("samples")]),
      table: Type.Optional(Type.String({ description: "Exact table name under StreamingAssets/Game, for example Item, Buff, Charator, or MOD_GlobalData.txt. For search, pass this parameter when the table is known. Without table, the tool searches all original game tables." })),
      id: Type.Optional(Type.String({ description: "The record filename with or without the .txt extension. To search one record, pass both table and id. For example, use table=\"Buff\" and id=\"1\" to search Buff/1.txt. Without id, the tool searches all records in the table." })),
      query: Type.Optional(Type.String({ description: "Case-insensitive substring for search, tables, ids, resources, and samples. For search, pass either query or field. Resource paths match both plain and escaped forward slashes." })),
      field: Type.Optional(Type.String({ description: "Exact, case-sensitive field name to search at any nesting level, for example MythicalId, Duration, or IconPathReference. Pass either field or query." })),
      value: Type.Optional(Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()], {
        description: "Exact scalar value to match with field. Accepts a string, number, boolean, or null. Matching preserves the value type. To find all occurrences of the field, do not pass value.",
      })),
      // pi-schema coerces integer inputs by truncating fractions before validation.
      context: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: 5, description: "Number of lines before and after each matching line for search. Use 0 to return matching lines only. Default 2, maximum 5." })),
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, maximum: 200, description: "Maximum matching lines for search (default 20) or list entries for tables, ids, resources, and samples (default 50). Maximum 200. Context lines do not count toward this limit. For action=record, do not pass limit." })),
    }, { additionalProperties: false }),
    async execute(_id, params, _signal, _update, ctx) {
      const { action, table, id, query } = params;
      const allowed = {
        tables: ["query", "limit"], samples: ["query", "limit"],
        ids: ["table", "query", "limit"], record: ["table", "id"],
        search: ["table", "id", "query", "field", "value", "context", "limit"],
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
        const { field, value, context } = params;
        if (value !== undefined && field === undefined) throw new Error("MISSING_SEARCH_FIELD: Pass field when filtering by value.");
        if (query === undefined && field === undefined) throw new Error("MISSING_SEARCH_TERM: Pass either query or field.");
        if (query !== undefined && field !== undefined) throw new Error("INVALID_SEARCH_TERM: Pass either query or field, not both.");
        if (query !== undefined && !query.trim()) throw new Error("INVALID_SEARCH_QUERY: Pass non-empty search text.");
        if (field !== undefined && (typeof field !== "string" || !field.trim())) throw new Error("INVALID_SEARCH_FIELD: Pass a non-empty field name.");
        if (value !== undefined && value !== null && typeof value !== "boolean" && typeof value !== "string" && !Number.isFinite(value)) {
          throw new Error("INVALID_SEARCH_VALUE: Pass a string, number, boolean, or null.");
        }
        if (context !== undefined && (!Number.isInteger(context) || context < 0 || context > 5)) throw new Error("INVALID_DATA_PARAMETER: context");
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

      const game = recordedGame(ctx.cwd);
      if (!game.ok) {
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      }
      const assets = game.streamingAssets;
      if (action === "search") return searchGameData(assets, params, _signal);
      const limit = params.limit ?? 50;
      const matching = (value: string): boolean => !query || value.toLowerCase().includes(query.toLowerCase());
      const list = (entries: string[], scope = assets, complete = true) => {
        const matches = entries.filter(matching);
        const shown = matches.slice(0, limit);
        const lines = [
          (complete ? "PASS: " : "PARTIAL: stopped at an unreadable string. ") + shown.length + " of " + matches.length + " " + action + " matches.",
          "Source: " + scope,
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
        content: [{ type: "text" as const, text: boundedText("WARN: " + text) }],
        details: { ok: false, reason },
      });
      if (action === "tables") return list(tableNames(assets), join(assets, "Game"));
      if (action === "samples") return list(samplePaths(assets).map((path) => assetPath(assets, path)));
      if (action === "ids") {
        const paths = tableRecordPaths(assets, table!);
        if (!paths.length && !tableNames(assets).includes(table!)) {
          return miss("TABLE_NOT_FOUND", "table was not found under StreamingAssets/Game: " + table);
        }
        return list(paths.map((path) => basename(path)), join(assets, "Game", table!));
      }
      const file = table ? recordPath(assets, table, id) : join(assets, "InternalConfigure.txt");
      if (!file || !isFile(file)) {
        if (table) return miss("GAME_DATA_NOT_FOUND", "no record under StreamingAssets/Game for table=" + table + (id ? " id=" + id : ""));
        return failure("GAME_DATA_NOT_FOUND", "StreamingAssets/InternalConfigure.txt is missing.", "verify the game installation or specify a table and record to scan.");
      }
      if (action === "resources") {
        const { keys, complete } = resourceKeys(file);
        return list(keys, file, complete);
      }
      return {
        content: [{ type: "text", text: boundedText("PASS: read original record.\nSource: " + file + "\n" + readFileSync(file, "utf8")) }],
        details: { ok: true, file, action },
      };
    },
  });
}
