import { int32, validBattleDice } from "./character-battle-fields.ts";
export const fieldColumns = {
  path: "原始字段名",
  name: "中文显示名",
  help: "用途解释",
  widget: "推荐控件",
  scope: "引用范围",
  from: "候选值来源",
  check: "校验规则与时机",
  reset: "默认值与恢复",
};
export function createSheetRules({
  fields,
  types,
  enums,
  resolvers = {},
  disabled,
}) {
  const game = "游戏本体";
  const paths = new Map(fields.map((r) => [r.short, r]));
  function field(path) {
    return paths.get(
      path.replace(/^Data\.value\./, "").replace(/\[\d+\]/g, "[]"),
    );
  }
  function kindFor(lookup, owner = {}) {
    const variant = types[lookup]?.variants?.[owner.ReferenceType];
    if (variant && Object.hasOwn(types, variant)) return variant;
    if (Object.hasOwn(resolvers, lookup)) return resolvers[lookup].kind(owner);

    if (Object.hasOwn(types, lookup)) return lookup;
  }
  function target(r, owner) {
    const kind = kindFor(r.lookup, owner);
    if (kind) return { kind, ...types[kind] };
  }
  function locked(r, owner = {}) {
    if (r.readOnly) return true;
    if (Object.hasOwn(resolvers, r.lookup)) return !kindFor(r.lookup, owner);
    if (disabled?.(r, owner)) return true;
    const resource = target(r, owner)?.resource;
    return (
      !!resource &&
      r.control === "reference" &&
      ![0, resource].includes(owner.ReferenceType)
    );
  }

  // Inputs are projected by the shared snapshot reader and the current Mod adapter.
  // Preserve every origin for navigation. Only the bare key is stored in ES3.
  function candidates(snapshot, local = {}) {
    const sources = { base: "游戏本体", MDJX: "MDJX", Mod: "当前 Mod" };
    const byKind = new Map(),
      choices = new Map();
    const matches = (kind, key) => byKind.get(kind)?.get(key) ?? [];
    for (const [kind, definition] of Object.entries(types)) {
      const order =
        kind === "clue"
          ? ["Mod"]
          : kind === "person"
            ? ["base", "MDJX", "Mod"]
            : definition.resource
              ? ["Mod", "MDJX", "base"]
              : ["Mod", "base", "MDJX"];
      const map = new Map();
      byKind.set(kind, map);
      for (const source of order) {
        const values = source === "Mod" ? local : snapshot[source].values;
        for (const [key, name, itemType] of values[kind] ?? []) {
          if (!map.has(key)) map.set(key, []);
          const category = ["", "道具", "武器", "装备"][itemType];
          const title =
            (category ? category + " · " : "") +
            (name || (typeof key === "number" ? "未命名" : definition.label));
          map.get(key).push({
            ...definition,
            key,
            title,
            itemType,
            source,
            label: sources[source],
            kind,
          });
        }
      }
      choices.set(
        kind,
        Array.from(map, ([key, hits]) => [
          key,
          hits[0].title,
          [...new Set(hits.map((h) => h.label))].join(" / "),
        ]),
      );
    }
    function options(lookup, character = {}, owner = {}, path = "") {
      if (lookup === "paragraph")
        return [
          ...new Set(
            (character.Config?.All ?? [])
              .map((x) => x?.ChooseKey)
              .filter((k) => typeof k === "string" && k),
          ),
        ].map((k) => [k, "段落 " + k, "本文件"]);
      if (lookup === "animation")
        return [
          ...new Set(
            (Array.isArray(character.AnimationList)
              ? character.AnimationList
              : []
            )
              .map((row) => row?.Key ?? row?.AnimName)
              .filter((key) => typeof key === "string" && key),
          ),
        ].map((key) => [key, key, "本文件"]);
      if (resolvers[lookup]?.choices)
        return resolvers[lookup].choices(character, matches);
      if (Object.hasOwn(enums, lookup))
        return Object.entries(enums[lookup]).map(([key, name]) => [
          Number(key),
          name,
          game,
        ]);
      const kind = kindFor(lookup, owner),
        rows = choices.get(kind) ?? [];
      const rule = field(path),
        unset = rule?.zeroUnset ? 0 : rule?.unset;
      if (unset !== undefined)
        return [
          [unset, "未指定", "默认"],
          ...rows.filter(([id]) => id !== unset),
        ];
      if (kind === "item" && /Weapon|Equipment/.test(path)) {
        const preferred = path.includes("Weapon") ? 2 : 3;
        const rank = ([id]) =>
          Number(matches(kind, id)[0]?.itemType === preferred);
        return rows.toSorted((a, b) => rank(b) - rank(a));
      }
      return rows;
    }
    return { matches, options, local };
  }

  // A malformed draft cannot replace a committed row. Missing evidence only warns.
  function validate(r, raw, previous, { catalog, owner, character } = {}) {
    const error = (message) => ({ level: "error", message, value: previous });
    if (!r || locked(r, owner) || ["group", "list"].includes(r.control))
      return error("此处保留原值。");
    const text = String(raw ?? "");
    let value = raw;
    if (r.control === "decimal") {
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ||
        !Number.isFinite(Number(text))
      )
        return error("请填有限数值。");
      value = Number(text);
    } else if (r.type === "number") {
      if (!/^[+-]?\d+$/.test(text) || !int32(Number(text)))
        return error("请填 32 位整数（−2147483648 至 2147483647）。");
      value = Number(text);
    } else if (r.type === "boolean") {
      if (typeof raw !== "boolean") return error("请使用开关。");
    } else if (r.type.includes("string")) {
      value =
        !text && previous === null && r.type.includes("null") ? null : text;
    }
    const warn = (message) => ({ level: "warning", value, message });
    if (r.control === "dice" && text && !validBattleDice(text))
      return warn("超出常见骰式，建议核对。");
    if (r.control === "enum" && !Object.hasOwn(enums[r.lookup], value))
      return warn("未收录的枚举值，原值可保留。");
    if (r.control === "reference" && catalog) {
      if (
        (r.zeroUnset && value === 0) ||
        (r.unset !== undefined && value === r.unset)
      )
        return { level: "ok", value, message: "" };
      const kind = kindFor(r.lookup, owner);
      const hits = catalog.matches(kind, value);
      if (!hits.length)
        return warn(
          !text ? "未指定，可保留空值。" : "当前范围内未找到，值可保留并保存。",
        );
      const resolver = resolvers[r.lookup];
      if (
        resolver?.choices &&
        !catalog
          .options(r.lookup, character)
          .some(([key]) => key === resolver.choiceKey(kind, value))
      )
        return warn(resolver.missing);
      if (hits.length > 1)
        return warn("多个来源使用同一键，保存只写键值。请查看各来源。");
      if (hits[0].source === "MDJX")
        return warn("来自 MDJX，请确认玩家拥有此 DLC。");
    }
    return { level: "ok", value, message: "" };
  }
  function select(r, key, { owner = {}, character, catalog }) {
    if (
      !r ||
      locked(r, owner) ||
      key === "" ||
      !["enum", "reference", "local"].includes(r.control)
    )
      return;
    const option = catalog
      .options(r.lookup, character, owner, r.short)
      .find(([value]) => String(value) === key);
    if (!option) return;
    if (resolvers[r.lookup]?.select) return resolvers[r.lookup].select(option);
    const result = validate(r, option[0], undefined, {
      owner,
      character,
      catalog,
    });
    if (result.level === "error") return;
    const resource = target(r, owner)?.resource;
    if (resource && owner.ReferenceType === 0)
      return { value: result.value, patch: { ReferenceType: resource } };
    return { value: result.value };
  }
  return {
    resolvers,
    columns: fieldColumns,
    fields,
    types,
    enums,
    field,
    locked,
    target,
    candidates,
    validate,
    select,
  };
}
