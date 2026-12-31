import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { manageAssets } from "../lib/manage-mod-assets";
import { MOD_DIR_PARAMETER } from "../lib/native-project";
import { staticAssetTypes } from "../lib/static-asset-generation.ts";
import { boundedText } from "../lib/tool-output";

const modDir = Type.String({ minLength: 1, description: MOD_DIR_PARAMETER });
const previewModDir = Type.String({
  minLength: 1,
  description: "Existing mod folder bound to this session, for example your_mods/night_train. Preview works without Project_Depersonal.",
});
const type = Type.Integer({ minimum: 1001, maximum: 1023, description: "Game texture ReferenceType from the target field or a matching resource. Use 1001 for character head icons." });
const key = Type.String({ minLength: 1, description: "Resource key within this type. Use an existing key for list or replace and a new filename-safe key for register." });
const digest = (description: string) => Type.String({ pattern: "^[a-f0-9]{64}$", description });
const expectedHash = digest("Optional hash from list. Supply it to reject changes to the target since inspection.");
const sourcePath = Type.String({ minLength: 1, description: "Absolute or workspace-relative image path. Only preview accepts a public HTTP(S) image URL. For writes, use the local file or the previewPath from preview." });
const assetType = Type.Optional(Type.Union(staticAssetTypes.map(value => Type.Literal(value)), {
  description: "Fit a finished image to the target canvas without cropping or stretching. Use npc-icon for portraits, npc for full-body art, item or magic for icons, shop for shop art, cover for module covers. Use general or omit to keep the original size. Omit for generated previews.",
}));
const npcPortrait = Type.Optional(Type.Object({
  characterId: Type.Integer({ minimum: 0 }), modelName: Type.String({ minLength: 1 }), expectedKey: Type.String(),
}, { description: "Only for the default portrait on an NPC’s RoleModel (type 1001). Omit for CharacterIconReference and other direct image fields. Supply characterId (number), modelName (current RoleModel name) and expectedKey (current default portrait key or empty string). Copy a game or shared model for this NPC only. Return modelName and copied with the registration." }));
const moduleKey = Type.String({ minLength: 1, description: "Module directory name under Config/GameModules." });

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "manage_mod_assets",
    label: "Manage Mod Assets",
    description: "List project images, preview an image in .preview, register a new key, replace an existing image, or set a missing module cover. Register and replace validate sourcePath, convert supported still images to PNG at original size and write to the project. Returns JSON on success.",
    promptGuidelines: [
      "If the player requests a finished image as is, use manage_mod_assets without asking again. Get approval before applying a generated or edited image. Only preview works without Project_Depersonal.",
      "Use manage_mod_assets list to check uses, sharedWith and hash before replacing an existing image. To change only some users, register a new key.",
    ],
    parameters: Type.Union([
      Type.Object({ modDir, action: Type.Literal("list", { description: "List project PNG registrations and usage. Filter by type or key." }), type: Type.Optional(type), key: Type.Optional(key) }),
      Type.Object({ modDir: previewModDir, action: Type.Literal("preview", { description: "Preview a local image or public HTTP(S) image URL. Return previewPath, originalSize, width, height, converted, resized and hasTransparency." }), sourcePath, assetType }),
      Type.Object({ modDir: previewModDir, action: Type.Literal("preview", { description: "Preview the current image by texture type and key from the bound mod, DLC or game. Return previewPath for the Mod Page." }), type, key }),
      Type.Object({ modDir, action: Type.Literal("replace", { description: "Overwrite the existing file for all its users. Keep its key and path." }), type, key, sourcePath, expectedHash: Type.Optional(expectedHash) }),
      Type.Object({ modDir, action: Type.Literal("register", { description: "Write a new PNG and add its resource key to the project registry. By default, update the target reference separately." }), type, key, sourcePath, npcPortrait }),
      Type.Object({ modDir, action: Type.Literal("default-cover", { description: "Apply the bundled default cover only if the module has no cover key." }), moduleKey }),
    ]),
    async execute(_id, params, signal, _update, ctx) {
      try {
        const result = await manageAssets(ctx.cwd, ctx.sessionManager.getEntries(), params, signal);
        return { content: [{ type: "text", text: boundedText("PASS: Asset operation completed.\n" + JSON.stringify(result, (key, value) => key === "candidate" ? undefined : value, 2)) }],
          details: { ok: true, ...result } };
      } catch (error) {
        signal?.throwIfAborted();
        const message = error instanceof Error ? error.message : String(error);
        if (/^(INVALID_MOD_DIR|MOD_DIRECTORY_REQUIRED|MOD_WRITE_DENIED|ASSET_SOURCE_INVALID):/.test(message)) throw error;
        return { content: [{ type: "text", text: boundedText("FAIL: Asset operation failed.\n" + message, "NEXT: Correct the reported cause and retry.") }],
          details: { ok: false, message } };
      }
    },
  });
}
