const mountRelationSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountRelationSheet();
  const parent = main.querySelector('[data-path="RuleModuleActionCostLimit"]');
  const row = doc.Data.value.RuleModuleActionCostLimit;
  if (!parent || !row) return;
  const hint = document.createElement("small");
  hint.textContent = "同时满足下列条件时不扣行动力。留空时照常扣除。";
  const host = document.createElement("div");
  host.dataset.story = "Data.value.RuleModuleActionCostLimit";
  parent.append(hint, host);
  mountStorySlot(host, { row, path: host.dataset.story, title: "免消耗条件", check: "NoCostChecks" });
};
