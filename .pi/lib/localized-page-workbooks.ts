import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import type { Write } from "./copy-room";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { readEndingWorkbook } from "./ending-xlsx";
import { configDir } from "./native-project";
import { profileLocalizationWorkbook } from "./profile-localization-workbook";

type Translation = Map<string, string>;
export const eventTextWorkbook = `${configDir}/GameModules/Localization_EventText.xlsx`;

export function profileTextKey(kind: string, id: string, property: string, text: string, originalKey: string) {
  const hash = text ? inputTextKey(text) : "";
  return originalKey && hash ? `dp_${kind}_${id}_${property}_${hash}` : hash;
}

// Keep externally formatted sheets and cached workbooks intact. Only new keys
// go into the companion workbook, in the same localization directory.
export async function localizationDestination(root: string, paths: Set<string>, base: string, signal?: AbortSignal) {
  for (let i = 0; ; i++) {
    signal?.throwIfAborted();
    const path = i ? base.replace(/\.xlsx$/, "_Edits" + i + ".xlsx") : base;
    const cache = posix.basename(path, ".xlsx") + "_OnlyLoad.txt";
    if (paths.has(posix.join(configDir, cache)) || paths.has(posix.join(posix.dirname(path), cache))) continue;
    const file = join(root, path);
    if (!paths.has(path)) return { file, path, previous: undefined, rows: [["Key", "Chinese"]] };
    const previous = await readFile(file, { signal });
    const layout = { plain: false };
    const rows = await readEndingWorkbook(file, signal, layout);
    const header = rows[0];
    if (layout.plain && header?.[0] === "Key" && header[1] === "Chinese" &&
        new Set(header).size === header.length && rows.every(row => row.length === header.length))
      return { file, path, previous, rows };
  }
}

export function localizedPageWorkbooks(root: string, paths: Set<string>, kind: "npc" | "partner" | "text-room" | "quest" | "module" | "career" | "item" | "trait" | "buff" | "magic" | "catalog-text" | "event-text") {
  const suffix = kind.replaceAll("-", "_");
  const code = suffix.toUpperCase();
  const additions = new Map<string, Map<string, Translation>>();
  let translations: Awaited<ReturnType<typeof loadLocalizationIndex>> | undefined;

  async function add(workbook: string, field: string, before: string, after: string, originalKey: unknown, explicitKey?: string) {
    if (!after) return "";
    const prefix = workbook === eventTextWorkbook ? "dp_event_text_" :
      field.startsWith("quest/") ? "dp_quest_" : `dp_${suffix}_`;
    const key = explicitKey ?? prefix + createHash("sha256").update(JSON.stringify([field, after])).digest("hex").slice(0, 32);
    translations ??= await loadLocalizationIndex(root, configDir, paths);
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
    for (const [base, rowsToAdd] of additions) {
      const { file, path, previous, rows } = await localizationDestination(root, paths, base);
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
