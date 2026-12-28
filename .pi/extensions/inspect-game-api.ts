import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectorOutputSchema } from "../../vendor/csharp-game-inspector/lib/structured.ts";
import { inspectApi } from "../lib/inspector-host.ts";

const accessKinds = ["all", "call", "read", "write", "address", "method_ref"] as const;

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect Game API",
    description: "Inspect managed game assemblies without running game code. Search symbols and strings, read signatures, C# and IL, and trace static relationships.",
    promptSnippet: "Check a specific runtime rule when ES3 examples do not answer the question.",
    outputSchema: inspectorOutputSchema,
    parameters: Type.Object({
      action: Type.Union([Type.Literal("search"), Type.Literal("members"), Type.Literal("strings"), Type.Literal("decompile"), Type.Literal("il"), Type.Literal("references"), Type.Literal("callees"), Type.Literal("derived")], { description: "search finds symbols. strings finds string literals. members lists signatures. decompile reads C#. il reads instructions. references finds callers and member accesses. callees finds direct calls from a method. derived finds subclasses, implementations and overrides." }),
      target: Type.Optional(Type.String({ description: "For search and strings, use a substring or do not pass target to list matches without a filter. For other actions, use the exact declaring type name, including its namespace when present." })),
      member: Type.Optional(Type.String({ description: "Required for references and callees. Optional for decompile, il and derived. Use a member name without a parameter list. For derived, supply a member to find overrides or implementations." })),
      dll: Type.Optional(Type.String({ description: "Optional. Select game assemblies by name, comma-separated list, wildcard or absolute path inside the allowed game directories. Hotfix defaults to the top-level game assemblies. Mono defaults to Assembly-CSharp. A hotfix name can end in .dll.bytes." })),
      access: Type.Optional(Type.Union(accessKinds.map(value => Type.Literal(value)), { description: "Optional. Filter references by access kind. Use all for every supported reference, call for method and constructor calls, read for field reads and property getters, write for field writes and property setters, address for field address accesses, or method_ref for method pointer references. Defaults to all." })),
      targetDll: Type.Optional(Type.String({ description: "Optional. For references and derived, select one exact assembly that defines the target. Defaults to the scan selection." })),
      limit: Type.Optional(Type.Number({ multipleOf: 1, minimum: 1, maximum: 2000, description: "Optional. 1 to 2000. Defaults to 2000. Count matches for search and strings, groups for references and callees, results for derived, and body lines for members, decompile and il. Output size can reduce the result." })),
      offset: Type.Optional(Type.Number({ multipleOf: 1, minimum: 0, maximum: 2147483647, description: "Optional. Defaults to 0. Use the returned next_offset for the indicated assembly or relationship query. Do not calculate it from limit." })),
    }, { additionalProperties: false }),
    async execute(_id, params, signal, _update, ctx) {
      return inspectApi(params, ctx.cwd, signal);
    },
  });
}
