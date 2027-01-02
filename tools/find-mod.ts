import { indexProject } from "../.pi/lib/mod-files.ts";
import {
  assetKeywords,
  rankAssetMatch,
  AssetRank,
  assetResults,
  assetResultLimit,
} from "../.pi/lib/asset-search.ts";
import { pinyinTable } from "../.pi/lib/pinyin.ts";
import { categories, findSnapshot } from "./find-snapshot.ts";

export async function listModRooms(parent: string) {
  const { rows, unreadable } = await indexProject(parent, "rooms");
  const modules = new Map(rows.filter(r => r.table === "Module").map(r => [r.module, r.key]));
  const rooms = rows.filter(r => r.table === "Room" && r.declared).map(({table, key, name, module, file, transferMap}) => {
    const folder = file.split("/").at(-3);
    return { table, key, name: name || key, module: modules.get(folder) ?? (module || folder), file, ...(transferMap && { transferMap }) };
  });
  return { stage: "candidates", rooms, shown: rooms.length, unreadable };
}

export async function findWithMod(
  parent: string,
  kind: string,
  terms: string[],
) {
  const index = await indexProject(parent);
  const keywords = assetKeywords(terms, pinyinTable());
  const [tables, types] = categories[kind] ?? [
    kind === "room" ? ["Room", "SceneTemplate"] : [],
    [],
  ];
  const ranked = index.rows
    .flatMap((row) => {
      const resource = row.table.startsWith("resource:");
      const type = resource ? Number(row.table.slice(9)) : undefined;
      if (kind !== "mod") {
        const include =
          type === undefined
            ? tables.includes(row.table)
            : kind === "image"
              ? type >= 1000 && type < 10000
              : kind === "music"
                ? type === 1
                : kind === "sound"
                  ? type === 2
                  : types.includes(type);
        if (!include) return [];
      }
      const { file, table, key, name, uniqueKey, path } = row;
      const rank = rankAssetMatch(keywords, {
        key,
        name,
        uniqueKey,
        path,
        file,
        table,
      });
      if (!rank.score) return [];
      return [
        {
          ...row,
          rank,
          sourceType: "current_mod",
          source: file,
          sourcePath: file,
          type: table,
          referenceType: type,
          ...(typeof key === "number" ? { id: key } : {}),
          selectable: index.selectable(table, key) && !row.cover,
          ambiguous: index.matches(table, key).length > 1,
        },
      ];
    })
    .sort((a, b) => AssetRank.compare(a.rank, b.rank));
  const local = assetResults(
    "current_mod",
    kind,
    ranked.filter((x) => !x.referenceType),
    ranked.filter((x) => x.referenceType),
    index.unreadable,
  );
  if (kind === "mod") return local;
  const base: Record<string, any> = await findSnapshot(kind, terms);
  const merge = (a: any[], b: any[]) =>
    [...a, ...(b ?? [])]
      .sort((x, y) => y.score - x.score)
      .slice(0, assetResultLimit);
  base.unreadable = [...index.unreadable, ...base.unreadable];
  base.total = (base.total ?? 0) + local.total;
  if (kind === "room") {
    base.rooms = merge(local.candidates, base.rooms);
    base.shown = base.rooms.length;
  } else {
    base.definitionMatches = base.total;
    base.candidates = merge(local.candidates, base.candidates);
    base.assetMatches = merge(local.assetMatches, base.assetMatches);
    base.shown = base.candidates.length;
    base.resourceShown = base.assetMatches.length;
    base.resourceMatches = (base.resourceMatches ?? 0) + local.resourceMatches;
  }
  return base;
}
