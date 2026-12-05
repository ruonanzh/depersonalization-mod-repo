import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { Worker } from "node:worker_threads";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { gameNotReady, recordedGame } from "../lib/native-runtime";
import { boundedText } from "../lib/tool-output";

type Kind = "room" | "character" | "item";
type PreviewMatch = { preview?: { image: string } | null };
type Matches = {
  unreadable: string[], matches?: number, definitionMatches?: number, resourceMatches?: number,
  candidates?: PreviewMatch[], assetMatches?: PreviewMatch[], previews?: PreviewMatch[],
  image?: string, rooms?: Record<string, unknown>[], missing?: string[],
};

function search(assets: string, kind: Kind, keywords: string[], signal?: AbortSignal, roomId?: string): Promise<Matches> {
  signal?.throwIfAborted();
  return new Promise((accept, reject) => {
    const worker = new Worker(resolve(__dirname, "../../tools/find-game-asset-worker.ts"), {
      workerData: { assets, kind, keywords, roomId },
    });
    const abort = () => { void worker.terminate(); reject(signal?.reason ?? new Error("SEARCH_CANCELLED")); };
    signal?.addEventListener("abort", abort, { once: true });
    worker.once("message", accept);
    worker.once("error", error => reject(new Error("ASSET_SEARCH_FAILED: " + error.message)));
    worker.once("exit", code => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("ASSET_SEARCH_FAILED: Worker exited before returning results (" + code + ")."));
    });
  });
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Game Asset",
    description:
      "Find exploration rooms, scene objects, character models, or inventory item icons in original game data and bundled projects. Return matching records and previews. Search rooms by keywords to compare layouts. Pass one returned roomId to inspect its numbered objects.",
    parameters: Type.Object({
      kind: Type.Union([Type.Literal("room"), Type.Literal("character"), Type.Literal("item")]),
      keywords: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1 })),
      roomId: Type.Optional(Type.String({ minLength: 1 })),
    }),
    outputSchema: Type.Union([
      Type.String(),
      Type.Object({
        text: Type.String(),
        rooms: Type.Array(Type.Record(Type.String(), Type.Unknown())),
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
    async execute(_id, { kind, keywords, roomId }, signal, _update, ctx) {
      const terms = (keywords ?? []).map((word) => word.trim().toLowerCase()).filter(Boolean);
      if (
        roomId !== undefined &&
        (kind !== "room" || keywords !== undefined || !/^[a-f0-9]{24}$/.test(roomId))
      )
        throw new Error("INVALID_ROOM_ID: Pass kind room and one roomId from a search.");
      if (!roomId && !terms.length) throw new Error("INVALID_KEYWORDS: Pass at least one search term.");
      const game = recordedGame(ctx.cwd);
      if (!game.ok)
        return {
          content: [{ type: "text", text: gameNotReady(game.reason) }],
          details: { ok: false, reason: "GAME_DIRECTORY_NOT_FOUND" },
        };
      const result = await search(game.streamingAssets, kind, terms, signal, roomId);
      const partial = result.unreadable.length > 0 || !!result.missing?.length;
      const status = result.unreadable.length
        ? "PARTIAL: Some source files could not be read."
        : (partial ? "PARTIAL: " : "PASS: ") +
          (result.definitionMatches ?? result.matches ?? 0) +
          " matching records, " +
          (result.resourceMatches ?? result.previews?.length ?? 0) +
          " matching resources.";
      const steps: string[] = [];
      if (kind === "room" && result.image && !roomId) {
        steps.push("Inspect a candidate with its roomId.");
      } else if (kind === "room" && !result.image && result.previews?.length) {
        steps.push("Open the labeled PNG previews before choosing a room or scene object.");
      }
      if (
        kind === "item" &&
        [...(result.candidates ?? []), ...(result.assetMatches ?? [])].some((row) => row.preview?.image)
      ) {
        steps.push("Open a candidate PNG from preview.image before selecting the icon.");
      }
      if (partial) steps.push("Inspect the listed sources or verify the appearance in game.");
      const text = boundedText(
        status + "\n" + JSON.stringify(result),
        steps.length ? "NEXT: " + steps.join(" ") : undefined,
      );
      if (kind === "room") {
        const preview = result.image
          ? {
              type: "image" as const,
              mimeType: "image/png" as const,
              data: readFileSync(result.image).toString("base64"),
            }
          : undefined;
        return {
          content: [{ type: "text" as const, text }, ...(preview ? [preview] : [])],
          structuredContent: {
            text,
            rooms: result.rooms ?? [],
            missing: result.missing ?? [],
            ...(preview ? { preview } : {}),
          },
          details: { ok: !partial, result },
        };
      }
      return { content: [{ type: "text", text }], details: { ok: !partial, result } };
    },
  });
}
