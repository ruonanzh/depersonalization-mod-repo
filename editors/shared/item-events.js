"use strict";

// ItemInfoData.N_ResultFuncs reads the old dictionary only when the new
// configuration is absent. Never edit the cache alongside the active list.
function itemStoryLists(row, root, acquired) {
  function list(owner, path, key, name, check = false) {
    return {
      name, path: path + "." + key, check,
      get items() { return owner[key] ?? []; },
      append(value) {
        if (owner !== row && !row.ConfigResultFuncs && !row.ResultFuncs)
          row.ConfigResultFuncs = owner;
        (owner[key] ??= []).push(value);
      },
    };
  }
  if (acquired)
    return [
      list(row, root, "Checks", "获得物品时的条件", true),
      list(row, root, "SuccessOpts", "条件满足时"),
      list(row, root, "FailOpts", "条件不满足时"),
    ];
  const legacy = row.ResultFuncs && !hiddenStoryFields(row, root)?.includes("ResultFuncs");
  const results = legacy ? row.ResultFuncs : row.ConfigResultFuncs ?? {};
  const path = root + (legacy ? ".ResultFuncs" : ".ConfigResultFuncs");
  const hidden = hiddenStoryFields(results, path) ?? [];
  const branches = [
    ["SuccessOpts", "2", "成功时"], ["FailOpts", "4", "失败时"],
    ["GreatSuccessOpts", "1", "大成功时"], ["GreatFailOpts", "3", "大失败时"],
  ];
  const lists = [list(row, root, "UsageCheck", "使用条件", true)];
  for (const [field, id, name] of branches)
    if (!hidden.includes(field)) lists.push(list(results, path, legacy ? id : field, name));
  if (legacy) {
    for (const [key, label] of [["5", "困难成功时"], ["6", "极难成功时"]])
      if (results[key]) lists.push(list(results, path, key, label));
  }
  return lists;
}

function newItemBridge(list, tag, fromUser = false) {
  if (list.check)
    return { __type: newGameType("ItemEvent.Item_ConvertToGameBranchCheck", tag), Check: null };
  // ItemBaseOption.RunGameOptions gives the two native adapters different preferred actors.
  return { __type: newGameType(fromUser ? "MOD.Item_ToGameFuntionOption" : "MOD.Item_ConvertToGameOption", tag), Opts: [] };
}

function itemStorySlots(lists) {
  const slots = [];
  const labels = {
    Checks: "条件", SuccessOpts: "条件满足", FailOpts: "条件不满足", SuccessOptions: "成功",
    FailOptions: "失败", GreatSuccessOptions: "大成功", GreatFailOptions: "大失败",
  };
  function walk(data, path, name, parent, index) {
    if (!data || typeof data !== "object") return;
    const type = gameTypeName(data.__type);
    const check = type === "ItemEvent.Item_ConvertToGameBranchCheck";
    const source = type === "MOD.Item_ToGameFuntionOption";
    if (check || source || type === "MOD.Item_ConvertToGameOption") {
      slots.push({
        row: data, path,
        title: name + (check ? "" : source ? " · 优先由使用者触发" : " · 优先由目标角色触发"),
        ...(check ? { single: "Check" } : { steps: "Opts" }),
        remove: Array.isArray(parent) ? () => parent.splice(index, 1) : undefined,
      });
      return;
    }
    if (Array.isArray(data))
      data.forEach((x, i) => walk(x, path + "[" + i + "]", name + " · 第 " + (i + 1) + " 项", data, i));
    else
      for (const [key, x] of Object.entries(data))
        if (x && typeof x === "object")
          walk(x, path + "." + key, labels[key] ? name + " › " + labels[key] : name, data, key);
  }
  for (const list of lists) walk(list.items, list.path, list.name);
  return slots;
}

function mountItemEvents() {
  const item = doc.Data.value;
  const field = path => main.querySelector('[data-path="' + path + '"]');
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (tag === "button" || tag === "select") el.disabled = !writable;
    parent.append(el);
    return el;
  }
  function group(parent, lists, title, help, existingOnly = false) {
    const box = add(parent, "div");
    function draw() {
      box.replaceChildren();
      const slots = itemStorySlots(lists);
      if (existingOnly && !slots.length) return;
      add(box, "h3", title);
      add(box, "small", help);
      function card(slot, pending) {
        const details = add(box, "details");
        details.className = "module-event";
        details.dataset.eventRoot = slot.path;
        add(details, "summary", slot.title);
        const host = add(details, "div");
        const label = slot.single ? "删除这项条件" : "删除这组剧情";
        if (slot.remove) {
          const del = add(details, "button", pending ? "取消添加" : label);
          del.className = "del";
          del.onclick = () => {
            if (!pending) {
              slot.remove();
              sync();
            }
            draw();
          };
          // A blank item condition would prevent use. Don't attach a new
          // adapter until the player chooses a condition or adds a step.
          if (pending) slot.edit = change => {
            change();
            if (pending) {
              pending.append(slot.row);
              pending = null;
              del.textContent = label;
            }
            sync();
          };
        }
        details.ontoggle = () => {
          if (!details.open) return;
          details.ontoggle = null;
          mountStorySlot(host, slot);
        };
        const focus = project?.eventFocus?.path;
        if (pending || focus?.startsWith(slot.path + ".") || focus === slot.path)
          details.open = true;
      }
      for (const slot of slots) card(slot);
      if (existingOnly) return;
      const bar = add(box, "nav");
      const when = add(bar, "select");
      when.setAttribute("aria-label", "剧情触发时机");
      for (const list of lists) when.add(new Option(list.name));
      const actor = add(bar, "select");
      actor.setAttribute("aria-label", "优先由谁触发剧情");
      actor.add(new Option("优先使用目标角色"));
      actor.add(new Option("优先使用物品的人"));
      when.onchange = () => { actor.hidden = lists[when.selectedIndex].check; };
      when.onchange();
      add(bar, "button", "添加剧情").onclick = () => {
        const list = lists[when.selectedIndex];
        const row = newItemBridge(list, item.__type ?? doc.Data.__type, actor.selectedIndex === 1);
        draw();
        card({
          row, path: list.path + "[" + list.items.length + "]", title: list.name,
          ...(list.check ? { single: "Check" } : { steps: "Opts" }),
          remove: () => list.items.splice(list.items.indexOf(row), 1),
        }, list);
      };
    }
    draw();
  }
  for (const key of ["GetItemOpts", "ConfigData"]) {
    const acquired = key === "GetItemOpts";
    for (const owner of main.querySelectorAll('[data-path="' + key + '[]"]')) {
      const i = Number(owner.parentElement.dataset.index);
      const row = item[key]?.[i];
      if (!row) continue;
      const lists = itemStoryLists(row, "Data.value." + key + "[" + i + "]", acquired);
      group(owner, lists, acquired ? "获得物品时" : "使用物品时的剧情",
        acquired ? "满足全部条件时执行第一组剧情。没有条件时也执行这一组。" :
          "使用前先检查条件。不检定探索技能时，直接执行成功时的剧情。");
    }
  }
  const use = field("ConfigData");
  if (use && item.ConfigData?.length === 0)
    add(use, "button", "添加使用效果").onclick = () => {
      item.ConfigData.push({
        __type: newGameType("MOD.EmptyItemInfoData", item.__type, doc.Data.__type),
        ExploreSkill: 0, UseTag: 1002, LimitType: 2, TargetSelect: 1,
        UsageCheck: [], ConfigResultFuncs: { SuccessOpts: [], FailOpts: [] }, ResultFuncs: {},
      });
      sync();
      render();
    };
  const throwing = field("ThrowConfigData");
  if (throwing && item.ThrowConfigData) {
    if (item.ItemAttrValue?.includes(5))
      group(throwing, itemStoryLists(item.ThrowConfigData, "Data.value.ThrowConfigData"),
        "投掷物品时的剧情", "投掷前先检查条件。投掷结果与普通使用的结果分开设置。");
    else add(throwing, "small", "这件物品没有可投掷属性，游戏不会触发投掷剧情。");
  }
  const equip = field("EquipmentConfigData");
  if (equip && item.EquipmentConfigData?.InfoDatas)
    group(equip, [{ name: "装备效果", path: "Data.value.EquipmentConfigData.InfoDatas", items: item.EquipmentConfigData.InfoDatas }],
      "装备触发的剧情", "在已有装备效果里修改剧情，原来的触发时机保持不变。", true);
}

const mountItemSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountItemSheet();
  if (main.querySelector("nav.jump")) mountItemEvents();
};
