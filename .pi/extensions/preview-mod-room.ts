import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { previewRoom, previewMessage } from "../lib/project-room-preview";
import { typedPreviewFields } from "../lib/room-save-result";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_mod_room",
    label: "Preview Mod Room",
    description:
      "Preview a room in the bound mod by type: exploration panorama, text-room background, or area-map background and point positions. Save the PNG under .preview/rooms.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      moduleKey: Type.String({ minLength: 1, description: "Use Module.value.ModuleKey from ModuleForm.txt, not the directory name." }),
      roomKey: Type.String({ minLength: 1, description: "Use Room.value.RoomKey from the room record, not the filename." }),
      branchId: Type.Integer(),
    }),
    outputSchema: Type.Object({
      text: Type.String(),
      moduleKey: Type.String(),
      roomKey: Type.String(),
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
      const { moduleKey, roomKey, branchId } = params;
      return {
        content: [{ type: "text" as const, text: message }, ...(preview ? [preview] : [])],
        structuredContent: { text: message, moduleKey, roomKey, branchId, ...details, ...(preview ? { preview } : {}) },
        details,
      };
    },
  });
}
