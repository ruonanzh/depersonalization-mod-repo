export const battleFieldKeys: readonly string[] = [
  "CharacterType", "Strength", "Dexterity", "Intelligence", "WillPower", "Constitution", "Luck",
  "HP_Extra", "MP_Extra", "Dodge_Extra", "Speed_Extra", "DB_Extra", "Armor",
  "AutoRecoverHp", "AutoRecoverMp", "CanControlInBattle",
];

export function battleFieldValue(row: Record<string, unknown>, key: string): string | undefined {
  if (!battleFieldKeys.includes(key)) return;
  if (!Object.hasOwn(row, key)) return key === "Speed_Extra" ? "0" : undefined;
  const value = row[key];
  if (key === "DB_Extra") return value === null ? "" : typeof value === "string" ? value : undefined;
  if (key === "CanControlInBattle") return typeof value === "boolean" ? String(value) : undefined;
  return Number.isInteger(value) ? String(value) : undefined;
}

export function battleFieldLiteral(key: string, value: string) {
  if (key === "CanControlInBattle") {
    if (value === "true" || value === "false") return value;
  } else if (key === "DB_Extra") {
    if (!value) return "null";
    if (value.length <= 128 && /^-?\d+(?:D[1-9]\d*)?(?:\+-?\d+(?:D[1-9]\d*)?)*$/i.test(value)
        && value.match(/\d+/g)?.every(n => Number(n) <= 2147483647)) return JSON.stringify(value);
  } else if (battleFieldKeys.includes(key) && /^(?:0|-?[1-9]\d{0,9})$/.test(value)) {
    const number = Number(value);
    if (key === "CharacterType" ? number >= 0 && number <= 5 : number >= -2147483648 && number <= 2147483647)
      return value;
  }
  throw new Error("INVALID_NPC_FIELDS");
}
