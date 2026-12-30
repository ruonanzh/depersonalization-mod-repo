import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { AssetRank, assetKeywords, assetResults } from "../.pi/lib/asset-search.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { configSource, shippedConfigs, tableFiles } from "./shipped-configs.ts";

type Match = { rank: AssetRank, source: string, key: string, type: string, actions?: string[], path?: string,
  id?: string, model?: string, skin?: string, defaultAction?: string,
  atlas?: string, textures?: string[], mappings?: Mapping[] };
type Mapping = { key: string, configured: string, clip?: string, match: "exact" | "case_only" | "missing" | "unverified" };
type Action = { Key: string, SpineAnimationName: string };

export function resolveMapping(key: string, configured: string, names?: string[]): Mapping {
  if (!names) return { key, configured, match: "unverified" };
  if (names.includes(configured)) return { key, configured, clip: configured, match: "exact" };
  const similar = names.filter(name => name.toLowerCase() === configured.toLowerCase());
  if (similar.length === 1) return { key, configured, clip: similar[0], match: "case_only" };
  return { key, configured, match: similar.length ? "unverified" : "missing" };
}

export function* spineFiles(folder: string): Generator<string> {
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) yield* spineFiles(file);
    else if (entry.isFile()) yield file;
  }
}

export async function findAnimation(assets: string, terms: string[], table?: Map<string, string>) {
  const keywords = assetKeywords(terms, table);
  const records: Match[] = [], clips: Match[] = [];
  const unreadable: string[] = [];
  const sourceOf = (file: string) => configSource(assets, file).split(sep).join("/");
  for (const root of shippedConfigs(assets)) {
    const configs = new Map<string, { path: string, atlas?: string }>();
    const aliases = new Map<string, string[]>();
    const roles = new Map<Match, Action[]>();
    for (const type of ["SpineAnim", "RoleModel", "ExtraAnim", "SkinAnimItem", "ArtSpineConfig"]) {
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
          if (type === "SpineAnim" && typeof d.JsonFilePath === "string") {
            configs.set(key, { path: d.JsonFilePath.replaceAll("\\", "/"), atlas: d.AtlasTextFilePath?.replaceAll("\\", "/") });
          }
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
          if (!rank.score) continue;
          const record: Match = { rank, source, key, type, path: d.JsonFilePath || undefined,
            id: d.ArchiveId, model: d.SpineAnimConfigName, skin: d.SpineSkinName, defaultAction: d.DefaultPlayAnim,
            actions: [...new Set([...matched, ...actions])].slice(0, 10) };
          records.push(record);
          if (type === "RoleModel" && d.SpineAnimConfigName) {
            record.path = configs.get(d.SpineAnimConfigName)?.path;
            const mappings: Action[] = (d.SpineAnimationList ?? []).filter((a: Action) =>
              typeof a?.SpineAnimationName === "string" && a.SpineAnimationName);
            const priority = (a: Action) => Number(matched.includes(a.Key) || matched.includes(a.SpineAnimationName));
            roles.set(record, mappings.sort((a, b) => priority(b) - priority(a)).slice(0, 10));
            if (record.path) aliases.set(record.path, [...(aliases.get(record.path) ?? []), key]);
          }
        } catch { unreadable.push(source); }
      }
    }
    // Discover actual clips independently. Never open paths supplied by configuration records.
    const folder = join(root, "SpineAnims");
    const files = new Map([...spineFiles(folder)].map(file => [relative(folder, file).split(sep).join("/"), file]));
    const skeletons = new Map<string, string[]>();
    for (const [path, file] of files) {
      if (!path.endsWith(".json")) continue;
      const source = sourceOf(file);
      try {
        const animations = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")).animations;
        if (!animations || typeof animations !== "object" || Array.isArray(animations)) {
          unreadable.push(source);
          continue;
        }
        const names = Object.keys(animations);
        skeletons.set(path, names);
        const linked = [...configs].filter(([, config]) => config.path === path);
        const atlas = linked[0]?.[1].atlas || path.replace(/\.json$/, ".atlas.txt");
        const atlasFile = files.get(atlas);
        const pages: string[] = [];
        if (atlasFile) {
          try {
            const prefix = atlas.slice(0, atlas.lastIndexOf("/") + 1);
            for (const section of readFileSync(atlasFile, "utf8").trim().split(/\r?\n\s*\r?\n/)) {
              const page = prefix + section.split(/\r?\n/, 1)[0].trim();
              if (files.has(page) && /\.png$/i.test(page)) pages.push(page);
            }
          } catch { unreadable.push(sourceOf(atlasFile)); }
        }
        for (const key of names) {
          const rank = new AssetRank();
          rank.add(keywords, { key, path, model: basename(file, ".json") });
          for (const [config] of linked) rank.add(keywords, { config });
          for (const role of aliases.get(path) ?? []) rank.add(keywords, { role });
          if (rank.score) clips.push({ rank, source, key, type: "SpineClip", path, model: basename(file, ".json"),
            atlas: atlasFile ? atlas : undefined, textures: pages });
        }
      } catch { unreadable.push(source); }
    }
    for (const [record, entries] of roles) {
      const names = record.path ? skeletons.get(record.path) : undefined;
      record.mappings = entries.map(a => resolveMapping(a.Key, a.SpineAnimationName, names));
    }
  }
  const compare = (a: Match, b: Match) => AssetRank.compare(a.rank, b.rank)
    || a.key.localeCompare(b.key) || a.source.localeCompare(b.source);
  return assetResults(assets, "animation", records.sort(compare), clips.sort(compare), unreadable);
}
