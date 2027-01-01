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
    (x.RoleDialog ? "角色对白" : x.NarratorData ? "旁白" : x.ChooseKey) ??
      x.Localization_BtnDes?.InputText ??
      x.NarratorData?.Localization_Des?.InputText ??
      x.RoleDialog?.Dialogs?.[0]?.InputText ??
      x.RoleName ??
      x.ShopKey ??
      x.ModuleName ??
      x.AnimName ??
      x.NodeName?.InputText ??
      x.Name?.InputText ??
      (typeof x.Name === "string" ? x.Name : undefined) ??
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
  return path === "Modules" || path === "Config.All"
    ? 1
    : path === "Charators"
      ? 2
      : 10;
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
        ...(row?.Segments ?? []).flatMap((s) => [
          s.NarratorData?.Localization_Des?.InputText,
          ...(s.RoleDialog?.Dialogs ?? []).map((d) => d.InputText),
        ]),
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
function transferMaps(list, rule) {
  const title = "<h3>" + esc(rule.name) + "</h3>";
  if (!list?.length) return title + "<p>尚未登记传送地图。</p>";
  const folder = $("#filename")?.dataset.modPath?.replace(/[^/]+$/, "Room/");
  const marker = { control: "reference", lookup: "marker", name: "地点图标" };
  function place(node) {
    const icon = node?.NodeReference;
    const image = icon?.Key ? sheetArt.slot("", sheetBook, icon, icon.Key, marker) : "";
    return '<div class="row">' + image + esc(entryLabel(node) || node?.NodeKey || "未命名地点") + "</div>";
  }
  return title + "<small>" + esc(rule.help) + "</small>" + list.map(map => {
    const key = map?.MapDataKey;
    const rooms = key && folder ? projectRows("room", key)
      .filter(row => row.transferMap && row.file.startsWith(folder)) : [];
    const room = rooms.length === 1 ? rooms[0] : null;
    const link = room
      ? btn("编辑传送地图 ↗", () => go("room", key, room.file))
      : "<small>未能确定对应的传送地图房间，已保留登记内容。</small>";
    return '<div class="entry"><div class="row"><strong>' + esc(entryLabel(map) || room?.name || key || "未命名地图") + "</strong>" +
      (map?.IsRoot ? '<span class="tag">根地图</span>' : "") +
      (map?.ParentMapKey ? "上级地图 · " + esc(map.ParentMapKey) : "") + link + "</div>" +
      (map?.NodeList ?? []).map(place).join("") + "</div>";
  }).join("");
}
let category;
function customProject({ v, r, path, parent, edit }) {
  if (sheetSnapshot.id === "extra_anim" && path === "AnimationList") return "";
  if (sheetSnapshot.id === "module" && path === "TransferMap") return transferMaps(v?.List, r);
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
  follow(r, current) {
    if (r.lookup !== "paragraph") return "";
    return btn("前往目标段落", () => {
      if (showInvalidRow()) return;
      const v = current();
      const all = doc.Data.value.Config.All;
      const offset = all.findIndex((x) => x.ChooseKey === v);
      if (offset < 0 || all.some((x, i) => i !== offset && x.ChooseKey === v))
        return notice("段落不存在或编号重复，请重新选择。");
      listPages.set(all, { offset, q: "" });
      render();
      main
        .querySelector('[data-path="Config.All[].ChooseKey"]')
        ?.scrollIntoView({ block: "center" });
    });
  },
  hidden(path, parent, key) {
    if (sheetSnapshot.id === "extra_anim")
      return ["AnimationList", "AnimSpeed", "UseLightEffect", "DefaultPlayAnim"].includes(path);
    if (path === "Nodes[].TarUIPos") return !parent.UseCustomPoint;
    if (sheetSnapshot.id === "common_shop")
      return key === "RoleImgReference" && parent.IsUseSceneRole;
    if (sheetSnapshot.id === "chat_param")
      return (
        (key === "Temperature" && parent.UseCustomTemperature === false) ||
        (key === "SummaryTriggerTurns" && parent.EnableLongTermMemory === false)
      );
    if (sheetSnapshot.id === "battle_random_event") {
      if (path === "EventEffects[]." + key) {
        if (key === "ItemId")
          return parent.UseRandomPool && parent.ItemPool?.length > 0;
        if (key === "ItemPool") return !parent.UseRandomPool;
        if (key === "EquipOnGet" || key === "RemoveOnBattleEnd")
          return parent.ChangeType !== 1;
        if (key === "BuffId") return parent.BuffChangeType === 1;
        if (key === "BuffType" || key === "BuffEffectType")
          return parent.BuffChangeType !== 1;
        if (key === "RemoveAllInstances")
          return parent.ChangeType !== 2 || parent.BuffChangeType !== 0;
        if (key === "Datas") return !parent.ChangeByValue;
        if (["Attribute", "ExtraAttribute", "Skill", "Percent"].includes(key))
          return parent.ChangeByValue || !parent.ChangeByPercent;
        if (key === "ChangeByPercent") return parent.ChangeByValue;
        if (key === "ChangeByValue")
          return !parent.ChangeByValue && parent.ChangeByPercent;
      }
      if (path.startsWith("CheckList[].ValueCheckList[].")) {
        const type = parent.CheckType ?? 0;
        const sources = ["Attribute", "Skill", "ExtraAttr", "BuffId"];
        if (sources.includes(key)) return sources[type] !== key;
        if (key === "StateType") return type !== 3;
        if (key === "CompareType" || key === "CompareValue") return type === 3;
      }
    }
    if (
      ["interlude_study", "interlude_vacat", "text_module"].includes(
        sheetSnapshot.id,
      )
    ) {
      if (key === "SkillType") return parent.CheckType !== 3;
      if (key === "Extra") return parent.CheckType !== 2;
      if (key === "HeroAttr" && parent.CheckType !== undefined)
        return parent.CheckType !== 1;
      if (key === "FixedValue") return parent.IsRandomValue;
      if (key === "DiceStr") return !parent.IsRandomValue;
      if (key === "CheckList") return parent.TarCheckList?.length;
      if (key === "TarCheckList")
        return !parent.TarCheckList?.length && parent.CheckList?.length;
      if (key === "SpriteReference" && parent[key] === null)
        return !!parent.SpritePath;
      if (
        parent[key] === null &&
        ["NarratorData", "RoleDialog", "Sound"].includes(key)
      )
        return true;
    }
    return false;
  },
  appended(a, path) {
    if (a.length > perPage(path) || listPages.has(a))
      listPages.set(a, {
        offset: Math.floor((a.length - 1) / perPage(path)),
        q: "",
      });
  },
  warnings(v, notes) {
    if (sheetSnapshot.id === "text_module") {
      const keys = v.Config?.All?.map((x) => x.ChooseKey) ?? [];
      if (keys.some((x) => !x) || new Set(keys).size !== keys.length)
        notes.push("段落编号重复或为空，请核对跳转。");
    }
    if (sheetSnapshot.id === "chat_param")
      notes.push("源码可能含服务密钥。请勿分享含密钥的文件。");
    if (sheetSnapshot.id === "battle_random_event")
      notes.push(
        "这里只编辑事件内容。事件能否在指定战场出现，还取决于战场的事件列表。",
      );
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
      notes.push("默认动画段不在列表中，请重新选择。");
  },
});
