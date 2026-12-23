import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, posix } from "node:path";
import { readEndingWorkbook } from "./ending-xlsx";
import { object, parseEs3 } from "./room-design";

type Names = Record<string, unknown>;
type Translation = { key: string; characteristic: string; values: Map<string, string> };
type TranslationSource = { group: number; files: Set<string>; values: Map<string, string>; ambiguous: boolean };
type LocalizedEnding = { titles: [language: string, title: string][]; unverified: Iterable<string> };
export type EndingLocalization = (name: Names) => LocalizedEnding;

export const localizationFolders = ["EditorLocalization", "GameModules", "InterludeLocalization", "OtherLocalization"];
const languageAliases = new Map([
  ["中文", "Chinese"], ["英文", "English"], ["英语", "English"],
  ["한국어-User Developed", "한국어(창작마당)"],
]);

export function translationIdentity(key: string, characteristic: string) {
  return JSON.stringify([key, characteristic]);
}

export function inputTextKey(raw: string) {
  return createHash("md5").update(Buffer.from(raw, "utf8").toString("base64")).digest("hex");
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function workbookTranslations([columns, ...rows]: string[][]): Translation[] {
  if (!columns) return [];
  const headers = Object.entries(columns).slice(1).flatMap(([index, heading]) => {
    if (!heading) throw new Error("XLSX localization has an empty column heading");
    return heading === "Remark" ? [] : [{ index: Number(index), language: languageAliases.get(heading) ?? heading }];
  });
  return rows.flatMap(row => {
    const key = row[0];
    if (!key) return [];
    const values = new Map<string, string>();
    for (const { index, language } of headers) {
      if (!values.has(language)) values.set(language, row[index] ?? "");
    }
    return [{ key, characteristic: values.get("Characteristic") ?? "", values }];
  });
}

async function cachedTranslations(path: string, signal?: AbortSignal): Promise<Translation[]> {
  if ((await stat(path)).size > 32 * 1024 * 1024) throw new Error("Localization cache is too large");
  const data = object(parseEs3(await readFile(path, { encoding: "utf8", signal }))?.LocalizationData)?.value;
  if (!Array.isArray(data)) throw new Error("Invalid localization cache");
  return data.map(row => {
    if (typeof row?.Key !== "string" || !Array.isArray(row.Values)) throw new Error("Invalid localization cache row");
    const values = new Map<string, string>();
    for (const entry of row.Values) {
      if (typeof entry?.LanguageKey !== "string" || typeof entry.Value !== "string") throw new Error("Invalid localization cache value");
      if (!values.has(entry.LanguageKey)) values.set(entry.LanguageKey, entry.Value);
    }
    return { key: row.Key, characteristic: text(row.Characteristic), values };
  });
}

function titleForLanguage(values: Map<string, string> | undefined, language: string, key: string, raw: string): string {
  let value = values ? values.get(language) ?? "" : key;
  if (!value && language === "TraditionalChinese") value = values?.get("Chinese") ?? "";
  if (!value && language === "日本語-Echort") value = values?.get("日本語-AI") ?? "";
  if (!value && language !== "Chinese" && language !== "中文") value = values?.get("English") ?? "";
  if (!value) value = values?.values().next().value ?? "";
  return value === key && raw ? raw : value;
}

// StoryModuleData.AddEnding compares GetValue(), which applies these two
// punctuation rewrites after LocalizationKeyData has looked up the title.
function displayTitle(title: string): string {
  let quote = 0;
  return title.replace(/(?<![…\.])(?:…|\.{3})(?![…\.])/gu, "……")
    .replace(/"/gu, () => quote++ % 2 ? "”" : "“")
    .replace(/(?<=^|\s)“([^\u4e00-\u9fa5“”]*?[\u4e00-\u9fa5]+)(?<![。！？])”(?=\s*(?:$|[^\u4e00-\u9fa5]))/gmu, "“$1。”");
}

// Replay MODLocalizationData.LoadExcelByPath for the supplied project. Loading
// order between files in a single directory group is not declared by the game.
export async function loadLocalizationIndex(root: string, configDir: string, files: Set<string>, signal?: AbortSignal) {
  const rowIndex = new Map<string, TranslationSource>();
  const languages = new Set(["Chinese"]);
  const unreadable: string[] = [];
  for (const [group, folder] of localizationFolders.entries()) {
    const prefix = `${configDir}/${folder}/`;
    for (const path of files) {
      if (!path.startsWith(prefix) || !path.includes(".xlsx") || path.includes(".meta") || path.includes("~$")) continue;
      if (posix.basename(path).split("_").at(-1)?.replace(".xlsx", "") === "VoiceCompare") continue;
      signal?.throwIfAborted();
      const cache = path.slice(0, path.lastIndexOf(".")) + "_OnlyLoad.txt";
      const source = files.has(cache) ? cache : path;
      let translations: Translation[];
      try {
        translations = source === cache
          ? await cachedTranslations(join(root, source), signal)
          : workbookTranslations(await readEndingWorkbook(join(root, source), signal));
      } catch {
        signal?.throwIfAborted();
        unreadable.push(source);
        continue;
      }
      for (const { key, characteristic, values } of translations) {
        const id = translationIdentity(key, characteristic);
        const entry = rowIndex.get(id);
        if (!entry) rowIndex.set(id, { group, files: new Set([source]), values, ambiguous: false });
        else {
          if (entry.group === group && !entry.files.has(source)) {
            entry.ambiguous ||= entry.values.keys().next().value !== values.keys().next().value ||
              [...values].some(([language, value]) => value && entry.values.get(language) && entry.values.get(language) !== value);
          }
          entry.group = group;
          entry.files.add(source);
          for (const [language, value] of values) {
            if (value || !entry.values.has(language)) entry.values.set(language, value);
          }
        }
        for (const language of values.keys()) if (language && language !== "Characteristic") languages.add(language);
      }
    }
  }
  return { rowIndex, languages, unreadable };
}

export async function loadEndingLocalization(root: string, configDir: string, files: Set<string>, signal?: AbortSignal): Promise<EndingLocalization> {
  const { rowIndex, languages, unreadable } = await loadLocalizationIndex(root, configDir, files, signal);
  return name => {
    if (unreadable.length) return { titles: [], unverified: unreadable };
    const raw = text(name.InputText);
    const key = text(name.TarKey) || (raw && inputTextKey(raw));
    const row = rowIndex.get(translationIdentity(key, text(name.Characteristic)));
    if (row && (row.ambiguous || !row.values.size)) return { titles: [], unverified: row.files };
    const titles = [...languages].map(language => [language, displayTitle(titleForLanguage(row?.values, language, key, raw))] as [string, string]);
    return { titles, unverified: [] };
  };
}
