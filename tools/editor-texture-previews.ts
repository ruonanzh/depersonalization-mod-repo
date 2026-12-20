import type { Preview } from "./asset-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";

type EditorTexturePreview = {
  type: number;
  key: string;
  source?: string | null;
  sourceType?: string;
  previewFile?: string | null;
};

export async function fillEditorTexturePreviews(gameAssets: string | undefined, requests: readonly EditorTexturePreview[]) {
  if (!gameAssets) return;
  // A bundled key can shadow an unrelated base sprite with the same name.
  const jobs = requests.filter(request => request.source === "game" && !request.previewFile &&
    (request.sourceType === undefined || request.sourceType === "base_game")).map(request => ({
    key: request.key,
    scene: { resourceType: request.type, resourceKey: request.key },
    target: { preview: null as Preview | null },
    request,
  }));
  await fillGamePreviews(gameAssets, jobs, [], true);
  for (const { request, target } of jobs) {
    if (target.preview) request.previewFile = target.preview.image;
  }
}
