import { createCharacterBook } from "./character-fields.mjs";
import {
  checkSheetChanges,
  openSheet,
  matchSheetRecord,
} from "./sheet-document.mjs";
let rules;
export function checkCharacterChanges(data, previous) {
  checkSheetChanges(data, previous, (rules ??= createCharacterBook()));
}
export function openCharacter(source) {
  return openSheet(
    source,
    (value) => {
      if (
        !Number.isInteger(value?.CharacterId) ||
        (value.__type && !/^MOD\.CharacterData(?:,|$)/.test(value.__type))
      )
        throw Error("未识别人物记录，请核对 Data.value 和 CharacterId。");
    },
    checkCharacterChanges,
  );
}
export function matchRecord(kind, key, text) {
  return matchSheetRecord(
    (rules ??= createCharacterBook()).types,
    kind,
    key,
    text,
  );
}
