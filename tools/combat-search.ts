import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AssetRank, assetResults, assetResultLimit, filterRankedAssets } from "../.pi/lib/asset-search.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { rankedImages, type ImageEntry } from "./find-image.ts";
import { configSource, shippedConfigs, tableFiles } from "./shipped-configs.ts";

import { candidateIndex } from "../.pi/lib/candidate-index.ts";
type Origin = ImageEntry["sourceType"];
type Ref = { ReferenceType: number; Key: string };
type CombatRecord = { rank: AssetRank, source: string, table: string, sourceType: Origin, paths?: string[],
  references?: Ref[], effects?: Ref[] };

export function combatRows(assets: string, name: string, unreadable: string[]) {
  const rows: { root: string, source: string, sourceType: Origin, data: Record<string, any> }[] = [];
  for (const root of shippedConfigs(assets)) {
    for (const file of tableFiles(join(root, "Game", name))) {
      const source = configSource(assets, file);
      try {
        const row = parseCompatibleEs3(readFileSync(file, "utf8"))?.Data as { value?: Record<string, any> } | undefined;
        if (row?.value && typeof row.value === "object" && !Array.isArray(row.value)) {
          rows.push({ root, source, sourceType: root === assets ? "base_game" : "bundled_project", data: row.value });
          continue;
        }
      } catch { /* Preserve other readable records. */ }
      unreadable.push(source);
    }
  }
  return rows;
}

function relatedResources(records: CombatRecord[], entries: ImageEntry[]) {
  const byRef = new Map<string, ImageEntry[]>(), byPath = new Map<string, ImageEntry[]>();
  const links = new Map<ImageEntry, CombatRecord>();
  for (const entry of entries) {
    const ref = entry.type + ":" + entry.key;
    byRef.set(ref, [...byRef.get(ref) ?? [], entry]);
    byPath.set(entry.path, [...byPath.get(entry.path) ?? [], entry]);
  }
  for (const record of records) {
    const root = dirname(dirname(dirname(record.source)));
    function link(matches: ImageEntry[] = []) {
      const local = matches.filter(entry => dirname(entry.source) === root);
      const candidates = local.length ? local : matches.filter(entry => entry.sourceType === "base_game");
      if (candidates.length === 1 && !links.has(candidates[0])) links.set(candidates[0], record);
    }
    function visit(value: unknown) {
      if (!value || typeof value !== "object" || value instanceof AssetRank) return;
      if ("ReferenceType" in value && "Key" in value && typeof value.Key === "string")
        link(byRef.get(value.ReferenceType + ":" + value.Key));
      else for (const child of Object.values(value)) visit(child);
    }
    visit(record);
    for (const path of record.paths ?? []) link(byPath.get(path));
  }
  return (entry: ImageEntry, rank: AssetRank) => {
    const linked = links.get(entry);
    if (linked) rank.addRelated(linked.rank);
    return {
      ...(linked ? { linkedFrom: linked.source } : {}),
      ...(entry.type === 10001 ? { resourceKind: "effect_prefab" } :
        entry.type === 1023 || linked?.table === "ExtraAnim" ? { resourceKind: "effect_frame" } : {}),
    };
  };
}

export async function finishCombat<T extends CombatRecord>(assets: string | undefined, kind: string, terms: string[],
  table: Map<string, string> | undefined, records: T[], types: number[], unreadable: string[]) {
  records.sort((a,b) => AssetRank.compare(a.rank,b.rank) || a.table.localeCompare(b.table) || a.source.localeCompare(b.source));
  const visible = filterRankedAssets(records).kept.slice(0, assetResultLimit);
  // ExtraAnim can borrow scene or text-room images. Only include the specific frames it references.
  const usedTypes = new Set(types), borrowed = new Set<string>();
  for (const row of visible) if (row.table === "ExtraAnim") {
    for (const ref of row.effects ?? row.references ?? []) {
      if (types.includes(ref.ReferenceType)) continue;
      usedTypes.add(ref.ReferenceType);
      borrowed.add(ref.ReferenceType + ":" + ref.Key);
    }
  }
  const resources = await rankedImages(assets, terms, table, [...usedTypes], unreadable,
    entries => relatedResources(visible, entries),
    borrowed.size ? entry => types.includes(entry.type) || borrowed.has(entry.type + ":" + entry.key) : undefined);
  return assetResults(assets ?? "snapshot:" + candidateIndex().build, kind, records, resources, unreadable);
}
