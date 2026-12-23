import { assetResults } from "../.pi/lib/asset-search.ts";
import { rankedImages } from "./find-image.ts";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";

export async function findAudio(assets: string | undefined, kind: "music" | "sound", terms: string[], table?: Map<string, string>) {
  const unreadable: string[] = [];
  const type = kind === "music" ? 1 : 2;
  const ranked = await rankedImages(assets, terms, table, [type], unreadable, entries => {
    // The catalog already removes duplicate registrations within each source.
    // Check all paths before ranking so a narrow search cannot hide a conflict.
    const seen = new Set<string>();
    const conflicts = new Set<string>();
    for (const { key } of entries) {
      if (seen.has(key)) conflicts.add(key);
      seen.add(key);
    }
    return entry => conflicts.has(entry.key) ? { ambiguous: true } : {};
  });
  return assetResults(assets ?? "snapshot:" + candidateIndex().build, kind, [], ranked, unreadable);
}
