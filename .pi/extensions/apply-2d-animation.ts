import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { applyIdle } from "../lib/manage-mod-assets";
import { animationMethods } from "../lib/movement-defaults";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "apply_2d_animation",
    label: "Apply 2D animation",
    description: "Apply an approved animation to one ExtraAnim segment, a RoleModel file or one NPC. The manifest identifies the segment or action. This replaces the entire segment or action, even for pose. Do not use it to change one frame of a sequence. Changes to a shared file affect all its users.",
    promptGuidelines: [
      "Use apply_2d_animation only after the player confirms the change.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "Bound mod directory containing Project_Depersonal." }),
      file: Type.Optional(Type.String({ minLength: 1, description: "Optional. RoleModel or ExtraAnim file relative to Config. Required for ExtraAnim. Takes priority over roleId and modelName." })),
      roleId: Type.Optional(Type.Integer({ minimum: 0, description: "Optional. Target NPC character ID. Required without file." })),
      modelName: Type.Optional(Type.String({ minLength: 1, description: "Optional. Current RoleModel name of the target NPC. Required without file." })),
      type: Type.Union(animationMethods.map(type => Type.Literal(type)), { description: "Generation method used for the approved candidate. Use idle for a single idle frame." }),
      manifestPath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Animation manifest path. Required for all actions except idle. Exactly one of manifestPath and firstFramePath is required." })),
      firstFramePath: Type.Optional(Type.String({ minLength: 1, description: "Optional. High-resolution PNG path for a single-frame idle. Exactly one of manifestPath and firstFramePath is required." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await applyIdle(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      return {
        content: [{ type: "text", text: (params.file ? "PASS: Animation applied.\n" : "PASS: NPC animation applied.\n") + JSON.stringify(result) }],
        details: result,
      };
    },
  });
}
