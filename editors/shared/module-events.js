// Event cards share their owning record with the ordinary sheet controls.
// A page or a search result can start in the middle of the original ES3 list.
function mountModuleEvents(attach) {
  const value = doc.Data.value;
  function entries(parent, path, list, visit) {
    for (const field of parent.querySelectorAll('[data-path="' + path + '[]"]')) {
      const i = Number(field.parentElement.dataset.index);
      if (list?.[i]) visit(field, list[i], i);
    }
  }
  function card(parent, title, help, root, r, triggers, pending) {
    const details = document.createElement("details");
    details.className = "module-event";
    details.dataset.eventRoot = root;
    const summary = document.createElement("summary");
    summary.textContent = title;
    const hint = document.createElement("small");
    hint.textContent = help;
    const host = document.createElement("div");
    details.append(summary, hint, host);
    parent.append(details);
    details.ontoggle = () => {
      if (!details.open) return;
      const rows = triggers.map(([title, steps, check]) => ({
        root, r, steps, check, title, group: "module",
      }));
      attach(host, { name: title, rows, focusPath: details.dataset.focusPath, ...pending });
      delete details.dataset.focusPath;
    };
  }
  // Older modules can omit the opening or a bargain result. Let the card
  // resolve its paths immediately, but write the new record only on an edit.
  function draft(owner, key, record, view) {
    if (owner[key]) return;
    return {
      document: { Module: { value: view } },
      edit(change) {
        change();
        owner[key] = record;
        sync();
      },
    };
  }
  const intro = value.IntroduceConfig;
  const section = main.querySelector('[data-path="IntroduceConfig"]');
  if (section && intro) {
    const start = intro.BeforeStartConfig ?? { ConfigOpts: [], ConfigAfterOpts: [] };
    card(section, "开场事件", "先设置进入剧情时的步骤。只有开场有步骤时，才会接着执行结束后的步骤。",
      "Module.value.IntroduceConfig.BeforeStartConfig", start,
      [["进入剧情时", "ConfigOpts"], ["开场剧情结束后", "ConfigAfterOpts"]],
      draft(intro, "BeforeStartConfig", start, { IntroduceConfig: { BeforeStartConfig: start } }));
  }
  entries(main, "Shop", value.Shop, (field, shop, i) => {
    const root = "Module.value.Shop[" + i + "]";
    const name = shop.ShopKey || "商店 " + (i + 1);
    card(field, name + " · 商店与店主", "打开、关闭商店和点击店主分别触发。点击店主时还可以设置条件。", root, shop, [
      ["打开商店时", "OpenOpt"],
      ["关闭商店时", "CloseOpt"],
      ["点击店主时", "TouchRoleOpt", "TouchRoleCheck"],
    ]);
    for (const [key, title] of [["PriceSucOpt", "议价成功"], ["PriceFailOpt", "议价失败"]]) {
      const price = shop[key] ?? { Checks: [], options: [] };
      card(field, name + " · " + title, "开启「自定义议价结果」后，满足这里的条件才执行步骤。",
        root + "." + key, price, [[title, "options", "Checks"]],
        draft(shop, key, price, { Shop: { [i]: { [key]: price } } }));
    }
    entries(field, "Shop[].ItemOptDatas", shop.ItemOptDatas, (element, item, j) =>
      card(element, name + " · 商品事件 " + (j + 1), "在上方选择商品和触发时机，在这里设置条件和步骤。",
        root + ".ItemOptDatas[" + j + "]", item, [["商品事件", "options", "Checks"]]));
  });
  for (const [key, title] of [["ActionCostTriggerEvents", "行动事件"], ["RuleModuleStageTriggers", "阶段事件"]]) {
    entries(main, "MeshMap." + key, value.MeshMap?.[key], (field, rule, i) =>
      card(field, title + " · " + (rule.StageKey || i + 1), "达到上方设置的行动数时，检查这里的条件并执行步骤。",
        "Module.value.MeshMap." + key + "[" + i + "]", rule, [[title, "Opts", "Checks"]]));
  }
}
