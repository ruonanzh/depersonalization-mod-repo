import { candidateIndex } from "./candidate-index.ts";
import { createCharacterBook } from "./character-fields.mjs";

// Project only character-relevant fields. No installed game or third-party Mod scan.
const { types } = createCharacterBook();
function subset({ records, skills, keys, registered, path }) {
  const values = {};
  const files = {};
  for (const [kind, { page: table, resource }] of Object.entries(types)) {
    if (kind === "clue") continue;
    if (resource) {
      files[kind] = Object.fromEntries(
        keys(resource).map((key) => [key, registered(resource, key)?.path]),
      );
      continue;
    }
    const filesByKey = new Map();
    values[kind] = (
      ["battle", "skill", "magic"].includes(kind)
        ? skills(table)
        : records(table)
    ).map(({ key, name, itemType, file }) => {
      if (!filesByKey.has(key)) filesByKey.set(key, path(file));
      return itemType ? [key, name, itemType] : [key, name || ""];
    });
    files[kind] = Object.fromEntries(filesByKey);
  }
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
  const explore = Object.fromEntries(
    base.records("GlobalSkills").map(({ key, name }) => {
      const older = base.lookup("BaseSkillData", key);
      return [
        key,
        [...new Set([name, older?.name].filter(Boolean))].join(" / "),
      ];
    }),
  );
  return {
    build: base.build,
    explore,
    base: subset(base),
    MDJX: subset(dlc),
  };
}
