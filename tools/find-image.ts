import { existsSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { AssetRank, assetKeywords, assetResults, rankAssetMatch } from "../.pi/lib/asset-search.ts";
import { legacyResourceLists, readAssetConfig, resourceRows } from "../.pi/lib/editor-assets.ts";
import { object } from "../.pi/lib/room-design.ts";
import { shippedConfigs } from "./shipped-configs.ts";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { sceneMaterials } from "../.pi/lib/scene-materials.ts";
import { sceneMaterialLabels } from "../.pi/lib/scene-material-labels.ts";

const imageTypes = Object.keys(legacyResourceLists).map(Number).filter(type => type >= 1001 && type <= 1023);
export type ImageEntry = { type: number, key: string, path: string, ext: string, source: string,
  sourceType: "base_game" | "bundled_project" };

export async function imageCatalog(assets: string | undefined, types: number[], unreadable: string[]) {
  const entries: ImageEntry[] = [];
  if (!assets) {
    for (const catalog of candidateIndex().sources) {
      const source = catalog.path("InternalConfigure.txt");
      const sourceType = catalog.source === "base" ? "base_game" : "bundled_project";
      for (const type of types) for (const rows of catalog.resources(type).values()) {
        const seen = new Set<string>();
        for (const { key, path, ext } of rows) {
          const id = JSON.stringify([path, ext]);
          if (!path || seen.has(id)) continue;
          seen.add(id);
          entries.push({ type, key, path, ext, source, sourceType });
        }
      }
    }
    return entries;
  }
  for (const root of shippedConfigs(assets)) {
    const file = join(root, "InternalConfigure.txt");
    if (root !== assets && !existsSync(file)) continue;
    const source = relative(assets, file);
    const data = await readAssetConfig(file).catch(() => undefined);
    const registry = object(object(data?.ResourceReferenceConfigure)?.value);
    if (!registry) {
      unreadable.push(source);
      continue;
    }
    const seen = new Set<string>();
    for (const type of types) {
      for (const row of resourceRows(registry, type)) {
        const { Key: key, Path: path, Ext } = object(row) ?? {};
        if (typeof key !== "string" || !key || typeof path !== "string" || !path) continue;
        const ext = typeof Ext === "string" ? Ext : "";
        const id = JSON.stringify([type, key, path, ext]);
        if (seen.has(id)) continue;
        seen.add(id);
        entries.push({ type, key, path, ext, source, sourceType: root === assets ? "base_game" : "bundled_project" });
      }
    }
  }
  return entries;
}

// Registration is not proof that a texture exists as a loose file.
function fileAvailable(assets: string, entry: ImageEntry) {
  const root = dirname(join(assets, entry.source));
  const path = (entry.path + entry.ext).replaceAll("\\", "/");
  if (path.includes(":") || path.split("/").includes("..")) return false;
  const base = root === assets ? assets : dirname(root);
  if (root !== assets && !path.startsWith("Resources/")) return false;
  const file = resolve(base, root === assets ? path : path.slice("Resources/".length));
  if (!file.startsWith(resolve(base) + sep)) return false;
  try {
    const actual = realpathSync(file);
    return actual.startsWith(realpathSync(base) + sep) && statSync(actual).isFile();
  } catch {
    return false;
  }
}

export async function rankedImages(assets: string | undefined, terms: string[], table: Map<string, string> | undefined,
  types: number[], unreadable: string[],
  relate?: (entries: ImageEntry[]) => (entry: ImageEntry, rank: AssetRank) => Record<string, unknown>,
  include?: (entry: ImageEntry) => boolean) {
  const keywords = assetKeywords(terms, table);
  const catalog = await imageCatalog(assets, types, unreadable);
  const entries = include ? catalog.filter(include) : catalog;
  const annotate = relate?.(entries);
  return entries.map(entry => {
    const rank = rankAssetMatch(keywords, { key: entry.key });
    rank.add(keywords, { path: entry.path }, 0.8);
    if (entry.type === 1021 && entry.sourceType === "base_game") {
      const labels = sceneMaterialLabels(entry.key, "", sceneMaterials().tags[entry.key]);
      rank.add(keywords, { category: labels.categories, chapter: labels.chapter }, 0.75);
    }
    // assetResults spreads only the displayed rows, so broad searches avoid thousands of disk checks.
    return { ...entry, rank, ...annotate?.(entry, rank),
      get reference() { return { ReferenceType: entry.type, Key: entry.key }; },
      get fileAvailable() { return assets ? fileAvailable(assets, entry) : undefined; } };
  }).filter(entry => entry.rank.score)
    .sort((a, b) => AssetRank.compare(a.rank, b.rank) || a.key.localeCompare(b.key) ||
      a.type - b.type || a.source.localeCompare(b.source) || a.path.localeCompare(b.path));
}

export async function findImage(assets: string | undefined, terms: string[], table?: Map<string, string>) {
  const unreadable: string[] = [];
  const ranked = await rankedImages(assets, terms, table, imageTypes, unreadable);
  const keywords = assetKeywords(terms, table);
  const source = assets ?? "snapshot:" + candidateIndex().build;
  let sprites = sceneMaterials().paths.flatMap(([path, key]) => {
    const labels = sceneMaterialLabels(key, path);
    const rank = rankAssetMatch(keywords, { key, path });
    rank.add(keywords, { category: labels.categories, atlas: labels.atlas, chapter: labels.chapter }, 0.75);
    return rank.score ? [{ key, path, rank, source, type: "EasySave_Sprite",
      sourceType: "scene_sprite", reference: { ResPath: path } }] : [];
  });
  if (assets && sprites.length) {
    const { sceneSpritePaths } = await import("./game-sprites.ts");
    const wanted = new Map<string, string>();
    for (const { path } of sprites) {
      const file = path.split(":")[0];
      wanted.set(file.toLowerCase(), file);
    }
    const installed = sceneSpritePaths(assets, wanted);
    sprites = sprites.filter(s => installed.has(s.path));
  }
  const matches = [...ranked, ...sprites].sort((a, b) => AssetRank.compare(a.rank, b.rank));
  return assetResults(source, "image", [], matches, unreadable);
}
