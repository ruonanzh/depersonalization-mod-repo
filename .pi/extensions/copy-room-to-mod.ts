import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { copyRoom } from "../lib/copy-room";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "copy_room_to_mod",
    label: "Copy Room to Mod",
    description:
      "Copy a selected exploration room layout into the current mod. Keep its scenery and pathfinding and remove source gameplay. In an empty project, use the new room as the module entry.",
    parameters: Type.Object({
      roomId: Type.String({ pattern: "^[0-9a-f]{24}$" }),
      modDir: Type.String({ minLength: 1, description: "Current bound folder under your_mods." }),
      moduleKey: Type.String({ pattern: "^[A-Za-z0-9_-]+$" }),
      roomKey: Type.String({ pattern: "^[A-Za-z0-9_-]+$" }),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await copyRoom(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      const text =
        result.gameError ??
        [
          "PASS: Room copied.",
          "Source: " + result.source + "#" + result.sourceBranch,
          "Room: " + result.moduleKey + "/" + result.roomKey + "#0",
          "Module entry: " + result.entry,
          "Spawn: " + JSON.stringify(result.spawn),
          "NEXT: Place the requested objects and preview the room with preview_mod_room.",
        ].join("\n");
      return { content: [{ type: "text", text }], details: result };
    },
  });
}
