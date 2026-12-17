import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runAssetWorker } from "../lib/asset-worker";
import { readFileSync } from "node:fs";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";
import type { roomStructure } from "../../tools/room-structure";

const rows = Type.Array(Type.Record(Type.String(), Type.Unknown()));
const rankedRows = Type.Array(Type.Object({
  score: Type.Integer({ minimum: 1, maximum: 100 }),
  matchedFields: Type.Array(Type.String()),
  matchedKeywords: Type.Array(Type.String()),
  matchType: Type.Optional(Type.Literal("pinyin")),
  matchedPinyin: Type.Optional(Type.String()),
}, { additionalProperties: true }));
type Matches = {
  stage?: "candidates" | "detail";
  total?: number;
  filteredCount?: number;
  resourceFilteredCount?: number;
  shown?: number;
  resourceShown?: number;
  partialSources?: string[];
  unreadable: string[];
  matches?: number;
  definitionMatches?: number;
  resourceMatches?: number;
  candidates?: Record<string, unknown>[];
  assetMatches?: Record<string, unknown>[];
  previews?: Record<string, unknown>[];
  image?: string;
  rooms?: Record<string, unknown>[];
  missing?: string[];
  roomStructure?: ReturnType<typeof roomStructure>;
  roomRecords?: Record<string, Record<string, unknown>>;
};

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Game Asset",
    description:
      "Find exploration rooms, scene objects, character models, inventory items, images, magic spells, and animations in original game data and bundled projects. Use image for textures and icons, magic for spell definitions and icons, and animation for animation configurations and available clips. Keyword searches rank candidates by relevance and return text only. Each candidate includes a score from 1 to 100, matched fields, and matched keywords. A score of 100 indicates an exact match on a primary field after normalization. Return up to 20 rooms, or up to 20 records and 20 resources. Counts exclude filtered matches. Narrow the keywords for more specific results. Pinyin matches can include homophones. Pass a returned roomId to inspect the room and open its preview. Use roomStructure to find entries in the parsed roomRecords.",
    promptGuidelines: [
      "Use find_game_asset scores and matched fields to compare candidates. Verify the selected asset against its name, source, and matched fields before using it.",
      "Use find_game_asset with kind image to locate artwork across resource categories. Use kind magic for spells and kind animation for model actions, sprite animations, and Spine clips. A registered resource or animation reference does not confirm that its file is available or playable.",
    ],
    parameters: Type.Object({
      kind: Type.Union([Type.Literal("room"), Type.Literal("character"), Type.Literal("item"), Type.Literal("image"), Type.Literal("magic"), Type.Literal("animation")]),
      keywords: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1, description: "Search terms for names, IDs, resource keys, paths, animation names, or descriptions. Matching any term can return a candidate. Repeated terms do not increase its score." })),
      roomId: Type.Optional(Type.String({ minLength: 1 })),
    }, { additionalProperties: false }),
    outputSchema: Type.Union([
      Type.String(),
      Type.Object({
        text: Type.String(),
        stage: Type.Optional(Type.Union([Type.Literal("candidates"), Type.Literal("detail")])),
        total: Type.Optional(Type.Integer()),
        filteredCount: Type.Optional(Type.Integer()),
        resourceFilteredCount: Type.Optional(Type.Integer()),
        shown: Type.Optional(Type.Integer()),
        resourceShown: Type.Optional(Type.Integer()),
        partialSources: Type.Optional(Type.Array(Type.String())),
        unreadable: Type.Optional(Type.Array(Type.String())),
        rooms: Type.Optional(Type.Union([rankedRows, rows])),
        roomStructure: Type.Optional(
          Type.Object({
            nodes: rows,
            art: rows,
            npcs: rows,
            interactions: rows,
            pathfinding: Type.Object({ scripts: rows, roots: rows, colliders: rows }),
          }),
        ),
        roomRecords: Type.Optional(Type.Record(Type.String(), Type.Record(Type.String(), Type.Unknown()))),
        kind: Type.String(),
        candidates: Type.Optional(rankedRows),
        assetMatches: Type.Optional(rankedRows),
        definitionMatches: Type.Optional(Type.Number()),
        resourceMatches: Type.Optional(Type.Number()),
        missing: Type.Array(Type.String()),
        preview: Type.Optional(
          Type.Object({
            type: Type.Literal("image"),
            mimeType: Type.Literal("image/png"),
            data: Type.String(),
          }),
        ),
      }),
    ]),
    async execute(_id, params, signal, _update, ctx) {
      const { kind, keywords, roomId } = params;
      const terms = (keywords ?? []).map((word) => word.trim()).filter(Boolean);
      if (roomId !== undefined && (kind !== "room" || keywords !== undefined || !/^[a-f0-9]{24}$/.test(roomId)))
        throw new Error("INVALID_ROOM_ID: Pass kind room and one roomId from a search.");
      if ("page" in params) throw new Error("INVALID_PAGE: Remove page. Search by keywords only.");
      if (!roomId && !terms.length) throw new Error("INVALID_KEYWORDS: Pass at least one search term.");
      const game = recordedGame(ctx.cwd);
      if (!game.ok)
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      // Keep full parsed records available to Code Mode without printing entire game files into chat.
      const { roomRecords, roomStructure, ...result } = await runAssetWorker<Matches>(
        { assets: game.streamingAssets, managedDir: game.managedDir, kind, keywords: terms, roomId },
        signal,
      );
      const partial = result.unreadable.length > 0 || !!result.missing?.length;
      const roomSearch = result.stage === "candidates";
      const prefix = partial ? "PARTIAL: " : "PASS: ";
      let status: string;
      if (roomSearch) {
        status = prefix + `Showing ${result.shown} of ${result.total} room candidates.`;
      } else if (kind !== "room") {
        status = prefix + `Showing ${result.shown} of ${result.definitionMatches} records and ${result.resourceShown} of ${result.resourceMatches} resources.`;
      } else {
        status = result.unreadable.length
          ? "PARTIAL: Some source files could not be read."
          : prefix + `${result.matches ?? 0} matching records, ${result.previews?.length ?? 0} matching resources.`;
      }
      if ((result.shown ?? 0) < (result.total ?? 0) || (result.resourceShown ?? 0) < (result.resourceMatches ?? 0))
        status += "\nNOTE: Narrow the keywords for more specific results.";
      const steps: string[] = [];
      if (roomSearch && result.shown) {
        steps.push("Inspect a candidate with its roomId.");
      } else if (kind === "room" && !result.image && result.previews?.length) {
        steps.push("Open the labeled PNG previews before choosing a room or scene object.");
      }
      if (partial) steps.push("Inspect the listed sources or verify the appearance in game.");
      const text = boundedText(
        status +
          "\n" +
          JSON.stringify(
            roomSearch
              ? {
                  stage: result.stage,
                  total: result.total,
                  filteredCount: result.filteredCount,
                  shown: result.shown,
                  rooms: result.rooms,
                  partialSources: result.partialSources,
                  unreadable: result.unreadable.slice(0, 8),
                }
              : result,
          ),
        steps.length ? "NEXT: " + steps.join(" ") : undefined,
      );
      const preview = roomId && result.image
        ? {
            type: "image" as const,
            mimeType: "image/png" as const,
            data: readFileSync(result.image).toString("base64"),
          }
        : undefined;
      return {
        content: [{ type: "text" as const, text }, ...(preview ? [preview] : [])],
        structuredContent: {
          kind,
          text,
          missing: result.missing ?? result.unreadable,
          ...(roomRecords ? { roomStructure, roomRecords } : {}),
          ...(kind === "room"
            ? {
                rooms: result.rooms ?? [],
                stage: result.stage,
                ...(roomSearch
                  ? {
                      total: result.total,
                      filteredCount: result.filteredCount,
                      shown: result.shown,
                      partialSources: result.partialSources,
                      unreadable: result.unreadable.slice(0, 8),
                    }
                  : {}),
              }
            : {
                candidates: result.candidates ?? [],
                total: result.total,
                filteredCount: result.filteredCount,
                resourceFilteredCount: result.resourceFilteredCount,
                shown: result.shown,
                resourceShown: result.resourceShown,
                assetMatches: result.assetMatches ?? [],
                definitionMatches: result.definitionMatches,
                resourceMatches: result.resourceMatches,
              }),
          ...(preview ? { preview } : {}),
        },
        details: { ok: !partial, result },
      };
    },
  });
}
