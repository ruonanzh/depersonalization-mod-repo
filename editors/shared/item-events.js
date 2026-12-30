"use strict";

const itemPassFail = { SuccessOpts: "条件满足时", FailOpts: "条件不满足时" };
const itemSingle = { branches: { Opt: "额外效果" }, single: true, empty: "MOD.EmptyItemOption" };
function itemLayout(type) {
  switch (type) {
    case "ItemEvent.Item_UnionCheck":
      return { groups: "Checks" };
    case "MOD.Item_CheckOption":
      return { checks: "Checks", branches: itemPassFail };
    case "MOD.Item_DiceCheckOption":
      return { branches: { SuccessOptions: "成功时", FailOptions: "失败时",
        GreatSuccessOptions: "大成功时", GreatFailOptions: "大失败时" } };
    case "MOD.Item_GrowUpCheck":
      return { branches: { SuccessOptions: "成长成功时", FailureOptions: "成长失败时" } };
    case "MOD.Item_WakeOrSleepCrazyTraitOption":
      return itemSingle;
    default:
      return {};
  }
}

function itemInsert(slot, value) {
  const type = gameTypeName(value.__type);
  const layout = itemLayout(type);
  for (const key of [layout.checks, layout.groups, ...Object.keys(layout.branches || {})])
    if (key && !layout.single) value[key] ??= [];
  if (layout.single || type === "MOD.Item_GrowUpCheck")
    value.Opt ??= { __type: newGameType(itemSingle.empty, value.__type) };
  if (type === "MOD.Item_ToGameFuntionOption" || type === "MOD.Item_ConvertToGameOption")
    value.Opts ??= [];
  slot.attach?.();
  if (slot.single) slot.owner[slot.key] = value;
  else (slot.key ? (slot.owner[slot.key] ??= []) : slot.owner).push(value);
}

function itemEventRow(row, root, title, names = {}) {
  const status = id => names.Buff?.[id] || "状态 " + id;
  function summary(type, raw) {
    switch (type) {
      case "ItemEvent.BuffCheck":
        return (raw.IsExit === false ? "没有" : "持有") + "「" + status(raw.Id) + "」";
      case "MOD.Item_AddBuffOption":
      case "MOD.Item_RemoveBuffOption":
        return raw.BuffList?.map(status).join("、");
      case "MOD.Item_ChargingOption": {
        const action = ["", "设为", "增加", "减少"][raw.CalculateType];
        const target = raw.IsSelf === false ? names.Item?.[raw.ItemId] || "指定物品" : "当前物品";
        if (action && raw.Value != null) return target + "的充能" + action + " " + raw.Value + " 点";
        break;
      }
      case "MOD.Item_DamageOption":
        if (raw.Damage?.IsDirectDeath) return "直接死亡";
        if (raw.Damage?.Value != null) return "伤害值 " + raw.Damage.Value + " × " + (raw.DamageRatio ?? 1);
        break;
      case "MOD.Item_RuntimeRuleOption":
        return eventCatalog.enums["MOD.EquipmentRuleKind"]?.find(([key]) => key === raw.Rule?.Kind)?.[1];
    }
  }
  function node(kind, raw, path) {
    const type = gameTypeName(raw?.__type);
    const spec = itemTypes.get(type);
    const result = {
      kind, path, raw, label: spec?.name || (kind === "cond" ? "其他条件" : "其他效果"),
      detail: summary(type, raw) || spec?.hint || "保留文件里的原有内容。",
      spec: spec && eventCatalog.structs[type]?.length ? spec : undefined,
    };
    if (type === "ItemEvent.Item_ConvertToGameBranchCheck") {
      result.scenario = "check";
      // A wrapper with Check = null always fails in the game.
      result.removeWithCheck = true;
    }
    if (type === "MOD.Item_ConvertToGameOption" || type === "MOD.Item_ToGameFuntionOption")
      result.scenario = "steps";
    nativeEventLists(result, itemLayout(type), condition, effect);
    if (type === "MOD.Item_GrowUpCheck") {
      // Growth runs Opt before the regular success list. Both belong to the same outcome.
      const [success, failure] = result.branches;
      const extra = nativeEventLists({ raw, path }, itemSingle, condition, effect).branches[0];
      result.branches = [
        { kind: "branch", path: success.path, raw, label: success.label,
          ordered: true, branches: [extra, { ...success, label: "后续效果" }] },
        failure,
      ];
    }
    return result;
  }
  const condition = (raw, path) => node("cond", raw, path);
  const effect = (raw, path) => node("action", raw, path);
  const top = { kind: "root", raw: row, path: root, label: title };
  if (root.startsWith("Data.value.GetItemOpts[")) {
    nativeEventLists(top, { checks: "Checks", branches: itemPassFail }, condition, effect);
  } else if (root.startsWith("Data.value.ConfigData[") || root === "Data.value.ThrowConfigData") {
    nativeEventLists(top, { checks: "UsageCheck" }, condition, effect);
    // ItemInfoData.N_ResultFuncs reads the numeric dictionary only without the new configuration.
    const legacy = row.ResultFuncs != null && !hiddenStoryFields(row, root)?.includes("ResultFuncs");
    const raw = legacy ? row.ResultFuncs : row.ConfigResultFuncs ?? {};
    const path = root + (legacy ? ".ResultFuncs" : ".ConfigResultFuncs");
    const hidden = hiddenStoryFields(raw, path) ?? [];
    const branches = {};
    for (const [key, id, name] of [
      ["SuccessOpts", "2", "成功时"], ["FailOpts", "4", "失败时"],
      ["GreatSuccessOpts", "1", "大成功时"], ["GreatFailOpts", "3", "大失败时"],
    ]) if (!hidden.includes(key)) branches[legacy ? id : key] = name;
    if (legacy) {
      if (raw[5]) branches[5] = "困难成功时";
      if (raw[6]) branches[6] = "极难成功时";
    }
    top.branches = nativeEventLists({ raw, path }, { branches }, condition, effect).branches;
    if (legacy) top.branches.sort((a, b) => {
      const order = ["2", "4", "1", "3", "5", "6"];
      return order.indexOf(a.addEffect.key) - order.indexOf(b.addEffect.key);
    });
    if (!legacy && !row.ConfigResultFuncs)
      for (const branch of top.branches) branch.addEffect.attach = () => { row.ConfigResultFuncs = raw; };
  } else {
    nativeEventLists(top, { checks: "ItemCheckList", steps: "BaseOptions" }, condition, effect);
  }
  return { root, title, node: top };
}

function mountItemEvents() {
  const item = doc.Data.value;
  const name = item.ItemName?.InputText || "物品 " + item.ItemId;
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (tag === "button" || tag === "input") el.disabled = !writable;
    parent.append(el);
    return el;
  }
  function card(parent, row, root, title, help, use = false) {
    const details = add(parent, "details");
    details.className = "module-event";
    details.dataset.eventRoot = root;
    add(details, "summary", title + " · 条件与效果");
    add(details, "small", help);
    const readRows = () => [itemEventRow(row, root, title, eventReferences())];
    const focus = project?.eventFocus?.path;
    const target = focus === root || focus?.startsWith(root + ".");
    const tools = add(details, "nav");
    const host = add(details, "div");
    function draw() {
      mountEventCard(host, {
        name, path: root, focusPath: target && !host.eventState ? focus : undefined,
        rows: readRows(), readRows, insert: itemInsert,
        edit(change) { change(); sync(); },
      });
    }
    if (use) {
      const spec = {
        id: "BattleSkillEvent.BattleRoleFilter", k: 0, name: "筛选目标", group: "作用目标", edit: true,
        hint: "从作用目标里再挑选符合要求的角色。例如，只选受伤的队友。",
      };
      add(tools, "button", "筛选目标").onclick = () =>
        openEventParameters(spec, row.TargetFilter || { RoleFilter: [] }, next => {
          row.TargetFilter = next;
          sync();
        });
      if (row.ConfigResultFuncs != null || !row.ResultFuncs) {
        const label = add(tools, "label");
        const toggle = add(label, "input");
        toggle.type = "checkbox";
        toggle.checked = !!row.ConfigResultFuncs?.IgnoreGreatResult;
        label.append(" 单独设置大成功和大失败");
        toggle.onchange = () => {
          (row.ConfigResultFuncs ??= {}).IgnoreGreatResult = toggle.checked;
          sync();
          draw();
        };
      }
    }
    details.ontoggle = () => {
      if (details.open && !host.eventState) draw();
    };
    if (target) {
      for (let el = details; el; el = el.parentElement)
        if (el.tagName === "DETAILS") el.open = true;
      delete project.eventFocus;
    }
  }
  for (const [key, rows, title, help] of [
    ["GetItemOpts", item.GetItemOpts, "获得物品时", "所有条件都满足时执行第一组效果。没有条件时也执行这一组。"],
    ["ConfigData", item.ConfigData, "使用物品时", "先检查能否使用。不检定探索技能时，直接执行成功时的效果。"],
    ["EquipmentConfigData.InfoDatas", item.EquipmentConfigData?.InfoDatas, "装备触发时", "到达上面选定的时机后，只有满足全部条件才会执行效果。"],
    ["ReplaceChargingConfig", item.ReplaceChargingConfig, "枪械射击时", "条件满足时，执行这里的效果来代替扣除充能。"],
  ]) {
    for (const owner of main.querySelectorAll('[data-path="' + key + '[]"]')) {
      const i = Number(owner.parentElement.dataset.index);
      if (rows?.[i]) card(owner, rows[i], "Data.value." + key + "[" + i + "]", title, help, key === "ConfigData");
    }
  }
  const use = main.querySelector('[data-path="ConfigData"]');
  if (use && Array.isArray(item.ConfigData))
    add(use, "button", "添加使用效果").onclick = () => {
      item.ConfigData.push(newItemUse(item.__type || doc.Data.__type));
      sync();
      render();
    };
  const throwing = main.querySelector('[data-path="ThrowConfigData"]');
  if (throwing && item.ThrowConfigData && item.ItemAttrValue?.includes(5))
    card(throwing, item.ThrowConfigData, "Data.value.ThrowConfigData", "投掷物品时",
      "先检查能否投掷。投掷和普通使用的效果分开设置。", true);
}

const mountItemSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountItemSheet();
  if (main.querySelector("nav.jump")) mountItemEvents();
};
