"use strict";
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
