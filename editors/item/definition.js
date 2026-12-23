"use strict";
const sheetBook = createItemBook(itemCandidates.explore),
  sheetSnapshot = itemCandidates;
const sheetDefinition = { id: "item", open: openItem, check: checkItemChanges };
function preview() {
  const v = doc.Data.value;
  const category = sheetBook.enums.category[v.ItemType] ?? "物品";
  const effective = itemEffectiveId(v);
  return (
    '<section class="item-profile"><small>' +
    esc(category) +
    " · 有效编号 " +
    esc(effective) +
    "</small><h2>" +
    esc(v.ItemName?.InputText || "未命名物品") +
    "</h2>" +
    (v.UniqueKey
      ? "<p>此物品使用唯一键。其他文件请引用有效编号 <b>" +
        esc(effective) +
        "</b>，原始编号为 " +
        esc(v.ItemId ?? "未填") +
        "。</p>"
      : "") +
    "</section>"
  );
}
