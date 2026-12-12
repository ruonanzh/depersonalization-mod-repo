import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { parseEs3 } from "./es3";
import { configDir, es3ConfigRelativePath, PROJECT_NAME, type ProjectEntry } from "./native-project";
import { visitRecords } from "./native-references";

export class InvalidLocalizationFile extends Error {
  constructor() {
    super("INVALID_LOCALIZATION_FILE: Use an existing Config-relative .txt path.");
  }
}

type LocalizedField = { path: string; id: string };
type Check = { missing: { file: string; fields: string[] }[]; unverified: string[] };

export async function checkLocalization(
  parent: string, entries: readonly ProjectEntry[], requested: readonly string[], signal?: AbortSignal,
): Promise<Check> {
  const files = new Set(entries.filter(entry => !entry.directory).map(entry => entry.path));
  const selected = new Set<string>();
  for (const input of requested) {
    const path = es3ConfigRelativePath(input);
    if (!path?.endsWith(".txt") || !files.has(`${configDir}/${path}`)) throw new InvalidLocalizationFile();
    selected.add(path);
  }

  const root = join(parent, PROJECT_NAME);
  const fields = new Map<string, LocalizedField[]>();
  for (const file of selected) {
    const source = await readFile(join(root, configDir, file), { encoding: "utf8", signal });
    const found: LocalizedField[] = [];
    visitRecords(parseEs3(source), "", (slot, path) => {
      if (!Object.hasOwn(slot, "InputText") ||
          !["TarKey", "SheetKey", "Characteristic"].some(name => Object.hasOwn(slot, name))) return;
      const raw = typeof slot.InputText === "string" ? slot.InputText : "";
      const key = typeof slot.TarKey === "string" && slot.TarKey || (raw.trim() && inputTextKey(raw));
      if (!key) return;
      const characteristic = typeof slot.Characteristic === "string" ? slot.Characteristic : "";
      found.push({ path: path.replace(/^\./, ""), id: translationIdentity(key, characteristic) });
    });
    if (found.length) fields.set(file, found);
  }
  if (!fields.size) return { missing: [], unverified: [] };

  const index = await loadLocalizationIndex(root, configDir, files, signal);
  // An unreadable table could contain any absent key, so it prevents a missing-row finding.
  if (index.unreadable.length) return { missing: [], unverified: index.unreadable };
  const missing: Check["missing"] = [];
  const unverified = new Set<string>();
  for (const [file, slots] of fields) {
    const paths: string[] = [];
    for (const { path, id } of slots) {
      const translation = index.rowIndex.get(id);
      if (translation?.ambiguous) {
        for (const workbook of translation.files) unverified.add(workbook);
      } else if (!translation?.values.get("Chinese")?.trim()) {
        paths.push(path);
      }
    }
    if (paths.length) missing.push({ file, fields: paths });
  }
  return { missing, unverified: [...unverified] };
}
