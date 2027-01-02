import type { Preview } from "./asset-previews.ts";
import { fillGamePreviews, type SpriteGeometry } from "./game-sprites.ts";

type EditorTexturePreview = {
  type: number;
  key: string;
  resourcePath?: string;
  source?: string | null;
  sourceType?: string;
  previewFile?: string | null;
  geometry?: SpriteGeometry;
};

export async function fillEditorTexturePreviews(gameAssets: string | undefined, requests: readonly EditorTexturePreview[]) {
  if (!gameAssets) return;
  // A bundled key can shadow an unrelated base sprite with the same name.
  const jobs = requests.filter(request => request.source === "game" && !request.previewFile &&
    (request.sourceType === undefined || request.sourceType === "base_game")).map(request => ({
    key: request.key,
    scene: request.resourcePath ? { resourcePath: request.resourcePath } : { resourceType: request.type, resourceKey: request.key },
    target: { preview: null as Preview | null, geometry: undefined as SpriteGeometry | undefined },
    request,
  }));
  await fillGamePreviews(gameAssets, jobs, [], true);
  for (const { request, target } of jobs) {
    if (target.preview) request.previewFile = target.preview.image;
    if (request.resourcePath || [1013, 1018, 1021, 1023].includes(request.type)) request.geometry = target.geometry;
  }
}
