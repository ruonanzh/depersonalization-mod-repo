import { readFileSync } from "node:fs";

let readings: Map<string, string> | undefined;

export function pinyinTable() {
  if (!readings) {
    const csv = readFileSync(new URL("../../reference/pinyin.csv", import.meta.url), "utf8");
    const table = new Map<string, string>();
    for (const line of csv.trimEnd().split(/\r?\n/).slice(1)) {
      const [character, syllable] = line.split(",");
      table.set(character, syllable);
    }
    // GameHelper uses UXXXX when the dictionary has no reading.
    for (let code = 0x4e00; code <= 0x9fbb; code++) {
      const ch = String.fromCharCode(code);
      if (!table.has(ch)) table.set(ch, "U" + code.toString(16).toUpperCase());
    }
    readings = table;
  }
  return readings;
}

// GameHelper.CheckStrExitCN checks the first character before trimming.
export function editorTransliterates(key: string) {
  return /^[\u4e00-\u9fbb]/.test(key);
}

export function toPinYin(key: string): string {
  if (!editorTransliterates(key)) return key;
  const table = pinyinTable();
  return key.trim().replace(/[\u4e00-\u9fbb]/g, ch => table.get(ch)!);
}
