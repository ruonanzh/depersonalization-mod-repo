import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { isFile } from "../lib/game-paths";
import { assetPath, recordPath, resourceKeys, samplePaths, tableNames, tableRecordPaths } from "../lib/native-data";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_data",
    label: "Inspect Game Data",
    description: "Read original data directly from the game's StreamingAssets. List tables, list IDs in a table, read one record as raw text, find serialized resource Key fields, or list built-in and bundled ModuleForm.txt paths. This tool reads files without creating an index on disk.",
    promptSnippet: "Find original tables, records, resource keys, and module sample paths",
    promptGuidelines: [
      "Use inspect_game_data with action=tables or ids to find original table and record names. Use action=record for exact fields and raw values.",
      "Use inspect_game_data with action=samples to find shipped module paths. When reading ES3, preserve its raw text and unknown fields.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("tables"), Type.Literal("ids"), Type.Literal("record"), Type.Literal("resources"), Type.Literal("samples")]),
      table: Type.Optional(Type.String({ description: "Exact name under StreamingAssets/Game, for example Charator, CharacterCreation, or MOD_GlobalData.txt." })),
      id: Type.Optional(Type.String({ description: "Exact record filename stem, or the filename including .txt." })),
      query: Type.Optional(Type.String({ description: "Case-insensitive substring for tables, ids, resources, and samples." })),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, description: "Maximum list entries (default 50). Narrow a longer list with query." })),
    }),
    async execute(_id, params, _signal, _update, ctx) {
      const { action, table, id, query, limit = 50 } = params;
      for (const value of [table, id]) {
        if (value !== undefined && (!value.trim() || value === "." || value === ".." || /[\\/:\x00-\x1f]/.test(value))) {
          throw new Error("INVALID_DATA_KEY: Pass a single table name or record ID.");
        }
      }
      if (["ids", "record"].includes(action) && !table) throw new Error("MISSING_TABLE: Pass the table name from inspect_game_data action=tables.");
      if (action === "record" && !table?.endsWith(".txt") && !id) throw new Error("MISSING_RECORD_ID: Pass a record ID from inspect_game_data action=ids.");
      if (action === "resources" && id !== undefined && !table) throw new Error("MISSING_TABLE: Pass the table containing the record.");
      if (action === "resources" && table && !table.endsWith(".txt") && !id) throw new Error("MISSING_RECORD_ID: Pass a record ID to read its resource keys.");

      const game = recordedGame(ctx.cwd);
      if (!game.ok) {
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      }
      const assets = game.streamingAssets;
      const matching = (value: string): boolean => !query || value.toLowerCase().includes(query.toLowerCase());
      const list = (entries: string[], scope = assets) => {
        const matches = entries.filter(matching);
        const shown = matches.slice(0, limit);
        const lines = [
          "PASS: " + shown.length + " of " + matches.length + " " + action + " matches.",
          "Source: " + scope,
          ...shown,
        ];
        if (shown.length < matches.length) lines.push("NOTE: narrow the list with query.");
        return {
          content: [{ type: "text" as const, text: boundedText(lines.join("\n")) }],
          details: { ok: true, action, count: matches.length, entries: shown },
        };
      };
      const failure = (reason: string, text: string, next: string) => ({
        content: [{ type: "text" as const, text: boundedText("FAIL: " + text, "NEXT: " + next) }],
        details: { ok: false, reason },
      });
      if (action === "tables") return list(tableNames(assets), join(assets, "Game"));
      if (action === "samples") return list(samplePaths(assets).map((path) => assetPath(assets, path)));
      if (action === "ids") {
        const paths = tableRecordPaths(assets, table!);
        if (!paths.length && !tableNames(assets).includes(table!)) {
          return failure("TABLE_NOT_FOUND", "table was not found under StreamingAssets/Game: " + table, "run inspect_game_data with action=tables and use an exact table name.");
        }
        return list(paths.map((path) => basename(path)), join(assets, "Game", table!));
      }
      const file = table ? recordPath(assets, table, id) : join(assets, "InternalConfigure.txt");
      if (!file || !isFile(file)) {
        return failure("GAME_DATA_NOT_FOUND", "requested game data file was not found.", "run inspect_game_data with action=tables or ids and verify the recorded game build.");
      }
      if (action === "resources") return list(resourceKeys(file), file);
      return {
        content: [{ type: "text", text: boundedText("PASS: read original record.\nSource: " + file + "\n" + readFileSync(file, "utf8")) }],
        details: { ok: true, file, action },
      };
    },
  });
}
