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
const type = Type.Integer({ minimum: 1001, maximum: 1023, description: "Game texture ReferenceType from the target field or a matching resource. Use 1001 for character head icons." });
const key = Type.String({ minLength: 1, description: "Resource key within this type. Use an existing key for list or replace and a new filename-safe key for register." });
const digest = (description: string) => Type.String({ pattern: "^[a-f0-9]{64}$", description });
const candidate = digest("The candidate returned by preview in this mod for the exact PNG to write.");
const expectedHash = digest("The current target hash returned by list before replacement.");
const sourcePath = Type.String({ minLength: 1, description: "Readable image path, absolute or workspace-relative. For generated art use the game-size previewPath." });
const moduleKey = Type.String({ minLength: 1, description: "Module directory name under Config/GameModules." });

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "manage_mod_assets",
    label: "Manage Mod Assets",
    description: "Inspect project PNGs, preview supplied or generated art, register or replace a PNG, or set a missing module cover. Returns a JSON result on success. Preview writes only to .preview. Register, replace and default-cover can change the project.",
    promptGuidelines: [
      "Use manage_mod_assets preview in the bound mod folder to get previewPath and candidate. All other actions require Project_Depersonal. Follow the task's confirmation rules before writing.",
      "Use manage_mod_assets list to check uses, sharedWith and hash before changing an existing image. Pass the preview candidate to register or replace. After register, update the intended references separately.",
    ],
    parameters: Type.Union([
      Type.Object({ modDir, action: Type.Literal("list", { description: "List project PNG registrations and usage. Filter by type or key." }), type: Type.Optional(type), key: Type.Optional(key) }),
      Type.Object({ modDir: previewModDir, action: Type.Literal("preview", { description: "Prepare a PNG and return its dimensions, previewPath and candidate." }), sourcePath }),
      Type.Object({ modDir, action: Type.Literal("replace", { description: "Overwrite the existing file for all its users. Keep its key and path." }), type, key, candidate, expectedHash }),
      Type.Object({ modDir, action: Type.Literal("register", { description: "Write a new PNG and add its resource key to the project registry." }), type, key, candidate }),
      Type.Object({ modDir, action: Type.Literal("default-cover", { description: "Apply the bundled default cover only if the module has no cover key." }), moduleKey }),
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
