// Adapted from probably-stolen-mod-repo 6d853af, .pi/lib/asset-search.ts.
// Word scoring from terraria-mod-repo 7a59501, .pi/lib/asset-search.ts.
// Adapted from victoria3-mod-repo 852ecb8, distanceWithin.
function distanceWithin(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

export function normalizeAssetName(text: string) {
  return text.normalize("NFKC")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

function wordScore(term: string, word: string) {
  if (term === word) return 100;
  if (/\p{Script=Han}/u.test(term)) return word.includes(term) ? 95 : 0;
  if (term === word + "s" || word === term + "s" || word === term + "ed") return 90;
  if (word.startsWith(term)) return 80;
  if (word.endsWith(term)) return 60;
  if (word.includes(term)) return 70;
  // Guess only similar English words. Avoid edit distance on long paths and IDs.
  if (!/^[a-z]{4,64}$/.test(term) || !/^[a-z]+$/.test(word)) return 0;
  const distance = distanceWithin(term, word, term.length >= 6 ? 2 : 1);
  if (distance === 1) return 55;
  return distance === 2 && term.length >= 6 ? 35 : 0;
}

// Both arguments are normalized. Reserve 100 for a full field match.
export function scoreAssetName(query: string, name: string) {
  if (!query || !name) return 0;
  if (query === name) return 100;
  if (/^\d+$/.test(query)) return name.includes(query) ? 70 : 0;
  if (/\p{Script=Han}/u.test(query) && !query.includes(" ")) return name.includes(query) ? 95 : 0;
  const terms = query.split(" ");
  const words = name.split(" ");
  let sum = 0;
  for (const term of terms) {
    let best = 0;
    for (const word of words) best = Math.max(best, wordScore(term, word));
    sum += best;
  }
  return Math.min(99, Math.round(sum / terms.length));
}

export function assetKeywords(keywords: string[]) {
  return [...new Set(keywords.map(normalizeAssetName).filter(Boolean))];
}

// Keep the best contribution per keyword across fields and NPC appearances.
export class AssetRank {
  private scores = new Map<string, number>();
  private fields = new Set<string>();
  score = 0;
  total = 0;

  add(terms: string[], fields: Record<string, unknown>, weight = 1) {
    let best = 0;
    for (const [field, value] of Object.entries(fields)) {
      if (value == null || value === "") continue;
      const name = normalizeAssetName(String(value));
      for (const term of terms) {
        if (field === "id" && name !== term) continue;
        const score = Math.round(scoreAssetName(term, name) * weight);
        if (!score) continue;
        this.fields.add(field);
        best = Math.max(best, score);
        const previous = this.scores.get(term) ?? 0;
        if (score > previous) {
          this.scores.set(term, score);
          this.total += score - previous;
        }
      }
    }
    this.score = Math.max(this.score, best);
    return best;
  }

  result() {
    return { score: this.score, matchedFields: [...this.fields], matchedKeywords: [...this.scores.keys()] };
  }

  static compare(a: AssetRank, b: AssetRank) {
    return b.score - a.score || b.scores.size - a.scores.size || b.total - a.total;
  }
}

export function rankAssetMatch(terms: string[], fields: Record<string, unknown>) {
  const rank = new AssetRank();
  rank.add(terms, fields);
  return rank;
}
