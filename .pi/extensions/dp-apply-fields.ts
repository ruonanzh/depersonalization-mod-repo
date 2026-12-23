import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { applyFieldPage } from "../lib/dp-field-page";
import { previewImage } from "../lib/editor-image";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("dp-apply-fields", {
    ...{ previewImage },
    description: "Save supported fields in the current mod and synchronize bound display text with Chinese localization.",
    async handler(args, ctx) {
      await applyFieldPage(ctx.cwd, ctx.sessionManager.getEntries(), args);
    },
  });
}
