import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { applyIdle } from "../lib/manage-mod-assets";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "apply_2d_animation",
    label: "Apply NPC animation",
    description: "Apply an approved idle, walk, or run animation or a single idle frame to one NPC in the bound project.",
    promptGuidelines: [
      "Use apply_2d_animation only after the player confirms the change.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "Bound mod directory containing Project_Depersonal." }),
      roleId: Type.Integer({ minimum: 0, description: "Target NPC character ID." }),
      modelName: Type.String({ minLength: 1, description: "Current RoleModel name of the target NPC." }),
      type: Type.Union([Type.Literal("idle"), Type.Literal("walk"), Type.Literal("run")], { description: "Animation type." }),
      manifestPath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Animation manifest path. Required for walk and run. Exactly one of manifestPath and firstFramePath is required." })),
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
