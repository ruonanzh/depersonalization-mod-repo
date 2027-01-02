import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runAssetWorker } from "../lib/asset-worker";
import { configSourceLine } from "../lib/game-config-files.ts";
import { readFileSync } from "node:fs";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";
import { sessionModPath, projectParent, boundProjectParent } from "../lib/native-project";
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
  snapshotBuild?: string;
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
      "Find a room or map in the bound mod by name first. Use kind room and source mod to list rooms only when the name is unknown. For a known name, use kind mod and keywords. In codemode, filter candidates (search) or rooms (list) before printing a summary. Use the matching Room record's file to look up places on that map. Search game and DLC assets. Default keyword searches also include matching records in the bound mod. Use kind mod to search only that mod. Room previews require the game. Search for images, music, sound effects, animations and game records. Keyword searches return ranked text matches. Room details can include a preview.",
    promptGuidelines: [
      "Use find_game_asset to locate rooms and maps in the bound mod. Search by name with kind mod, or list all rooms with kind room and source mod. Select the Room record for the intended module and reuse its file.",
      "Use find_game_asset to discover assets by category. A registry match alone does not confirm a readable file or playable clip.",
      "Use find_game_asset music or sound to find audio references. Use animation to find model configurations and Spine clips. Check the source and matched fields before you select an asset.",
    ],
    parameters: Type.Object({
      installed: Type.Optional(Type.Boolean({ description: "Optional. Set true to check installed game and DLC files instead of the repository snapshot." })),
      kind: Type.Union([Type.Literal("mod"), Type.Literal("room"), Type.Literal("character"), Type.Literal("item"), Type.Literal("image"), Type.Literal("magic"), Type.Literal("animation"),
        Type.Literal("music"), Type.Literal("sound"), Type.Literal("skill"), Type.Literal("buff"), Type.Literal("mythicalItem"), Type.Literal("effect")], { description: "Asset category. room covers exploration rooms and objects. With source mod, room lists all rooms, including area maps and transfer maps. image covers textures and icons. music covers background music. sound covers sound effects and ambient sounds. animation covers animation records and Spine clips. skill covers combat, exploration and relationship skills. magic covers spells. mod searches the bound mod by name, key, ID or path. Use mod to find a room or map by name. For a Room record in the bound mod, pass its file to preview_mod_room or edit_mod_room." }),
      source: Type.Optional(Type.Literal("mod", { description: "Use mod with kind room to list all rooms in the bound mod. Omit keywords and roomId. Leave installed unset or set it to false." })),
      keywords: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1, description: "Required for keyword searches. Omit for room lists and room details. One or more nonblank terms. Any term can match. Mutually exclusive with roomId." })),
      roomId: Type.Optional(Type.String({ minLength: 1, description: "Optional. Room detail ID from a room search, 24 lowercase hexadecimal characters. Only valid with kind room. Mutually exclusive with keywords, including an empty array." })),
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
      const { kind, keywords, roomId, source } = params;
      const listRooms = source === "mod";
      if (source !== undefined && (!listRooms || kind !== "room" || keywords !== undefined || roomId !== undefined || params.installed === true))
        throw new Error("INVALID_ROOM_LIST: Use kind room and source mod without keywords or roomId. Leave installed unset or set it to false.");
      const terms = (keywords ?? []).map((word) => word.trim()).filter(Boolean);
      if (roomId !== undefined && (kind !== "room" || keywords !== undefined || !/^[a-f0-9]{24}$/.test(roomId)))
        throw new Error("INVALID_ROOM_ID: Pass kind room and one roomId from a search.");
      if ("page" in params) throw new Error("INVALID_PAGE: Remove page. Search by keywords only.");
      if (!listRooms && !roomId && !terms.length) throw new Error("INVALID_KEYWORDS: Pass at least one search term.");
      const game = kind !== "mod" && (roomId || params.installed === true) ? recordedGame(ctx.cwd) : undefined;
      const entries = ctx.sessionManager?.getEntries() ?? [];
      const bound = sessionModPath(entries);
      if ((listRooms || kind === "mod") && !bound)
        throw new Error("MOD_DIRECTORY_REQUIRED: Open the mod-development session bound to this project.");
      const modParent = !game && bound
        ? await boundProjectParent(ctx.cwd,await projectParent(ctx.cwd,bound),entries) : undefined;
      if (game && !game.ok)
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      // Keep full parsed records available to Code Mode without printing entire game files into chat.
      const { roomRecords, roomStructure, total, resourceMatches, definitionMatches, filteredCount: _filtered,
        resourceFilteredCount: _resourceFiltered, ...result } = await runAssetWorker<Matches>(
        { assets: game?.streamingAssets, kind, source, keywords: terms, roomId, modParent },
        signal,
      );
      const partial = result.unreadable.length > 0 || !!result.missing?.length;
      const roomSearch = result.stage === "candidates";
      const prefix = partial ? "PARTIAL: " : "PASS: ";
      let status: string;
      if (listRooms) {
        status = prefix + `Returned ${result.shown} rooms in the bound mod.`;
      } else if (roomSearch) {
        status = prefix + `Returned ${result.shown} room candidates.`;
      } else if (kind !== "room") {
        status = prefix + `Returned ${result.shown} records and ${result.resourceShown} resources.`;
      } else {
        status = result.unreadable.length
          ? "PARTIAL: Some source files could not be read."
          : prefix + `${result.matches ?? 0} matching records, ${result.previews?.length ?? 0} matching resources.`;
      }
      const config = game?.ok && !result.snapshotBuild ? configSourceLine(game.streamingAssets) : "";
      if (config) status += "\n" + config;
      if (result.snapshotBuild)
        status += modParent ? "\nNOTE: Bound mod and snapshot " + result.snapshotBuild + ". Installed files and DLC availability are unverified."
          : "\nNOTE: Snapshot " + result.snapshotBuild + " only. Installed files and DLC availability are unverified.";
      if ((result.shown ?? 0) < (total ?? definitionMatches ?? 0) || (result.resourceShown ?? 0) < (resourceMatches ?? 0))
        status += "\nNOTE: More matches exist. Narrow the keywords for more specific results.";
      const steps: string[] = [];
      const emptySearch = roomSearch ? result.shown === 0
        : kind !== "room" && result.shown === 0 && result.resourceShown === 0;
      if (!listRooms && emptySearch && !partial && !result.partialSources?.length && !total && !definitionMatches && !resourceMatches)
        steps.push("Try another name or resource key. If you cannot identify the requested resource, suggest a verified alternative.");
      if ((kind === "music" || kind === "sound") && result.resourceShown) {
        if (result.assetMatches?.some(row => row.ambiguous))
          status += "\nNOTE: Multiple resources use the same ReferenceType and Key. Check their paths and the target project's registrations before you select one.";
        steps.push(kind === "music"
          ? "Use ReferenceType 1 and the exact Key in a compatible AudioReference field. Check AudioRes first. A nonempty AudioRes takes priority when the game loads background music."
          : "Use ReferenceType 2 and the exact Key in a compatible AudioReference field. For exploration events, check PlaySoundOption.Data.AudioReference. Keep the volume, loop and playback settings appropriate for the event.");
      }
      if (kind === "animation" && (result.assetMatches?.some(row => row.type === "SpineClip") ||
        result.candidates?.some(row => row.type === "SpineAnim" || row.type === "ArtSpineConfig" || row.model || row.skin)))
        steps.push("Match SpineAnimConfigName to the Spine configuration. Check the action mapping in SpineAnimationList and the clip name in the skeleton JSON. A configuration record alone does not confirm that the clip can play.");
      if (!listRooms && roomSearch && result.shown && !result.snapshotBuild) {
        steps.push("Inspect a candidate with its roomId.");
      } else if (kind === "room" && !result.image && result.previews?.length) {
        steps.push("Open the labeled PNG previews before choosing a room or scene object.");
      }
      const guidance = combatGuidance[kind as keyof typeof combatGuidance];
      if (guidance && (result.shown || (kind === "effect" && result.resourceShown))) steps.push(guidance);
      if (result.assetMatches?.some(row => row.sourceType === "base_game"))
        steps.push("To reuse an original registered resource, use its reference in a compatible ES3 field. Match ReferenceType and Key. Extraction and registration are unnecessary for direct references. Check for conflicting project registrations.");
      if (result.assetMatches?.some(row => row.sourceType === "bundled_project"))
        steps.push("Check the source path. Before referencing this resource, verify that the target mod can resolve it and that players have the required DLC.");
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
