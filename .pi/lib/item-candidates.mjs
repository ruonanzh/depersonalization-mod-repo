import { candidateIndex } from "./candidate-index.ts";
import { sheetCandidates, exploreNames, storyCandidates } from "./sheet-candidates.mjs";
import { itemTargets } from "./item-fields.mjs";

function itemChoices(source) {
  const data = sheetCandidates(itemTargets, source);
  data.eventNames = storyCandidates(itemTargets, source);
  const labels = new Map();
  for (const item of source.records("Item")) {
    if (!item.name) continue;
    for (const ref of item.references ?? []) {
      if (ref.field !== "IconPathReference" || !ref.Key) continue;
      const key = ref.ReferenceType + ":" + ref.Key;
      if (!labels.has(key)) labels.set(key, new Set());
      labels.get(key).add(item.name);
    }
  }
  for (const [kind, { resource }] of Object.entries(itemTargets)) {
    if (!resource) continue;
    const used = new Set();
    data.values[kind] = data.values[kind].map(([key]) => {
      const names = [...(labels.get(resource + ":" + key) ?? [])];
      const brief =
        names.slice(0, 2).join(" / ") + (names.length > 2 ? " 等" : "");
      const name =
        brief && !used.has(brief) ? brief : (brief ? brief + " · " : "") + key;
      used.add(name);
      return [key, name];
    });
  }
  return data;
}

export function itemSnapshot({ base, MDJX } = candidateIndex()) {
  return {
    build: base.build,
    explore: exploreNames(base),
    base: itemChoices(base),
    MDJX: itemChoices(MDJX),
  };
}
