import { candidateIndex } from "./candidate-index.ts";
import { sheetCandidates, exploreNames } from "./sheet-candidates.mjs";
import { itemTargets } from "./item-fields.mjs";

export function itemSnapshot({ base, MDJX } = candidateIndex()) {
  return {
    build: base.build,
    explore: exploreNames(base),
    base: sheetCandidates(itemTargets, base),
    MDJX: sheetCandidates(itemTargets, MDJX),
  };
}
