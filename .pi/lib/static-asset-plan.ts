import { AssetGenerationError } from "./asset-generation-error.ts";

import { staticArt, recipeFor, type ArtType } from "./static-art.ts";

export const staticAssetTypes = ["general", "item", "magic", "npc", "npc-icon", "shop", "cover"] as const;
export type StaticAssetType = typeof staticAssetTypes[number];
export const generationTypes = ["general", ...Object.keys(staticArt) as ArtType[], "idleFrame"] as const;
export type GenerationType = typeof generationTypes[number];
export type ImageSize = { width: number; height: number };
export type AssetPlan = {
  source: ImageSize;
  output: ImageSize;
  factor: number;
  background: "opaque" | "transparent" | "auto";
};

const seedreamMinPixels = 921_600;
const seedreamMaxPixels = 8_294_400;
const presets = {
  idleFrame: { size: { width: 48, height: 64 }, background: "transparent" },
  general: { size: { width: 2048, height: 2048 }, background: "auto" },
} as const;

export function planStaticAsset(type: GenerationType = "general", size?: string, requestedBackground?: "opaque" | "transparent"): AssetPlan {
  const preset = type === "general" || type === "idleFrame" ? presets[type] : recipeFor(type);
  if (!preset) throw new AssetGenerationError("ASSET_TYPE_INVALID", "Select a supported image type.");
  const dimensions = size === undefined ? undefined : /^([1-9]\d{0,4})x([1-9]\d{0,4})$/i.exec(size);
  if (dimensions === null)
    throw new AssetGenerationError("ASSET_SIZE_INVALID", "Use a final canvas in WIDTHxHEIGHT pixels.");
  const output = dimensions ? { width: Number(dimensions[1]), height: Number(dimensions[2]) } : preset.size;
  if (!output) throw new AssetGenerationError("ASSET_SIZE_INVALID", "Use a final canvas in WIDTHxHEIGHT pixels.");
  const { width, height } = output;
  const pixels = width * height;
  if (pixels > seedreamMaxPixels || Math.max(width, height) / Math.min(width, height) > 16) {
    throw new AssetGenerationError("ASSET_SIZE_INVALID", "Choose a canvas within the Seedream area and aspect ratio limits.");
  }
  // An integer grid covers the whole canvas and keeps Unfake from cropping either edge.
  const factor = Math.ceil(Math.sqrt(seedreamMinPixels / pixels));
  const background = type === "general" && requestedBackground ? requestedBackground : preset.background;
  return { source: { width: width * factor, height: height * factor }, output, factor, background };
}
