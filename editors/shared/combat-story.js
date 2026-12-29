// Only the game's conversion nodes contain ordinary story events. Keep the
// enclosing combat effect, target selection and dice results in their own lists.
function combatStorySlots(data) {
  const kinds = {
    "MOD.TraitEvent.TraitToGameOption": "steps",
    "Initiative_ConvertToGameOption": "steps",
    "BattleSkillEvent.ConvertToGameOption": "steps",
    "Initiative_ConvertToGameBranchCheck": "single",
    "BattleSkillEvent.ConvertToGameBranchCheck": "single",
  };
  const labels = {
    OverrideNames: "更换技能名", Check: "判断", Checks: "条件",
    Opts: "执行效果", SuccessOptions: "成功", FailOptions: "失败",
    GreatSuccessOptions: "大成功", GreatFailOptions: "大失败",
  };
  const slots = [];
  function visit(row, path, field, label) {
    if (!row || typeof row !== "object") return;
    const kind = kinds[gameTypeName(row.__type)];
    if (kind) {
      slots.push({ row, path, title: label, [kind]: kind === "single" ? "Check" : "Opts" });
      return;
    }
    if (Array.isArray(row)) {
      row.forEach((v, i) => visit(v, path + "[" + i + "]", field + "[]", label + " " + (i + 1)));
      return;
    }
    for (const [key, child] of Object.entries(row)) {
      if (!child || typeof child !== "object") continue;
      const next = field ? field + "." + key : key;
      const name = key === "Opts" && row.Check ? "满足条件时"
        : key === "FailOpts" && row.Check ? "不满足条件时"
        : sheetBook.field(next)?.name || labels[key];
      visit(child, path + "." + key, next, [label, name].filter(Boolean).join(" › "));
    }
  }
  visit(data, "Data.value", "", "");
  if (data.RuleModuleActionCostLimit)
    slots.push({ row: data.RuleModuleActionCostLimit, path: "Data.value.RuleModuleActionCostLimit",
      title: "免消耗条件", check: "NoCostChecks" });
  return slots;
}

const mountCombatSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountCombatSheet();
  if (!main.querySelector("nav.jump")) return;
  const slots = combatStorySlots(doc.Data.value);
  if (!slots.length) return;
  // The same field can occur in several effects. Match the actual list
  // indices and attach nested conversions to the nearest displayed row.
  const fields = new Map();
  for (const el of main.querySelectorAll("[data-path]")) {
    const indices = [];
    for (let p = el.closest(".entry[data-index]"); p; p = p.parentElement.closest(".entry[data-index]"))
      indices.push(p.dataset.index);
    const key = el.dataset.path.replaceAll("[]", () => "[" + indices.pop() + "]");
    fields.set("Data.value." + key, el);
  }
  for (const slot of slots) {
    let path = slot.path;
    while (!fields.has(path) && path.includes(".")) path = path.slice(0, path.lastIndexOf("."));
    const parent = fields.get(path) || fields.get("Data.value.ShowCheck") || main.querySelector(".chapter");
    if (!parent) continue;
    const host = document.createElement("div");
    host.dataset.story = slot.path;
    if (path === slot.path && !slot.check) parent.replaceChildren();
    if (slot.check) {
      const hint = document.createElement("small");
      hint.textContent = "同时满足下列条件时不扣行动力。留空时照常扣除。";
      parent.append(hint);
    }
    parent.append(host);
    mountStorySlot(host, slot);
  }
};
