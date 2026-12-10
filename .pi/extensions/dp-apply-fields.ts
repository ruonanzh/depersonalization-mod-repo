import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { applyFieldPage } from "../lib/dp-field-page";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("dp-apply-fields", {
    description: "Save bound character fields or text-room display text in the current mod.",
    async handler(args, ctx) {
      await applyFieldPage(ctx.cwd, ctx.sessionManager.getEntries(), args);
    },
  });
}
