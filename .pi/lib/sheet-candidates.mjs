export function storyCandidates(types, index) {
  const names = {};
  for (const table of ["Item", "Charator", "Buff", "Trait", "Career", "Magic", "BattleSkill", "MonsterBattleSkill", "GameAchievement", "MythicalItem", "PartnerData", "CommonShop", "ExploreInitiativeSkill", "RelationSkill"]) {
    if (!Object.values(types).some(t => t.page === table))
      names[table] = index.records(table).map(r => [r.key, r.name]);
  }
  return names;
}

export function sheetCandidates(
  types,
  { records, skills, keys, registered, path },
) {
  const values = {};
  const files = {};
  for (const [kind, { page: table, resource }] of Object.entries(types)) {
    if (kind === "clue") continue;
    if (resource) {
      values[kind] = keys(resource).map((k) => [k, ""]);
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
  return { values, files, text: {} };
}
export function exploreNames(base) {
  const explore = Object.fromEntries(
    base.records("GlobalSkills").map(({ key, name }) => {
      const older = base.lookup("BaseSkillData", key);
      return [
        key,
        [...new Set([name, older?.name].filter(Boolean))].join(" / "),
      ];
    }),
  );
  return explore;
}
