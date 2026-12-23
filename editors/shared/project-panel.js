"use strict";
const listPages = new WeakMap();
const kinds = {
  button: "按钮",
  "button-hint": "按钮提示",
  "menu-title": "菜单标题",
  "npc-name": "人物名称",
  "option-title": "选项标题",
  option: "选项",
  "option-hint": "选项提示",
  dialogue: "对白",
  narration: "旁白",
};
function entryLabel(x) {
  if (!x || typeof x !== "object") return "";
  return [
    kinds[x.kind],
    x.RoleName ??
      x.ModuleName ??
      x.AnimName ??
      x.NodeName?.InputText ??
      x.Name ??
      x.DataKey ??
      x.Key ??
      x.CharacterName?.InputText,
    x.Content ?? x.slot?.InputText,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 60);
}
function perPage(path) {
  return path === "Modules" ? 1 : path === "Charators" ? 2 : 10;
}
function listPage(a, path) {
  const size = perPage(path);
  if (a.length <= size && !listPages.has(a)) return;
  const state = listPages.get(a) ?? { offset: 0, q: "" };
  listPages.set(a, state);
  const indices = [];
  for (const [i, row] of a.entries()) {
    if (
      !state.q ||
      [
        entryLabel(row),
        row?.Path,
        row?.FileName,
        row?.Speaker,
        row?.Content,
        row?.slot?.InputText,
        row?.Key,
        row?.EnterRoomOpt?.RoomKey,
      ]
        .join(" ")
        .toLowerCase()
        .includes(state.q)
    )
      indices.push(i);
  }
  const count = Math.max(1, Math.ceil(indices.length / size));
  state.offset = Math.min(state.offset, count - 1);
  function move(offset, q = state.q) {
    if (showInvalidRow()) return;
    state.offset = offset;
    state.q = q;
    render();
  }
  let input;
  const action = actions.push((el) => {
    input = el.value;
  });
  const nav =
    '<nav class="row"><input type="text" aria-label="筛选列表" placeholder="输入名称或内容" data-field="' +
    action +
    '" value="' +
    esc(state.q) +
    '">' +
    btn("查找", () => move(0, (input ?? state.q).trim().toLowerCase())) +
    (state.q ? btn("全部", () => move(0, "")) : "") +
    (state.offset ? btn("上一页", () => move(state.offset - 1)) : "") +
    "<small>" +
    indices.length +
    " 项 · 第 " +
    (state.offset + 1) +
    " / " +
    count +
    " 页</small>" +
    (state.offset + 1 < count
      ? btn("下一页", () => move(state.offset + 1))
      : "") +
    "</nav>";
  return {
    nav,
    indices: indices.slice(state.offset * size, (state.offset + 1) * size),
  };
}
let category;
function customProject({ v, r, path, parent, edit }) {
  if (path === "Nodes[].TarUIPos" && !parent.UseCustomPoint) return "";
  if (path === "Nodes[].destination")
    return (
      "<p>目的房间 · " +
      esc(v) +
      "（有其他跳转设置，保留原值）" +
      links({ lookup: "room", control: "reference" }, v, parent) +
      "</p>"
    );
  if (path === "ResourceMap" && v) {
    const types = sheetBook.fields
      .filter((f) => f.control === "list" && f.short.startsWith("ResourceMap."))
      .map((f) => f.short.split(".")[1])
      .filter((k) => Array.isArray(v[k]) || !Object.hasOwn(v, k));
    if (!types.length) return "<p>没有可编辑的资源分类。</p>";
    if (!types.includes(category))
      category = types.find((k) => v[k]?.length) ?? types[0];
    return (
      '<label>资源分类 <select aria-label="资源分类" data-field="' +
      actions.push((el) => {
        category = el.value;
        render();
      }) +
      '">' +
      types
        .map(
          (k) =>
            '<option value="' +
            esc(k) +
            '" ' +
            (category === k ? "selected" : "") +
            ">" +
            esc(resourceName(k)) +
            " · " +
            (v[k]?.length ?? 0) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      (v[category]
        ? edit(v, category, path + "." + category, v)
        : btn("添加第一条登记", () => {
            v[category] = [
              sheetBook.newEntry(path + "." + category, undefined, {
                character: doc.Data.value,
              }),
            ];
            sync();
            render();
          }))
    );
  }
}
const sheetPanel = createSheetPanel(sheetBook, sheetSnapshot, {
  table: sheetSnapshot.id,
  label: "可视化编辑",
  groups: sheetBook.groups,
  openGroups: [0, 1],
  counts: false,
  refs: { [projectSpec.title]: projectSpec.paths.join(" · ") },
  intro: () =>
    "<h2>" +
    projectSpec.title +
    "字段清单</h2><p>点击字段查看用途、来源和保存规则。</p>",
  page: listPage,
  entryLabel,
  custom: customProject,
  appended(a, path) {
    if (a.length > perPage(path) || listPages.has(a))
      listPages.set(a, {
        offset: Math.floor((a.length - 1) / perPage(path)),
        q: "",
      });
  },
  warnings(v, notes) {
    if (
      sheetSnapshot.id === "module" &&
      v.Stages?.some((s) => s.Rooms?.filter((r) => r.IsBornRoom).length > 1)
    )
      notes.push("同一阶段设置了多个起始房间，请核对。");
    if (
      sheetSnapshot.id === "extra_anim" &&
      v.DefaultPlayAnim &&
      !v.AnimationList?.some((a) => a.AnimName === v.DefaultPlayAnim)
    )
      notes.push("默认动作不在动作列表中，请重新选择。");
  },
});
