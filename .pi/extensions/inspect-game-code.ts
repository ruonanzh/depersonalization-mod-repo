import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectorOutputSchema } from "../../vendor/csharp-game-inspector/lib/structured.ts";
import { inspectCode } from "../lib/inspector-host.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect Game Code",
    description: "Search locally decompiled game source with file paths and context. Read a type or method body. Check or rebuild the local source cache. With a missing or stale cache, the first source query can take about 100 seconds. Prefer inspect_game_api for targeted queries.",
    promptSnippet: "Search cached game source and read types or method bodies.",
    promptGuidelines: [
      "Use inspect_game_code for cross-file source searches or when a current cache is available. With a missing or stale cache, search, type and body trigger a full rebuild. Avoid rebuilding the cache to repeat evidence already available from inspect_game_api.",
      "For inspect_game_code, check cache coverage before drawing conclusions. Use the returned next_offset. Rebuild only when required.",
    ],
    outputSchema: inspectorOutputSchema,
    parameters: Type.Object({
      action: Type.Union([Type.Literal("status"), Type.Literal("dump"), Type.Literal("search"), Type.Literal("type"), Type.Literal("body")], { description: "status checks readiness and coverage. dump builds the cache. search finds source text. type reads a type. body reads a member of a type." }),
      target: Type.Optional(Type.String({ description: "Required for search, type and body. Use source text for search or a type name for type and body." })),
      member: Type.Optional(Type.String({ description: "Required for body. Supply the member name." })),
      context: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: 50, description: "Optional. For search only. Include 0 to 50 surrounding lines on each side." })),
      offset: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, description: "Optional. Start at 0. Use next_offset from the previous result." })),
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, description: "Optional. Maximum matches for search or body lines for type and body. Defaults to 50 for search and 200 for type and body." })),
      force: Type.Optional(Type.Boolean({ description: "Optional. For dump only. Set to true to rebuild a current cache." })),
      assemblies: Type.Optional(Type.String({ description: "Optional. For dump only. Add comma-separated game assembly names to the default scope. This does not restrict a search to one assembly." })),
    }, { additionalProperties: false }),
    async execute(_id, params, signal, update, ctx) {
      return inspectCode(params, ctx.cwd, signal, update);
    },
  });
}
