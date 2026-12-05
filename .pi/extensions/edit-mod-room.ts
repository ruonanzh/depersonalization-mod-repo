import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { editRoom } from "../lib/edit-room";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { boundedText } from "../lib/tool-output";
import { previewFields, roomSaveResult } from "../lib/room-save-result";

const ref = Type.String({ pattern: "^-?[0-9]+$" });
const position = Type.Object({ x: Type.Number(), y: Type.Number(), z: Type.Number() });
const path = Type.Array(Type.Union([Type.String(), Type.Integer({ minimum: 0 })]), { minItems: 1 });
const operation = Type.Union([
  Type.Object({ op: Type.Literal("place_npc"), roleConfigId: Type.Integer({minimum:0, maximum:2147483647}),
    roleKey: Type.String({minLength:1}), position, modelKey: Type.Optional(Type.String({minLength:1})),
    overrideModelName: Type.Optional(Type.String({minLength:1})) }),
  Type.Object({ op: Type.Literal("place_prop"), nodeRef: ref, sourceRoomId: Type.Optional(Type.String({pattern: "^[a-f0-9]{24}$"})), name: Type.String({ minLength: 1 }), position }),
  Type.Object({ op: Type.Literal("move"), nodeRef: ref, position }),
  Type.Object({ op: Type.Literal("remove"), nodeRef: ref }),
  Type.Object({
    op: Type.Literal("clone"),
    nodeRef: ref,
    parentRef: ref,
    name: Type.String({ minLength: 1 }),
    position,
  }),
  Type.Object({ op: Type.Literal("add"), parentRef: ref, node: Type.Record(Type.String(), Type.Unknown()) }),
  Type.Object({ op: Type.Literal("set"), path, value: Type.Unknown() }),
]);

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "edit_mod_room",
    label: "Edit Mod Room",
    description:
      "Read or patch a room in the bound mod. Use place_prop with a ref from roomStructure.props and a room position to place visible scenery. To copy a prop from another room, pass its roomId as sourceRoomId and its prop ref as nodeRef. Read gameplay nodes in interactions and npcs. Edits preserve ES3 Int64 IDs. Use place_npc with roleConfigId, roleKey, and a room position. It places an active NPC and returns its nodeRef. A saved batch returns one room preview. Use remove with nodeRef to delete an NPC or a prop. If removal is blocked, inspect references before retrying.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      moduleKey: Type.String({ minLength: 1 }),
      roomKey: Type.String({ minLength: 1 }),
      branchId: Type.Optional(Type.Integer()),
      path: Type.Optional(path),
      operations: Type.Optional(Type.Array(operation, { minItems: 1, maxItems: 32 })),
    }),
    outputSchema: Type.Object({
      text: Type.String(),
      file: Type.String(),
      errors: Type.Array(Type.String()),
      blockedRef: Type.Optional(ref),
      references: Type.Optional(Type.Array(Type.Object({
        file: Type.String(), path, kind: Type.String(), value: Type.String(),
        node: Type.Optional(Type.String()), title: Type.Optional(Type.String()),
      }))),
      value: Type.Optional(Type.Unknown()),
      roomStructure: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      changes: Type.Optional(Type.Array(Type.Object({ op: Type.String(), nodeRef: Type.Optional(Type.String()) }))),
      ...previewFields,
    }),
    async execute(_id, params, signal, _update, ctx) {
      const { panorama, ...result } = await editRoom(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      if ("references" in result && result.references) {
        const text = boundedText(["FAIL: Room removal blocked by references.", "nodeRef: " + result.blockedRef,
          ...result.references.map(r => [r.node, r.title, r.kind + " = " + r.value, r.file, JSON.stringify(r.path)].filter(Boolean).join(" | ")),
        ].join("\n"), "NEXT: Keep the object or update the listed references before retrying.");
        return roomSaveResult(text, result);
      }
      const text = ("gameError" in result && result.gameError) || (result.errors.length
        ? boundedText(
            ["FAIL: Room validation failed.", ...result.errors].join("\n"),
            "NEXT: Correct the reported references and retry.",
          )
        : params.operations
          ? "PASS: Room saved."
          : "PASS: Room read.");
      return roomSaveResult(text, result, panorama);
    },
  });
}
