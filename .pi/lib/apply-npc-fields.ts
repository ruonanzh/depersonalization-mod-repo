import { readFile } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import type { Write } from "./copy-room";
import { readEndingWorkbook } from "./ending-xlsx";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { fieldText, parseEs3, quoteEs3String, readEs3Int32, type Es3PropertyRanges } from "./es3";
import { configDir, PROJECT_NAME } from "./native-project";
import { npcLocalizationWorkbook } from "./npc-localization-workbook";
import { object } from "./room-design";

export type NpcFieldChange = { field: string; expectedValue: string; newValue: string };
type Binding = NpcFieldChange & { property: "CharacterName" | "CharacterDes" };
type Override = { file: string; roleKey: string | null; value: string; key: string };

function checkedBindings(changes: NpcFieldChange[]) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("INVALID_NPC_FIELDS: Provide between 1 and 32 NPC field changes.");
  const byRecord = new Map<string, Binding[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, id, field] = /^npc\.(0|[1-9]\d{0,9})\.(name|description)$/.exec(change?.field) ?? [];
    if (!id || Number(id) > 2147483647 || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" ||
        change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("INVALID_NPC_FIELDS: Use unique NPC field IDs and valid text.");
    seen.add(change.field);
    const bindings = byRecord.get(id) ?? [];
    bindings.push({ ...change, property: field === "name" ? "CharacterName" : "CharacterDes" });
    byRecord.set(id, bindings);
  }
  return byRecord;
}

function recordValues(source: string, id: string) {
  const ranges: Es3PropertyRanges = new WeakMap();
  const data = object(parseEs3(source, undefined, undefined, ranges)?.Data);
  const record = object(data?.value);
  const idToken = record && fieldText(source, ranges)(record, "CharacterId");
  const int32 = readEs3Int32(idToken ?? "");
  if (!record || record.__type !== "MOD.CharacterData,Assembly-CSharp" || !int32.ok || int32.value !== Number(id))
    throw new Error("INVALID_NPC_RECORD: The ES3 CharacterId or record type does not match " + id + ".");
  return { record, ranges };
}

function readSlot(record: Record<string, unknown>, binding: Binding) {
  const slot = object(record[binding.property]);
  if (!slot || typeof slot.InputText !== "string")
    throw new Error("NPC_FIELD_MISSING: Cannot find " + binding.field + " in the character record.");
  return slot as { InputText: string; TarKey?: unknown; SheetKey?: unknown; Characteristic?: unknown };
}

async function readOverrides(root: string, projectPath: string, paths: Set<string>, records: Set<number>, signal?: AbortSignal) {
  const overrides: Override[] = [];
  if (records.size === 0) return overrides;
  for (const path of paths) {
    if (!path.startsWith(configDir + "/GameModules/") || !/\/Room\/[^/]+\.txt$/.test(path)) continue;
    const full = join(root, path);
    const data = parseEs3(await readFile(full, { encoding: "utf8", signal }));
    if (!data) throw new Error("NPC_ROOM_UNREADABLE: Cannot check display name overrides in " + path + ".");
    function visit(value: unknown) {
      if (!value || typeof value !== "object") return;
      const row = object(value);
      if (row?.__type === "MOD_Data_Npc,Assembly-CSharp" && typeof row.RoleConfigId === "number" && records.has(row.RoleConfigId)) {
        const override = object(row.Localization_OverrideName);
        const name = typeof override?.InputText === "string" ? override.InputText : "";
        const key = typeof override?.TarKey === "string" ? override.TarKey : "";
        if (name || key) overrides.push({ file: posix.join(projectPath, path),
          roleKey: typeof row.RoleKey === "string" ? row.RoleKey : null, value: name, key });
      }
      Object.values(value).forEach(visit);
    }
    visit(data);
  }
  return overrides;
}

export async function planNpcFields(parent: string, paths: Set<string>, request: NpcFieldChange[], signal?: AbortSignal) {
  const byRecord = checkedBindings(request);
  const root = join(parent, PROJECT_NAME);
  const projectPath = posix.join("your_mods", basename(parent), PROJECT_NAME);
  const changes = [];
  const writes: Write[] = [];
  const nameRecords = new Set<number>();
  const registeredKeys = new Map<string, string>();
  const workbookChecks: { file: string; rows: Map<string, string> }[] = [];
  let localization: Awaited<ReturnType<typeof loadLocalizationIndex>> | undefined;

  for (const [id, bindings] of byRecord) {
    const path = configDir + "/Game/Charator/" + id + ".txt";
    if (!paths.has(path)) throw new Error("NPC_RECORD_NOT_FOUND: No bound-project character record for " + id + ".");
    const file = join(root, path);
    const previous = await readFile(file, { signal });
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const { record, ranges } = recordValues(source, id);
    const replacements: { start: number; end: number; value: string }[] = [];
    const newRows = new Map<string, string>();
    const workbookPath = configDir + "/GameModules/Localization_NPC_" + id + ".xlsx";
    for (const binding of bindings) {
      const slot = readSlot(record, binding);
      if (slot.InputText !== binding.expectedValue)
        throw new Error("NPC_FIELD_CONFLICT: " + binding.field + " now contains " + JSON.stringify(slot.InputText) + ".");
      if (slot.TarKey || slot.SheetKey || slot.Characteristic)
        throw new Error("NPC_LOCALIZATION_UNSUPPORTED: " + binding.field + " uses a custom localization binding.");
      const span = ranges.get(slot)?.get("InputText");
      if (!span) throw new Error("NPC_FIELD_MISSING: Cannot locate text for " + binding.field + ".");
      if (binding.expectedValue !== binding.newValue)
        replacements.push({ start: span[0], end: span[1], value: quoteEs3String(binding.newValue) });
      if (binding.property === "CharacterName") nameRecords.add(Number(id));

      // LocalizationKeyData.GetTarKey retains whitespace via IsNullOrEmpty.
      const key = binding.newValue === "" ? "" : inputTextKey(binding.newValue);
      if (key) {
        localization ??= await loadLocalizationIndex(root, configDir, paths, signal);
        if (localization.unreadable.length)
          throw new Error("NPC_LOCALIZATION_UNREADABLE: " + localization.unreadable.join(", ") + ".");
        const existing = localization.rowIndex.get(translationIdentity(key, ""));
        const pending = registeredKeys.get(key);
        if ((existing && (existing.ambiguous || existing.values.get("Chinese") !== binding.newValue)) ||
            (pending !== undefined && pending !== binding.newValue))
          throw new Error("NPC_LOCALIZATION_CONFLICT: Another localization row uses key " + key + ".");
        if (!existing && pending === undefined) newRows.set(key, binding.newValue);
        registeredKeys.set(key, binding.newValue);
      }
      changes.push({ field: binding.field, before: slot.InputText, after: binding.newValue,
        file: posix.join(projectPath, path), localizationKey: key });
    }
    const next = replacements.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const candidate = recordValues(next, id).record;
    for (const binding of bindings) {
      if (readSlot(candidate, binding).InputText !== binding.newValue)
        throw new Error("NPC_VALIDATION_FAILED: Cannot round-trip " + binding.field + ".");
    }
    const bytes = Buffer.from(next);
    if (!bytes.equals(previous)) writes.push({ file, bytes, previous });

    if (newRows.size > 0) {
      const workbook = join(root, workbookPath);
      const cacheName = posix.basename(workbookPath, ".xlsx") + "_OnlyLoad.txt";
      // The game checks the parent's directory in _LoadExcelFileToData and the
      // workbook's directory in LoadFolderAllExcel.
      if (paths.has(posix.join(configDir, cacheName)) || paths.has(posix.join(posix.dirname(workbookPath), cacheName)))
        throw new Error("NPC_LOCALIZATION_UNSUPPORTED: The NPC workbook has an active localization cache.");
      const prior = paths.has(workbookPath) ? await readFile(workbook, { signal }) : undefined;
      const rows = new Map<string, string>();
      if (prior) {
        const [headings, ...existingRows] = await readEndingWorkbook(workbook, signal);
        if (headings?.length !== 2 || headings[0] !== "Key" || headings[1] !== "Chinese")
          throw new Error("NPC_LOCALIZATION_UNSUPPORTED: The NPC workbook has custom columns.");
        for (const [key, value] of existingRows) rows.set(key, value);
        if (!npcLocalizationWorkbook(rows).equals(prior))
          throw new Error("NPC_LOCALIZATION_UNSUPPORTED: The NPC workbook contains external changes.");
      }
      for (const [key, value] of newRows) rows.set(key, value);
      writes.push({ file: workbook, bytes: npcLocalizationWorkbook(rows), previous: prior });
      workbookChecks.push({ file: workbookPath, rows });
    }
  }
  const overrides = await readOverrides(root, projectPath, paths, nameRecords, signal);
  return { changes, overrides, writes, workbookChecks };
}
