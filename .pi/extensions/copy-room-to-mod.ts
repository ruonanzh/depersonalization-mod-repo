import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { copyRoom, newRoomKey } from "../lib/copy-room";
import { previewFields, roomSaveResult } from "../lib/room-save-result";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "copy_room_to_mod",
    label: "Copy Room to Mod",
    description:
      "Copy a selected exploration room layout into the current mod. Keep its scenery and pathfinding and remove source gameplay. In an empty project, use the new room as the module entry. Return a preview of the copied room.",
    parameters: Type.Object({
      roomId: Type.String({ pattern: "^[0-9a-f]{24}$" }),
      modDir: Type.String({ minLength: 1, description: "Current bound folder under your_mods." }),
      moduleKey: Type.String({ pattern: newRoomKey.source, description: "Use the original key. Keys starting with a Chinese character use pinyin for the path only." }),
      roomKey: Type.String({ pattern: newRoomKey.source, description: "Use the original key. Keys starting with a Chinese character use pinyin for the path only." }),
      author: Type.Optional(Type.String()),
    }),
    outputSchema: Type.Object({
      text:Type.String(), roomKey:Type.Optional(Type.String()), moduleKey:Type.Optional(Type.String()),
      branchId:Type.Optional(Type.Integer()), entry:Type.Optional(Type.Boolean()), source:Type.Optional(Type.String()),
      sourceBranch:Type.Optional(Type.Integer()), spawn:Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      roomStructure:Type.Optional(Type.Record(Type.String(), Type.Unknown())), ...previewFields,
    }),
    async execute(_id, params, signal, _update, ctx) {
      const {panorama, ...result} = await copyRoom(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      const text =
        result.gameError ??
        [
          "PASS: Room copied.",
          "Source: " + result.source + "#" + result.sourceBranch,
          "Room: " + result.moduleKey + "/" + result.roomKey + "#0",
          "Module entry: " + result.entry,
          "Spawn: " + JSON.stringify(result.spawn),
        ].join("\n");
      return roomSaveResult(text, result, panorama);
    },
  });
}
