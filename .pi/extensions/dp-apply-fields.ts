import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { applyFieldPage } from "../lib/dp-field-page";
import { saveDocument } from "../lib/sheet-save";
import { previewImage } from "../lib/editor-image";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("dp-apply-fields", {
    ...{ previewImage, acceptsEditorDocument: true },
    description: "Save supported fields in the current mod and synchronize bound display text with Chinese localization.",
    async handler(args, ctx) {
      const { editorChange } = ctx as typeof ctx & {
        editorChange?: Parameters<typeof saveDocument>[0] & { savedContent?: string };
      };
      if (editorChange) {
        editorChange.savedContent = await saveDocument(editorChange);
        return;
      }
      await applyFieldPage(ctx.cwd, ctx.sessionManager.getEntries(), args);
    },
  });
}
