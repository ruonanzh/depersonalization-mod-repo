import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assetKeywords, assetResults, AssetRank, rankAssetMatch } from "../.pi/lib/asset-search.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { rankedImages } from "./find-image.ts";
import { configSource, shippedConfigs, tableFiles } from "./shipped-configs.ts";

export async function findMagic(assets: string, terms: string[], table?: Map<string, string>) {
  const keywords = assetKeywords(terms, table);
  const unreadable: string[] = [];
  const records: { rank: AssetRank, id: number, source: string, name?: string, description?: string,
    effect?: string, key?: string, icon?: { Key: string, ReferenceType: number }, path?: string,
    costs: unknown[], costRound?: number, targets: unknown[] }[] = [];
  for (const root of shippedConfigs(assets)) {
    for (const file of tableFiles(join(root, "Game", "Magic"))) {
      const source = configSource(assets, file);
      let row;
      try {
        const data = parseCompatibleEs3(readFileSync(file, "utf8"))?.Data as { value?: Record<string, any> } | undefined;
        row = data?.value;
      } catch { /* Treat unreadable originals as partial results. */ }
      if (!row || !Number.isInteger(row.Id) || (row.__type && String(row.__type).split(",")[0] !== "MOD.MagicData")) {
        unreadable.push(source);
        continue;
      }
      const id = row.Id, name = row.Name?.InputText, description = row.MagicDesc?.InputText;
      const effect = row.EffectDesc?.InputText, icon = row.SpritePathReference, path = row.SpritePath;
      const key = icon?.Key || (typeof path === "string" ? path.split("/").pop() : undefined);
      const rank = rankAssetMatch(keywords, { id, name, key });
      rank.add(keywords, { path }, 0.8);
      rank.add(keywords, { description, effect }, 0.4);
      if (rank.score) records.push({ rank, id, name, source, description, effect, key, icon, path,
        costs: row.Costs ?? [], costRound: row.CostRound, targets: row.TargetSelectDatas ?? [] });
    }
  }
  records.sort((a, b) => AssetRank.compare(a.rank, b.rank) || a.id - b.id || a.source.localeCompare(b.source));
  const icons = await rankedImages(assets, terms, table, [1008], unreadable);
  return assetResults(assets, "magic", records, icons, unreadable);
}
