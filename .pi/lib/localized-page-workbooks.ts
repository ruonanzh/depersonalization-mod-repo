import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import type { Write } from "./copy-room";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { readEndingWorkbook } from "./ending-xlsx";
import { configDir } from "./native-project";
import { profileLocalizationWorkbook } from "./profile-localization-workbook";

type Translation = Map<string, string>;

export function localizedPageWorkbooks(root: string, paths: Set<string>, kind: "text-room" | "quest" | "module" | "career" | "item" | "trait" | "buff" | "magic" | "catalog-text" | "event-text") {
  const suffix = kind.replaceAll("-", "_");
  const code = suffix.toUpperCase();
  const prefix = `dp_${suffix}_`;
  const additions = new Map<string, Map<string, Translation>>();
  let translations: Awaited<ReturnType<typeof loadLocalizationIndex>> | undefined;

  async function add(workbook: string, field: string, before: string, after: string, originalKey: unknown) {
    if (!after) return "";
    const key = prefix + createHash("sha256").update(JSON.stringify([field, after])).digest("hex").slice(0, 32);
    translations ??= await loadLocalizationIndex(root, configDir, paths);
    if (translations.unreadable.length)
      throw new Error(`${code}_LOCALIZATION_UNREADABLE: ${translations.unreadable.join(", ")}.`);
    const oldKey = typeof originalKey === "string" && originalKey || inputTextKey(before);
    const old = translations.rowIndex.get(translationIdentity(oldKey, ""));
    const values = new Map(old?.values ?? []);
    values.delete("Characteristic");
    values.set("Chinese", after);
    const saved = translations.rowIndex.get(translationIdentity(key, ""));
    if (old?.ambiguous || saved?.ambiguous || (saved && [...values].some(([lang, value]) => (saved.values.get(lang) ?? "") !== value)))
      throw new Error(`${code}_LOCALIZATION_CONFLICT: ${field}.`);
    if (!saved) {
      if (!additions.has(workbook)) additions.set(workbook, new Map());
      additions.get(workbook)!.set(key, values);
    }
    return key;
  }

  async function plan() {
    const writes: Write[] = [];
    const workbookChecks: { file: string; rows: string[][] }[] = [];
    for (const [path, rowsToAdd] of additions) {
      const cache = posix.basename(path, ".xlsx") + "_OnlyLoad.txt";
      if (paths.has(posix.join(configDir, cache)) || paths.has(posix.join(posix.dirname(path), cache)))
        throw new Error(`${code}_LOCALIZATION_UNSUPPORTED: The ${kind} workbook has an active localization cache.`);
      const file = join(root, path);
      const previous = paths.has(path) ? await readFile(file) : undefined;
      const rows = previous ? await readEndingWorkbook(file) : [["Key", "Chinese"]];
      if (previous && (rows[0]?.[0] !== "Key" || rows[0][1] !== "Chinese" || !profileLocalizationWorkbook(rows).equals(previous)))
        throw new Error(`${code}_LOCALIZATION_UNSUPPORTED: The ${kind} workbook contains external changes.`);
      const [oldHeader, ...oldRows] = rows;
      const header = [...new Set([...oldHeader, ...Array.from(rowsToAdd.values()).flatMap(values => [...values.keys()])])];
      const next = [header, ...oldRows.map(row => header.map((_, i) => row[i] ?? "")),
        ...Array.from(rowsToAdd, ([key, values]) => [key, ...header.slice(1).map(lang => values.get(lang) ?? "")])];
      writes.push({ file, bytes: profileLocalizationWorkbook(next), previous });
      workbookChecks.push({ file: path, rows: next });
    }
    return { writes, workbookChecks };
  }
  return { add, plan };
}
