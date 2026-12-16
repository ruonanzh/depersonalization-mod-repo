import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { applyIdle } from "../lib/manage-mod-assets";
import { MOD_DIR_PARAMETER } from "../lib/native-project";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "apply_2d_animation",
    label: "Apply NPC idle",
    description: "Apply an approved idle animation or single still to one NPC in the bound project.",
    promptGuidelines: [
      "Use apply_2d_animation only after the player confirms applying an idle. Pass the current roleId and modelName with manifestPath from generate_2d_animation. For an explicitly requested single-frame idle, pass firstFramePath instead.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      roleId: Type.Integer({ minimum: 0 }),
      modelName: Type.String({ minLength: 1 }),
      type: Type.Literal("idle"),
      manifestPath: Type.Optional(Type.String({ minLength: 1 })),
      firstFramePath: Type.Optional(Type.String({ minLength: 1 })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await applyIdle(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
      return {
        content: [{ type: "text", text: "PASS: NPC idle applied.\n" + JSON.stringify(result) }],
        details: result,
      };
    },
  });
}
