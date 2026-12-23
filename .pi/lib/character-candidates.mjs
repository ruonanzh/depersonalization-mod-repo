import { sheetCandidates, exploreNames } from "./sheet-candidates.mjs";
import { candidateIndex } from "./candidate-index.ts";
import { createCharacterBook } from "./character-fields.mjs";

// Project only character-relevant fields. No installed game or third-party Mod scan.
const { types } = createCharacterBook();
function subset(source) {
  const { records, keys } = source;
  const { values, files } = sheetCandidates(types, source);
  const speaker = new Map(values.model);
  values.prefab = keys(types.prefab.resource).map((k) => [
    k,
    speaker.get(k) || "",
  ]);
  const heads = new Map(
    records("RoleModel")
      .filter((m) => m.portrait && m.name)
      .map((m) => [m.portrait, m.name]),
  );
  values.portrait = keys(types.portrait.resource).map((k) => [
    k,
    heads.get(k) || "",
  ]);
  const text = {};
  for (const c of records("Charator"))
    for (const [field, keys] of Object.entries(c.textKeys)) {
      for (const key of keys)
        (text[field] ??= []).push([key, c.name || String(c.key)]);
    }
  return { values, text, files };
}

export function characterSnapshot(index = candidateIndex()) {
  const { base, MDJX: dlc } = index;
  const explore = exploreNames(base);
  return {
    build: base.build,
    explore,
    base: subset(base),
    MDJX: subset(dlc),
  };
}
