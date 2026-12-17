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

const minimumCandidates = 10;
export const assetResultLimit = 20;

// Fill up to ten even with weak matches, independently of the display limit.
export function filterRankedAssets<T extends { rank: AssetRank }>(ranked: T[]) {
  const cutoff = ranked.findIndex(({ rank }, index) => index >= minimumCandidates && rank.score < 50);
  if (cutoff < 0) return { kept: ranked, filteredCount: 0 };
  return { kept: ranked.slice(0, cutoff), filteredCount: ranked.length - cutoff };
}

type Keywords = string[] & { pinyin?: ReturnType<typeof pinyinMatcher> };

// The game's table supplies the first reading of each character. Keep it and
// all converted names local to this query, including searches across branches.
function pinyinMatcher(terms: string[], table: ReadonlyMap<string, string>) {
  const cache = new Map<string, string>();
  function convert(text: string) {
    const saved = cache.get(text);
    if (saved !== undefined) return saved;
    const spelling = text.replace(/\p{Script=Han}/gu, ch => table.get(ch)?.toLowerCase() ?? ch);
    cache.set(text, spelling);
    return spelling;
  }
  const queries = new Map(terms.map(term => {
    const chinese = /^\p{Script=Han}+$/u.test(term);
    const spelling = convert(term).replaceAll(" ", "");
    return [term, { chinese, spelling }];
  }));
  return (term: string, name: string) => {
    const query = queries.get(term);
    if (!query || !/^[a-z]+$/.test(query.spelling)) return;
    const { spelling, chinese } = query;
    let single = term.length === 1;
    if (!chinese) {
      // A reverse hit must span whole syllables, never a fragment like "eng"
      // inside "sheng". Count characters to apply the single-Han discount.
      if (!/^[a-z ]+$/.test(term) || !/\p{Script=Han}/u.test(name)) return;
      if (!convert(name).replaceAll(" ", "").includes(spelling)) return;
      let count = 0;
      for (const [run] of name.matchAll(/\p{Script=Han}+/gu)) {
        for (let i = 0; i < run.length && !count; i++) {
          let prefix = "";
          for (let j = i; j < run.length; j++) {
            prefix += convert(run[j]);
            if (!spelling.startsWith(prefix)) break;
            if (prefix === spelling) { count = j - i + 1; break; }
          }
        }
      }
      if (!count) return;
      single = count === 1;
    }
    const text = convert(name);
    const compact = text.replaceAll(" ", "");
    if (!compact.includes(spelling)) return;
    if (compact === spelling) return { spelling, score: single ? 70 : 88 };
    const whole = text.split(" ").some((_, i, words) => {
      let part = "";
      for (let j = i; j < words.length && part.length < spelling.length; j++) part += words[j];
      return part === spelling;
    });
    return { spelling, score: whole ? (single ? 65 : 85) : (single ? 40 : 75) };
  };
}

export function assetKeywords(keywords: string[], table?: ReadonlyMap<string, string>): Keywords {
  const terms: Keywords = [...new Set(keywords.map(normalizeAssetName).filter(Boolean))];
  if (table?.size) terms.pinyin = pinyinMatcher(terms, table);
  return terms;
}

// Keep the best contribution per keyword across fields and NPC appearances.
export class AssetRank {
  private scores = new Map<string, number>();
  private fields = new Set<string>();
  private matchedPinyin?: string;
  score = 0;
  total = 0;

  add(terms: Keywords, fields: Record<string, unknown>, weight = 1) {
    let best = 0;
    for (const [field, value] of Object.entries(fields)) {
      if (value == null || value === "") continue;
      const name = normalizeAssetName(String(value));
      for (const term of terms) {
        if (field === "id" && name !== term) continue;
        const literal = scoreAssetName(term, name);
        const phonetic = field !== "id" && literal < 88 ? terms.pinyin?.(term, name) : undefined;
        const usePinyin = phonetic && phonetic.score > literal;
        const score = Math.round((usePinyin ? phonetic.score : literal) * weight);
        if (!score) continue;
        if (score > this.score || (score === this.score && !usePinyin)) {
          this.score = score;
          this.matchedPinyin = usePinyin ? phonetic.spelling : undefined;
        }
        this.fields.add(field);
        best = Math.max(best, score);
        const previous = this.scores.get(term) ?? 0;
        if (score > previous) {
          this.scores.set(term, score);
          this.total += score - previous;
        }
      }
    }
    return best;
  }

  addRelated(parent: AssetRank) {
    // A reference is weaker evidence than a direct name match.
    const score = Math.max(1, Math.round(parent.score * 0.6));
    this.fields.add("linkedRecord");
    for (const [term, value] of parent.scores) {
      const contribution = Math.max(1, Math.round(value * 0.6));
      const previous = this.scores.get(term) ?? 0;
      if (contribution > previous) {
        this.scores.set(term, contribution);
        this.total += contribution - previous;
      }
    }
    if (score > this.score) {
      this.score = score;
      this.matchedPinyin = parent.matchedPinyin;
    }
  }

  result() {
    return { score: this.score, matchedFields: [...this.fields], matchedKeywords: [...this.scores.keys()],
      ...(this.matchedPinyin ? { matchType: "pinyin" as const, matchedPinyin: this.matchedPinyin } : {}) };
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

function resultGroup<T extends { rank: AssetRank }>(ranked: T[]) {
  const { kept, filteredCount } = filterRankedAssets(ranked);
  const rows = kept.slice(0, assetResultLimit).map(({ rank, ...row }) => ({ ...row, ...rank.result() }));
  return { rows, total: kept.length, filteredCount };
}

export function assetResults<T extends { rank: AssetRank }, U extends { rank: AssetRank }>(
  source: string, kind: string, rankedRecords: T[], rankedResources: U[], unreadable: string[],
) {
  const records = resultGroup(rankedRecords);
  const resources = resultGroup(rankedResources);
  return { source, kind, unreadable, total: records.total,
    definitionMatches: records.total, shown: records.rows.length, filteredCount: records.filteredCount,
    resourceMatches: resources.total, resourceShown: resources.rows.length, resourceFilteredCount: resources.filteredCount,
    candidates: records.rows, assetMatches: resources.rows };
}
