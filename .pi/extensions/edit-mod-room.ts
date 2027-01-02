import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { editRoom, type RoomChange } from "../lib/edit-room";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { boundedText } from "../lib/tool-output";
import { previewFields, roomSaveResult, roomTargetFields } from "../lib/room-save-result";

const ref = Type.String({ pattern: "^-?[0-9]+$" });
const position = Type.Object({ x: Type.Number(), y: Type.Number(), z: Type.Number() });
const snapshot = Type.Object({ name: Type.String(), position: Type.Optional(position) });
const path = Type.Array(Type.Union([Type.String(), Type.Integer({ minimum: 0 })]), { minItems: 1 });
const operation = Type.Union([
  Type.Object({ op: Type.Literal("place_npc"), roleConfigId: Type.Integer({minimum:0, maximum:2147483647}),
    roleKey: Type.String({minLength:1}), position, modelKey: Type.Optional(Type.String({minLength:1})),
    overrideModelName: Type.Optional(Type.String({minLength:1})) }),
  Type.Object({ op: Type.Literal("place_prop"), nodeRef: ref, sourceRoomId: Type.Optional(Type.String({pattern: "^[a-f0-9]{24}$"})), name: Type.String({ minLength: 1 }), position }),
  Type.Object({ op: Type.Literal("move"), nodeRef: ref, position }),
  Type.Object({ op: Type.Literal("remove"), nodeRef: ref,
    keepInteractionRefs: Type.Optional(Type.Array(ref)), removeInteractionRefs: Type.Optional(Type.Array(ref)) }),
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

function changeLine(change: RoomChange) {
  if (change.op === "set") return "Set " + JSON.stringify(change.path) + ".";
  const before = change.before?.position;
  const after = change.op === "remove" ? undefined : change.after.position;
  const showZ = Boolean(before?.z || after?.z);
  function point(p: typeof before) {
    if (!p) return "unknown position";
    const axes = showZ ? [p.x, p.y, p.z] : [p.x, p.y];
    return "(" + axes.map(n => Number(n.toPrecision(12))).join(", ") + ")";
  }
  if (change.op === "remove") return "Removed " + JSON.stringify(change.before.name) + " from " + point(before) + ".";
  const name = JSON.stringify(change.after.name);
  if (change.op === "place_npc" && change.before && before && after && point(before) === point(after))
    return "Updated " + name + " at " + point(after) + ".";
  if (change.before) return "Moved " + name + " from " + point(before) + " to " + point(after) + ".";
  return "Added " + name + " at " + point(after) + ".";
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "edit_mod_room",
    label: "Edit Mod Room",
    description:
      "Read or patch a room in the bound mod. For area maps, roomStructure.mapNodes lists each place and its component path. Use set to change coordinates, display conditions, or travel events, including the destination RoomKey and landing point. For transfer maps, use roomStructure.nodes to find the branch. Read its path once to get the parent transform and the components of its child nodes. Edit the room node. Changes sync to its existing ModuleForm registration. For room events, use file and path to read conditions or steps from value. To update a list, use a set operation with the same path and the revised list. Omit the top-level path when writing. Use place_prop with a ref from roomStructure.props and a room position to place visible scenery. To copy a prop from another room, pass its roomId as sourceRoomId and its prop ref as nodeRef. Read gameplay nodes in interactions and npcs. Edits preserve ES3 Int64 IDs. Use place_npc with roleConfigId, roleKey, and a room position. It places an active NPC and returns its nodeRef. A saved batch returns the preview for that room type. Use remove with nodeRef to delete an NPC or a prop. If removal is blocked, inspect references before retrying. If interactions share the object's position, review them before removing it. Pass their node refs in keepInteractionRefs to leave those interactions in place. Pass refs from the warning in removeInteractionRefs to delete those interaction nodes with the object. External references block the entire edit.",
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      ...roomTargetFields,
      branchId: Type.Optional(Type.Integer({ description: "Branch to preview. Defaults to 0. For set operations, the field path determines which node is edited." })),
      path: Type.Optional({ ...path, description: "Field path inside the room record. Omit operations to read it." }),
      operations: Type.Optional(Type.Array(operation, { minItems: 1, maxItems: 32 })),
    }),
    outputSchema: Type.Object({
      text: Type.String(),
      file: Type.String(),
      errors: Type.Array(Type.String()),
      blockedRef: Type.Optional(ref),
      samePositionInteractions: Type.Optional(Type.Array(Type.Object({
        ref, node: Type.String(), key: Type.Optional(Type.Union([Type.String(),Type.Null()])),
        titles: Type.Array(Type.String()), position, branchId: Type.Union([Type.Integer(),Type.Null()]),
      }))),
      references: Type.Optional(Type.Array(Type.Object({
        file: Type.String(), path, kind: Type.String(), value: Type.String(),
        node: Type.Optional(Type.String()), title: Type.Optional(Type.String()), targetRef: Type.Optional(ref),
      }))),
      value: Type.Optional(Type.Unknown()),
      roomStructure: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      changes: Type.Optional(Type.Array(Type.Object({ op: Type.String(), nodeRef: Type.Optional(Type.String()),
        path: Type.Optional(path), before: Type.Optional(snapshot), after: Type.Optional(snapshot) }))),
      ...previewFields,
    }),
    async execute(_id, params, signal, _update, ctx) {
      const { panorama, ...result } = await editRoom(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      if ("blockedRef" in result && result.blockedRef) {
        const explicit = result.references.length > 0;
        const text = boundedText([explicit ? "FAIL: Room removal blocked by references." :
          "WARN: Interactions share the object's room position. No edits were saved.", "nodeRef: " + result.blockedRef,
          ...result.samePositionInteractions.map(i => ["same position", i.node, i.ref, i.titles.join(", "), JSON.stringify(i.position)].filter(Boolean).join(" | ")),
          ...result.references.map(r => [r.node, r.title, r.kind + " = " + r.value, r.targetRef, r.file, JSON.stringify(r.path)].filter(Boolean).join(" | ")),
        ].join("\n"), explicit ? "NEXT: Keep the object or update the listed references before retrying." :
          "NEXT: Keep the object, move the interactions, or retry remove. Put each listed ref in keepInteractionRefs or removeInteractionRefs.");
        return roomSaveResult(text, result);
      }
      const text = ("gameError" in result && result.gameError) || (result.errors.length
        ? boundedText(
            ["FAIL: Room validation failed.", ...result.errors].join("\n"),
            "NEXT: Correct the reported references and retry.",
          )
        : params.operations
          ? boundedText(["PASS: Room saved.", ...(result.changes ?? []).map(changeLine)].join("\n"))
          : "PASS: Room read.");
      return roomSaveResult(text, result, panorama);
    },
  });
}
