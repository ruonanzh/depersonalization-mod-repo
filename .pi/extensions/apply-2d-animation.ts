import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { applyIdle } from "../lib/manage-mod-assets";
import { animationTypes } from "../lib/movement-defaults";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "apply_2d_animation",
    label: "Apply NPC animation",
    description: "Apply an approved animation, single-frame combat action, or single idle frame to one NPC in the bound project.",
    promptGuidelines: [
      "Use apply_2d_animation only after the player confirms the change.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "Bound mod directory containing Project_Depersonal." }),
      roleId: Type.Integer({ minimum: 0, description: "Target NPC character ID." }),
      modelName: Type.String({ minLength: 1, description: "Current RoleModel name of the target NPC." }),
      type: Type.Union(animationTypes.map(type => Type.Literal(type)), { description: "Animation type." }),
      manifestPath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Animation manifest path. Required for all actions except idle. Exactly one of manifestPath and firstFramePath is required." })),
      firstFramePath: Type.Optional(Type.String({ minLength: 1, description: "Optional. High-resolution PNG path for a single-frame idle. Exactly one of manifestPath and firstFramePath is required." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await applyIdle(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      return {
        content: [{ type: "text", text: "PASS: NPC animation applied.\n" + JSON.stringify(result) }],
        details: result,
      };
    },
  });
}
