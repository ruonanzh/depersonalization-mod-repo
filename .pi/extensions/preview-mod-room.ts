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
      file: Type.Optional(Type.String({ description: "Room file relative to Config, or the file path returned by find_game_asset for the bound mod. Takes priority over both keys." })),
      moduleKey: Type.Optional(Type.String({ description: "Required with roomKey only when file is omitted. Use Module.value.ModuleKey from ModuleForm.txt." })),
      roomKey: Type.Optional(Type.String({ description: "Required with moduleKey only when file is omitted. Use Room.value.RoomKey from the room record." })),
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
