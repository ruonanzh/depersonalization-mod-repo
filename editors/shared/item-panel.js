"use strict";
function newItemUse(tag, throwing = false) {
  return {
    ...(throwing
      ? { DiceCheckType: 1, ResultCheckType: 1, CanThrowOnNoCharge: false, PlayThrowAnim: false }
      : { __type: newGameType("MOD.EmptyItemInfoData", tag) }),
    ExploreSkill: throwing ? 201 : 0,
    UseTag: 1002,
    LimitType: throwing ? 1 : 2,
    TargetSelect: throwing ? 2 : 1,
    CanSelectDeathRole: false,
    TargetFilter: { RoleFilter: [] },
    UsageCheck: [],
    ConfigResultFuncs: {
      IgnoreGreatResult: false, SuccessOpts: [], FailOpts: [], GreatSuccessOpts: [], GreatFailOpts: [],
    },
    ResultFuncs: {},
    EnableOverrideDesc: false,
    OverrideDesc: { TarKey: null, SheetKey: "", InputText: null, Characteristic: null },
    IgnoreInfoDesc: false,
  };
}
const throwPositions = new WeakMap();
const sheetPanel = createSheetPanel(sheetBook, sheetSnapshot, {
  table: "Item",
  openGroups: [0, 1],
  label: "物品编辑",
  groups: itemGroups,
  refs: {
    物品: "MOD.ItemData · 本体与 MDJX 快照、reference/old_tailor_shop、reference/lost_and_found、apply-item-fields.ts",
  },
  intro: (badge) => `<h2>物品字段清单</h2>
 <p>点击字段查看八项说明。列表中的 [] 代表任意一项，定位按钮会打开当前文件里的第一项。</p>
 <details class="guide"><summary>候选范围与保存</summary>
 <p>${badge("游戏本体")} 固定枚举。 ${badge("Both")} 可以来自游戏本体、MDJX 或当前 Mod。 ${badge("无")} 物品自身的值或结构。 ${badge("待核")} 引用范围未确认，表单只读。</p>
 <p>格式错误会恢复到上次确认的值。未收录的引用可以保留。暂不支持的效果结构、已有的本地化键和未知字段会保留在源码中。</p></details>`,
  hidden(path, parent) {
    if (path === "ThrowConfigData") return !parent.ItemAttrValue?.includes(5);
    if (path === "ReplaceChargingConfig") return parent.ItemType !== 2 && !parent.ReplaceChargingConfig?.length;
    if (path === "EnableEquipRequirements") return ![2, 3].includes(parent.ItemType);
    if (path === "EquipRequirements") return !parent.EnableEquipRequirements;
    if (path === "EquipRequirements[].Skill") return parent.ValueType !== 4;
  },
  custom({ path, r, v, parent, hint }) {
    const throwing = path === "ItemAttrValue";
    if (!throwing && path !== "EnableEquipRequirements") return;
    const checked = throwing ? v?.includes(5) : v;
    const act = actions.push((el) => {
      if (!throwing) {
        parent.EnableEquipRequirements = el.checked;
        if (el.checked) parent.EquipRequirements ??= [];
      } else {
        const flags = (parent.ItemAttrValue ??= []);
        const i = flags.indexOf(5);
        if (el.checked) {
          if (i < 0) flags.splice(throwPositions.get(flags) ?? flags.length, 0, 5);
          parent.ThrowConfigData ??= newItemUse(parent.__type || doc.Data.__type, true);
        } else if (i >= 0) {
          throwPositions.set(flags, i);
          flags.splice(i, 1);
        }
      }
      sync();
      render();
    });
    return `<div class="field"><span><strong>${r.name}</strong> ${hint(r)}<small>${r.help}</small></span>
      <input type="checkbox" aria-label="${r.name}" data-field="${act}" ${checked ? "checked" : ""}></div>`;
  },
  warnings(v, notes) {
    if (v.ItemAttrValue?.includes?.(3) && !v.MythicalId)
      notes.push("已标记为神话物品，请核对神话效果编号。");
    if (v.IsCantDisboard && v.Disassemble?.Items?.Ids?.length)
      notes.push("已禁止拆解。拆解产物仍会保留。");
    if (
      v.EquipmentConfigData?.ShowConfirmEquipPopup &&
      !v.EquipmentConfigData.ConfirmEquipDesc?.InputText &&
      !v.EquipmentConfigData.ConfirmEquipDesc?.TarKey
    )
      notes.push("已开启装备确认，请核对确认文字。");
  },
});
