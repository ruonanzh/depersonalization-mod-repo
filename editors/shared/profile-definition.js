"use strict";
const sheetSnapshot = profileCandidates;
const sheetBook = profileBook(sheetSnapshot.id, sheetSnapshot.explore);
const sheetDefinition = profileDefinition(sheetSnapshot.id, sheetBook);
const profileSpec = profileSheets[sheetDefinition.id];
function preview() {
  const v = doc.Data.value;
  const name =
    v.CharacterName?.InputText ||
    v.Name?.InputText ||
    v.Localization_Name?.InputText ||
    (profileSpec.table === "ItemProcess"
      ? index.matches("item", v.Id)[0]?.title
      : "") ||
    (typeof v.Name === "string" ? v.Name : v.Speaker);
  return (
    "<h2>" +
    esc(name || profileSpec.title) +
    " · " +
    esc(v[profileSpec.key]) +
    "</h2>"
  );
}
function profileOptions(base = {}) {
  const { title, table, type } = profileSpec;
  return {
    ...base,
    table,
    label: title + "编辑",
    groups: [...sheetBook.groups, ...(base.groups ?? [])],
    counts: false,
    manualReferences: [],
    openGroups: [0, 1],
    refs: { ...base.refs, [title]: type + " · Game/" + table },
    intro: () =>
      "<h2>" +
      title +
      "字段清单</h2><p>点击字段查看用途、选择范围和保存规则。未收录的选项可保留，特殊结构可在源码中查看。</p>",
    warnings(v, notes, options) {
      base.warnings?.(v, notes, options);
      if (
        table === "Buff" &&
        v.OverrideInitLayer &&
        v.MaxLayer > 0 &&
        v.InitLayer > v.MaxLayer
      )
        notes.push("初始层数超过上限，请核对。");
      if (table === "RoleModel") {
        const names = options("animation").map(([name]) => name);
        if (
          Array.isArray(v.AnimationList) &&
          names.length < v.AnimationList.length
        )
          notes.push("有动作名称为空或重复，选择动作时可能无法区分。");
        if (
          [v.DefaultName, v.PreAnimName, v.CurrentPlayAnimKey].some(
            (key) => key && !names.includes(key),
          )
        )
          notes.push("有动作未在动画列表中找到，请核对名称。");
      }
    },
  };
}
