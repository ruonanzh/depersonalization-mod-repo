import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { manageAssets } from "../lib/manage-mod-assets";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { boundedText } from "../lib/tool-output";

const modDir = Type.String({ minLength: 1, description: MOD_DIR_PARAMETER });
const previewModDir = Type.String({
  minLength: 1,
  description: "Existing mod folder bound to this session, for example your_mods/night_train. Preview works without Project_Depersonal.",
});
const type = Type.Integer({ minimum: 1001, maximum: 1023 });
const key = Type.String({ minLength: 1 });
const hash = Type.String({ pattern: "^[a-f0-9]{64}$" });

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "manage_mod_assets",
    label: "Manage Mod Assets",
    description: "List project PNG assets, preview a player-supplied image, replace or register a confirmed PNG, or apply the default cover in the bound mod.",
    parameters: Type.Union([
      Type.Object({ modDir, action: Type.Literal("list"), type: Type.Optional(type), key: Type.Optional(key) }),
      Type.Object({ modDir: previewModDir, action: Type.Literal("preview"), sourcePath: Type.String({ minLength: 1 }) }),
      Type.Object({ modDir, action: Type.Literal("replace"), type, key, candidate: hash, expectedHash: hash }),
      Type.Object({ modDir, action: Type.Literal("register"), type, key, candidate: hash }),
      Type.Object({ modDir, action: Type.Literal("default-cover"), moduleKey: key }),
    ]),
    async execute(_id, params, signal, _update, ctx) {
      try {
        const result = await manageAssets(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
        return { content: [{ type: "text", text: boundedText("PASS: Asset operation completed.\n" + JSON.stringify(result, null, 2)) }],
          details: { ok: true, ...result } };
      } catch (error) {
        signal?.throwIfAborted();
        const message = error instanceof Error ? error.message : String(error);
        if (/^(INVALID_MOD_DIR|MOD_DIRECTORY_REQUIRED|MOD_WRITE_DENIED):/.test(message)) throw error;
        return { content: [{ type: "text", text: boundedText("FAIL: Asset operation failed.\n" + message, "NEXT: Correct the reported cause and retry.") }],
          details: { ok: false, message } };
      }
    },
  });
}
