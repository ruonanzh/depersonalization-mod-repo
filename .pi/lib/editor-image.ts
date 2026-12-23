import { join } from "node:path";
import { previewDirectory } from "../../tools/asset-previews";
import { runAssetWorker } from "./asset-worker";
import { recordedGame } from "./native-runtime";
import { configDir, PROJECT_NAME } from "./native-project";
import { boundedFile } from "./idle-animation-job";
import { candidateIndex } from "./candidate-index";

type Request = { cwd: string; modRoot: string; reference: string };
type Texture = { source: "game" | "bundled" | "project"; previewFile: string };

// The same resolver as room backgrounds handles project overrides, DLC PNGs
// and Unity sprites. Neither the editor nor the response supplies a file path.
export async function previewImage({ cwd, modRoot, reference }: Request) {
  let ref;
  try {
    ref = JSON.parse(reference);
  } catch {
    return;
  }
  if (ref?.source === "base" || ref?.source === "MDJX") {
    if (
      !["Item", "Charator", "Buff"].includes(ref.table) ||
      !Number.isInteger(ref.id)
    )
      return;
    const source =
      ref.source === "base" ? candidateIndex().base : candidateIndex().MDJX;
    const image = source
      .lookup(ref.table, ref.id)
      ?.references?.find(
        (r) =>
          r.field === "IconPathReference" ||
          r.field === "CharacterIconReference",
      );
    if (!image) return;
    ref = { type: image.ReferenceType, key: image.Key };
  }
  if (
    ![1001, 1004, 1006, 1007, 1011, 1021].includes(ref?.type) ||
    typeof ref.key !== "string" ||
    !ref.key ||
    ref.key.length > 512 ||
    /[/\\:\x00-\x1f]/.test(ref.key)
  )
    return;
  const game = recordedGame(cwd);
  if (!game.ok) return;
  const assets = game.streamingAssets;
  const image = await runAssetWorker<Texture | undefined>({
    kind: "room-preview-texture",
    root: join(modRoot, PROJECT_NAME, configDir),
    assets,
    reference: { type: ref.type, key: ref.key },
  });
  if (!image) return;
  const root =
    image.source === "game"
      ? previewDirectory()
      : image.source === "bundled"
        ? assets
        : modRoot;
  return boundedFile(root, image.previewFile, 8 * 1024 * 1024);
}
