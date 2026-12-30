// The two native event systems store typed conditions and effects in the same list shapes.
function nativeEventLists(result, layout, condition, effect) {
  const { path, raw } = result;
  if (layout.checks) {
    result.addCheck = { owner: raw, key: layout.checks, only: layout.only };
    result.checks = nativeList(raw, layout.checks, path, condition);
  }
  if (layout.steps) {
    result.random = layout.random;
    result.addEffect = { owner: raw, key: layout.steps };
    result.children = nativeList(raw, layout.steps, path, effect);
  }
  if (layout.groups) {
    result.addGroup = { owner: raw, key: layout.groups };
    result.branches = nativeList(raw, layout.groups, path, (group, p, j) => ({
      kind: "branch", path: p, raw: group, label: "第 " + (j + 1) + " 组",
      group: true, addCheck: { owner: group },
      checks: group.map((c, k) => condition(c, p + "[" + k + "]")),
    }));
  }
  if (layout.branches) {
    result.ordered = layout.ordered;
    result.branches = Object.entries(layout.branches).map(([key, name]) => {
      const p = path + "." + key, slot = raw[key];
      const singleType = layout.single && gameTypeName(slot?.__type);
      const empty = layout.empty || "MOD.EmptyBuffOption";
      return {
        kind: "branch", path: p, label: name, raw: slot, single: layout.single, empty,
        addEffect: { owner: raw, key, single: layout.single },
        children: layout.single
          ? singleType && singleType !== empty ? [effect(slot, p)] : []
          : nativeList(raw, key, path, effect),
      };
    });
  }
  return result;
}
function nativeList(parent, key, path, make) {
  const rows = parent?.[key];
  return Array.isArray(rows)
    ? rows.map((raw, j) => make(raw, path + "." + key + "[" + j + "]", j))
    : [];
}
