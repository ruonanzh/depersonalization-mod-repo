import {
  checkSheetChanges,
  openSheet,
  matchSheetRecord,
} from "./sheet-document.mjs";
import { createItemBook, itemTargets } from "./item-fields.mjs";
import { itemEffectiveId } from "./item-id.ts";
import { int32 } from "./character-battle-fields.ts";
import { isGameType } from "./editor-types.ts";

let itemRules;
export function checkItemChanges(data, previous) {
  checkSheetChanges(data, previous, (itemRules ??= createItemBook()));
}
export function openItem(source) {
  return openSheet(
    source,
    (value, wrapper) => {
      const tag = value?.__type ?? wrapper?.__type;
      if (
        !value ||
        !int32(itemEffectiveId(value)) ||
        (tag && !isGameType(tag, "MOD.ItemData"))
      )
        throw Error("未识别物品记录，请核对 Data.value、物品类型和有效编号。");
    },
    checkItemChanges,
  );
}
export function matchRecord(kind, key, text) {
  return matchSheetRecord(itemTargets, kind, key, text);
}
