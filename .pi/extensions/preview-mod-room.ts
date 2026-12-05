import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { previewRoom } from "../lib/project-room-preview";
import { boundedText } from "../lib/tool-output";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_mod_room",
    label: "Preview Mod Room",
    description:
      "Render one branch of a room in the bound mod project. Save an unnumbered PNG under .preview/rooms and return the image, its Markdown link, and node coordinates.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      moduleKey: Type.String({ minLength: 1 }),
      roomKey: Type.String({ minLength: 1 }),
      branchId: Type.Integer(),
    }),
    outputSchema: Type.Object({
      text: Type.String(),
      moduleKey: Type.String(),
      roomKey: Type.String(),
      branchId: Type.Integer(),
      path: Type.Optional(Type.String()),
      missing: Type.Array(Type.String()),
      rendered: Type.Optional(Type.Number()),
      inactiveNpcs: Type.Optional(Type.Array(Type.Record(Type.String(), Type.Unknown()))),
      roomStructure: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      preview: Type.Optional(
        Type.Object({ type: Type.Literal("image"), mimeType: Type.Literal("image/png"), data: Type.String() }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await previewRoom(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      let message = result.gameError;
      if (!message) {
        let status = "FAIL: No room preview was generated.";
        let next: string | undefined = "NEXT: Check the room, branch, template, and sprite references.";
        const lines: string[] = [];
        if (result.path) {
          const partial = result.missing.length > 0;
          status = partial
            ? "PARTIAL: Room preview saved with missing layers."
            : result.inactiveNpcs?.length
              ? "WARN: Room preview saved with inactive NPCs."
              : "PASS: Room preview saved.";
          next = partial ? "NEXT: Show the preview and tell the player which layers are missing." : undefined;
          const href = result.path
            .split("/")
            .map(encodeURIComponent)
            .join("/")
            .replaceAll("(", "%28")
            .replaceAll(")", "%29");
          lines.push("![Room preview](" + href + ")");
        }
        for (const npc of result.inactiveNpcs ?? [])
          lines.push(`NPC ${npc.roleKey} at ${npc.node}: active: false at ${npc.inactiveNode}`);
        message = boundedText([status, ...lines, ...result.missing].join("\n"), next);
      }
      const { preview, ...details } = result;
      const { moduleKey, roomKey, branchId } = params;
      return {
        content: [{ type: "text" as const, text: message }, ...(preview ? [preview] : [])],
        structuredContent: { text: message, moduleKey, roomKey, branchId, ...details, ...(preview ? { preview } : {}) },
        details,
      };
    },
  });
}
