import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { applyFieldPage } from "../lib/dp-field-page";
import { saveDocument } from "../lib/sheet-save";
import { indexProject } from "../lib/mod-files";
import { previewImage } from "../lib/editor-image";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("dp-apply-fields", {
    ...{
      editorActions: {
        get_candidates: {
          mode: "read",
          async run({ modRoot }: { modRoot: string }) {
            const { rows, unreadable } = await indexProject(modRoot);
            return { rows, unreadable };
          },
        },
        get_image: {
          mode: "read",
          async run({
            cwd,
            modRoot,
            params,
          }: {
            cwd: string;
            modRoot: string;
            params: unknown;
          }) {
            if (typeof params !== "string" || !params || params.length > 1024)
              return null;
            const bytes = await previewImage({
              cwd,
              modRoot,
              reference: params,
            });
            if (
              !bytes ||
              bytes.length > 8 * 1024 * 1024 ||
              !Buffer.from(bytes.subarray(0, 8)).equals(
                Buffer.from("89504e470d0a1a0a", "hex"),
              )
            )
              return null;
            return {
              encoding: "base64",
              mime: "image/png",
              data: Buffer.from(bytes).toString("base64"),
            };
          },
        },
        save_document: { mode: "write", run: saveDocument },
      },
    },
    description:
      "Save supported fields in the current mod and synchronize bound display text with Chinese localization.",
    async handler(args, ctx) {
      await applyFieldPage(ctx.cwd, ctx.sessionManager.getEntries(), args);
    },
  });
}
