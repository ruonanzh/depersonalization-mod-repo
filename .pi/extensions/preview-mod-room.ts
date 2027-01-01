import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { previewRoom, previewMessage } from "../lib/project-room-preview";
import { roomTargetFields, typedPreviewFields } from "../lib/room-save-result";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_mod_room",
    label: "Preview Mod Room",
    description:
      "Preview a room in the bound mod by type: exploration panorama, text-room background, area-map background with place names and markers for the selected branch, or transfer map with place icons and names for the selected branch. Save the PNG under .preview/rooms. For exploration rooms, lightCounts reports active global and local lights separately for the room and scene template.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      ...roomTargetFields,
      branchId: Type.Integer(),
    }),
    outputSchema: Type.Object({
      text: Type.String(),
      moduleKey: Type.Optional(Type.String()),
      roomKey: Type.Optional(Type.String()),
      branchId: Type.Integer(),
      ...typedPreviewFields,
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
      const message = previewMessage(result);
      const { preview, ...details } = result;
      const { branchId } = params;
      const keys = params.file === undefined ? { moduleKey: params.moduleKey, roomKey: params.roomKey } : {};
      return {
        content: [{ type: "text" as const, text: message }, ...(preview ? [preview] : [])],
        structuredContent: { text: message, ...keys, branchId, ...details, ...(preview ? { preview } : {}) },
        details,
      };
    },
  });
}
