import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { AssetRank, assetKeywords, assetResults } from "../.pi/lib/asset-search.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { shippedConfigs, tableFiles } from "./shipped-configs.ts";

type Match = { rank: AssetRank, source: string, key: string, type: string, actions?: string[], path?: string,
  id?: string, model?: string, skin?: string, defaultAction?: string };

function* spineFiles(folder: string): Generator<string> {
  if (!existsSync(folder)) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) yield* spineFiles(file);
    else if (entry.isFile() && entry.name.endsWith(".json")) yield file;
  }
}

export async function findAnimation(assets: string, terms: string[], table?: Map<string, string>) {
  const keywords = assetKeywords(terms, table);
  const records: Match[] = [], clips: Match[] = [];
  const unreadable: string[] = [];
  const sourceOf = (file: string) => relative(assets, file).split(sep).join("/");
  for (const root of shippedConfigs(assets)) {
    for (const type of ["RoleModel", "ExtraAnim", "SkinAnimItem", "SpineAnim", "ArtSpineConfig"]) {
      const folder = type === "ArtSpineConfig" ? join(root, type) : join(root, "Game", type);
      for (const file of tableFiles(folder)) {
        const source = sourceOf(file);
        try {
          const data = parseCompatibleEs3(readFileSync(file, "utf8"))?.Data as { value?: Record<string, any> } | undefined;
          const d = data?.value;
          if (!d || typeof d !== "object") {
            unreadable.push(source);
            continue;
          }
          const key = d.ModelName || d.EffectName || d.Key || d.SpineModelName || d.DisplayName || basename(file, ".txt");
          const rank = new AssetRank();
          rank.add(keywords, { key, id: d.ArchiveId, skin: d.SpineSkinName, model: d.SpineAnimConfigName,
            path: d.JsonFilePath, defaultAction: d.DefaultPlayAnim });
          const actions = new Set<string>();
          for (const a of [...(d.AnimationList ?? []), ...(d.SpineAnimationList ?? []), ...(d.Presentations ?? [])]) {
            for (const action of [a?.Key, a?.AnimName, a?.SpineAnimationName, a?.Name]) {
              if (typeof action === "string" && action) actions.add(action);
            }
          }
          const matched: string[] = [];
          for (const action of actions) {
            if (rank.add(keywords, { action })) matched.push(action);
          }
          if (rank.score) records.push({ rank, source, key, type, path: d.JsonFilePath || undefined,
            id: d.ArchiveId, model: d.SpineAnimConfigName, skin: d.SpineSkinName, defaultAction: d.DefaultPlayAnim,
            actions: [...new Set([...matched, ...actions])].slice(0, 10) });
        } catch { unreadable.push(source); }
      }
    }
    // Discover actual clips independently. Never open paths supplied by configuration records.
    const folder = join(root, "SpineAnims");
    for (const file of spineFiles(folder)) {
      const source = sourceOf(file);
      const path = relative(folder, file).split(sep).join("/");
      try {
        const animations = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")).animations;
        if (!animations || typeof animations !== "object" || Array.isArray(animations)) {
          unreadable.push(source);
          continue;
        }
        for (const key of Object.keys(animations)) {
          const rank = new AssetRank();
          rank.add(keywords, { key, path, model: basename(file, ".json") });
          if (rank.score) clips.push({ rank, source, key, type: "SpineClip", path, model: basename(file, ".json") });
        }
      } catch { unreadable.push(source); }
    }
  }
  const compare = (a: Match, b: Match) => AssetRank.compare(a.rank, b.rank)
    || a.key.localeCompare(b.key) || a.source.localeCompare(b.source);
  return assetResults(assets, "animation", records.sort(compare), clips.sort(compare), unreadable);
}
