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

const combatGuidance = {
  skill: "Match the skill table and ID to the target field. Different skill tables can share the same ID. Use icon references only for artwork.",
  buff: "Use the Buff ID in a compatible buff operation or condition. Use the icon reference only for artwork. Verify stacking, duration, and trigger behavior before reuse.",
  mythicalItem: "Use Index for mythical item references and ItemId for inventory item references. Verify the linked records before use. Keep normal and projection icons separate.",
  effect: "Match the target field to the effect type. Use ReferenceType 10001 for effect prefabs, CommonEffectId for common battle presentations, and EffectName for frame effects. ReferenceType 1023 identifies individual effect frames.",
};

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Game Asset",
    description:
      "Find exploration rooms, scene objects, character models, inventory items, images, magic spells, animations, skills, buffs, mythical items, and visual effects in original game data and bundled projects. Use image for textures and icons, magic for spell definitions and icons, and animation for animation configurations and available clips. Keyword searches rank candidates by relevance and return text only. Each candidate includes a score from 1 to 100, matched fields, and matched keywords. A score of 100 indicates an exact match on a primary field after normalization. Return up to 20 rooms, or up to 20 records and 20 resources. Narrow the keywords for more specific results. Pinyin matches can include homophones. Pass a returned roomId to inspect the room and open its preview. Use roomStructure to find entries in the parsed roomRecords.",
    promptGuidelines: [
      "Use find_game_asset scores and matched fields to compare candidates. Verify the selected asset against its name, source, and matched fields before using it.",
      "Use find_game_asset with kind image to locate artwork across resource categories. Use kind magic for spells and kind animation for model actions, sprite animations, and Spine clips. A registered resource or animation reference does not confirm that its file is available or playable.",
      "Use find_game_asset with kind skill for character combat skills, monster combat skills, exploration skills, and relationship skills. Use buff for status effects, mythicalItem for mythical items and their linked inventory items, and effect for visual effect prefabs, frame effects, and common battle presentations.",
    ],
    parameters: Type.Object({
      kind: Type.Union([Type.Literal("room"), Type.Literal("character"), Type.Literal("item"), Type.Literal("image"), Type.Literal("magic"), Type.Literal("animation"),
        Type.Literal("skill"), Type.Literal("buff"), Type.Literal("mythicalItem"), Type.Literal("effect")]),
      keywords: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1, description: "Search terms for names, IDs, resource keys, paths, animation names, effect names, or descriptions. Matching any term can return a candidate. Repeated terms do not increase its score." })),
      roomId: Type.Optional(Type.String({ minLength: 1 })),
    }, { additionalProperties: false }),
    outputSchema: Type.Union([
      Type.String(),
      Type.Object({
        text: Type.String(),
        stage: Type.Optional(Type.Union([Type.Literal("candidates"), Type.Literal("detail")])),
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
      const { roomRecords, roomStructure, total, resourceMatches, definitionMatches, filteredCount: _filtered,
        resourceFilteredCount: _resourceFiltered, ...result } = await runAssetWorker<Matches>(
        { assets: game.streamingAssets, managedDir: game.managedDir, kind, keywords: terms, roomId },
        signal,
      );
      const partial = result.unreadable.length > 0 || !!result.missing?.length;
      const roomSearch = result.stage === "candidates";
      const prefix = partial ? "PARTIAL: " : "PASS: ";
      let status: string;
      if (roomSearch) {
        status = prefix + `Returned ${result.shown} room candidates.`;
      } else if (kind !== "room") {
        status = prefix + `Returned ${result.shown} records and ${result.resourceShown} resources.`;
      } else {
        status = result.unreadable.length
          ? "PARTIAL: Some source files could not be read."
          : prefix + `${result.matches ?? 0} matching records, ${result.previews?.length ?? 0} matching resources.`;
      }
      if ((result.shown ?? 0) < (total ?? definitionMatches ?? 0) || (result.resourceShown ?? 0) < (resourceMatches ?? 0))
        status += "\nNOTE: More matches exist. Narrow the keywords for more specific results.";
      const steps: string[] = [];
      if (roomSearch && result.shown) {
        steps.push("Inspect a candidate with its roomId.");
      } else if (kind === "room" && !result.image && result.previews?.length) {
        steps.push("Open the labeled PNG previews before choosing a room or scene object.");
      }
      const guidance = combatGuidance[kind as keyof typeof combatGuidance];
      if (guidance && (result.shown || (kind === "effect" && result.resourceShown))) steps.push(guidance);
      if (result.assetMatches?.some(row => row.sourceType === "base_game"))
        steps.push("To reuse an original registered resource, use its reference in a compatible ES3 field. Match ReferenceType and Key. Extraction and registration are unnecessary for direct references. Check for conflicting project registrations.");
      if (result.assetMatches?.some(row => row.sourceType === "bundled_project"))
        steps.push("Verify that the target mod can resolve this bundled resource before referencing it.");
      if (partial) steps.push("Inspect the listed sources or verify the appearance in game.");
      const text = boundedText(
        status +
          "\n" +
          JSON.stringify(
            roomSearch
              ? {
                  stage: result.stage,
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
                      shown: result.shown,
                      partialSources: result.partialSources,
                      unreadable: result.unreadable.slice(0, 8),
                    }
                  : {}),
              }
            : {
                candidates: result.candidates ?? [],
                shown: result.shown,
                resourceShown: result.resourceShown,
                assetMatches: result.assetMatches ?? [],
              }),
          ...(preview ? { preview } : {}),
        },
        details: { ok: !partial, result },
      };
    },
  });
}
