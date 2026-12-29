// Use the Buff parameter layout with the actual condition as the draft.
function effectFilterControl({ v }) {
  const type = gameTypeName(v?.__type);
  if (!["MOD.Career_FilterCheck", "MOD.TraitEvent.Trait_FilterCheck", "BattleSkillEvent.FilterCheck"].includes(type))
    return;
  const spec = {
    id: "MOD.Buff_FilterCheck", name: "筛选并比较数量", group: "筛选条件", edit: true,
    hint: "选人物、自己拥有的物品或特质，再设置要满足的数量。例如，选大于等于 1，就表示至少找到一个。",
  };
  const id = "effect-filter-" + actions.length;
  function summary() {
    const target = ["未指定", "人物", "自身物品", "自身特质"][v.FilterType] ?? "其他筛选";
    const compare = eventCatalog.enums["MOD.ECompareType"]?.find(([key]) => key === v.CompareType)?.[1];
    return target + "数量" + (compare ? compare + v.CompareValue : "");
  }
  return '<div class="row"><strong id="' + id + '">' + esc(summary()) + "</strong>" +
    btn("编辑筛选条件", () => openEventParameters(spec, v, next => {
      Object.assign(v, next);
      sync();
      const label = document.getElementById(id);
      if (label) label.textContent = summary();
    })) + "</div>";
}
