"use strict";
const characterBook = createCharacterBook(characterCandidates.explore);
const sheetDefinition = {
  id: "character",
  open: openCharacter,
  check: checkCharacterChanges,
};
function preview() {
  const v = doc.Data.value;
  return (
    "<h2>" +
    esc(v.CharacterName?.InputText || "未命名人物") +
    " · 编号 " +
    esc(v.CharacterId) +
    "</h2>"
  );
}

const sheetBook = characterBook,
  sheetSnapshot = characterCandidates;
function referenceField(parent, k, kind, r, badges) {
  const label = kind === "model" ? "人物外观" : "敌方战技",
    n = visibleRows.length;
  const mem = (rowsFor(parent)[k] ??= { previous: parent[k] });
  const box = () => $("#ref-" + n),
    input = () => box().querySelector("input[data-field]");
  const row = characterPanel.draft(r, parent, k, mem, input, paint);
  function paint() {
    const el = input(),
      result = characterPanel.check(r, el.value, mem.good, parent);
    const bad = invalidRows.has(mem);
    sheetArt.updateManual(box(), characterBook, parent, bad ? null : parent[k]);
    el.setAttribute("aria-invalid", String(bad));
    const status = box().querySelector("output");
    status.className = bad ? "bad" : "warn";
    status.textContent = mem.recovered || result.message;
    box().querySelector("select").value = bad ? "" : String(parent[k] ?? "");
    box().querySelector(".links").innerHTML = bad
      ? ""
      : links(r, parent[k], parent);
  }
  visibleRows.push({ ...row, paint });
  const act = actions.push((el) => {
    if (el.tagName === "SELECT") {
      if (!el.value) return;
      input().value = el.value;
      row.change(input());
      row.settle();
    } else row.change(el);
  });
  const options = characterPanel
    .listOptions(kind)
    .map(
      ([id, name, source], i) =>
        '<option value="' +
        esc(id) +
        '">' +
        esc(sheetArt.choice(id, name, source, i)) +
        "</option>",
    )
    .join("");
  return (
    '<div class="field reference" id="ref-' +
    n +
    '"><span><strong>' +
    label +
    "</strong> " +
    badges +
    "<small>" +
    esc(r.help) +
    "</small></span><div>" +
    '<input type="search" aria-label="筛选' +
    label +
    '" placeholder="搜索名称、编号或来源"><select data-field="' +
    act +
    '" aria-label="选择' +
    label +
    '"><option value="">手动输入…</option>' +
    options +
    "</select>" +
    (kind === "model" ? "<details><summary>手动填写外观名称</summary>" : "") +
    '<input aria-label="' +
    label +
    '" data-field="' +
    act +
    '" value="' +
    esc(mem.bad ?? parent[k] ?? "") +
    '">' +
    (kind === "model" ? "</details>" : "") +
    '<output aria-live="polite"></output><div class="links"></div>' +
    btn("恢复原值", () => {
      mem.good = mem.previous;
      input().value = mem.previous ?? "";
      row.change(input());
      row.settle();
    }) +
    "</div></div>"
  );
}
