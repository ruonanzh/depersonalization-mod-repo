import { readFile } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import type { Write } from "./copy-room";
import { npcPortraitSlotType, registeredResource, resolveEditorTexture } from "./editor-assets";
import { shippedConfigs } from "../../tools/shipped-configs.ts";
import { readEndingWorkbook } from "./ending-xlsx";
import { inputTextKey, loadLocalizationIndex, translationIdentity } from "./ending-localization";
import { fieldText, parseEs3, quoteEs3String, readEs3Int32, type Es3PropertyRanges } from "./es3";
import { configDir, PROJECT_NAME } from "./native-project";
import { profileLocalizationWorkbook } from "./profile-localization-workbook";
import { object } from "./room-design";

export type ProfileFieldChange = { field: string; expectedValue: string; newValue: string };
type Binding = ProfileFieldChange & { property: "CharacterName" | "CharacterDes" | "HeadCoverIcon" | "CharacterIconReference" };
type Override = { file: string; roleKey: string | null; value: string; key: string };
type Translation = Map<string, string>;
const profiles = {
  npc: { table: "Charator", type: "MOD.CharacterData,Assembly-CSharp", id: "CharacterId", workbook: "NPC" },
  partner: { table: "PartnerData", type: "PartnerData,Assembly-CSharp", id: "PartnerId", workbook: "Partner" },
} as const;
type Profile = keyof typeof profiles;
const fields = { name: "CharacterName", description: "CharacterDes" } as const;

function checkedBindings(changes: ProfileFieldChange[], kind: Profile) {
  const prefix = kind.toUpperCase();
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error(`INVALID_${prefix}_FIELDS: Provide between 1 and 32 profile field changes.`);
  const byRecord = new Map<string, Binding[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, recordKind, id, field] = /^(npc|partner)\.(0|[1-9]\d{0,9})\.(name|description|portrait)$/.exec(change?.field) ?? [];
    if (!id || recordKind !== kind || Number(id) > 2147483647 || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" ||
        change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error(`INVALID_${prefix}_FIELDS: Use unique field IDs and valid text.`);
    seen.add(change.field);
    const bindings = byRecord.get(id) ?? [];
    const property = field === "portrait"
      ? (kind === "npc" ? "CharacterIconReference" : "HeadCoverIcon")
      : fields[field as keyof typeof fields];
    bindings.push({ ...change, property });
    byRecord.set(id, bindings);
  }
  return byRecord;
}

function recordValues(source: string, id: string, kind: Profile) {
  const profile = profiles[kind];
  const ranges: Es3PropertyRanges = new WeakMap();
  const data = object(parseEs3(source, undefined, undefined, ranges)?.Data);
  const record = object(data?.value);
  const idToken = record && fieldText(source, ranges)(record, profile.id);
  const int32 = readEs3Int32(idToken ?? "");
  if (!record || (record.__type ?? data?.__type) !== profile.type || !int32.ok || int32.value !== Number(id))
    throw new Error(`INVALID_${kind.toUpperCase()}_RECORD: The ES3 ${profile.id} or record type does not match ${id}.`);
  return { record, ranges };
}

function readSlot(record: Record<string, unknown>, binding: Binding, prefix: string) {
  const data = object(record[binding.property]);
  const property = binding.property === "HeadCoverIcon" || binding.property === "CharacterIconReference" ? "Key" : "InputText";
  const current = data?.[property];
  if (!data || (typeof current !== "string" && (current !== null || binding.property === "CharacterName")))
    throw new Error(`${prefix}_FIELD_MISSING: Cannot find ${binding.field} in the profile record.`);
  return { data, property, current };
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

export async function planProfileFields(parent: string, paths: Set<string>, request: ProfileFieldChange[], kind: Profile, gameAssets?: string, signal?: AbortSignal) {
  const byRecord = checkedBindings(request, kind);
  const profile = profiles[kind];
  const prefix = kind.toUpperCase();
  const root = join(parent, PROJECT_NAME);
  const projectPath = posix.join("your_mods", basename(parent), PROJECT_NAME);
  const changes = [];
  const writes: Write[] = [];
  const nameRecords = new Set<number>();
  const registeredKeys = new Map<string, Translation>();
  const workbookChecks: { file: string; rows: string[][] }[] = [];
  let localization: Awaited<ReturnType<typeof loadLocalizationIndex>> | undefined;

  for (const [id, bindings] of byRecord) {
    const path = `${configDir}/Game/${profile.table}/${id}.txt`;
    if (!paths.has(path)) throw new Error(`${prefix}_RECORD_NOT_FOUND: No bound-project profile record for ${id}.`);
    const file = join(root, path);
    const previous = await readFile(file, { signal });
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const { record, ranges } = recordValues(source, id, kind);
    const replacements: { start: number; end: number; value: string }[] = [];
    const newRows = new Map<string, Translation>();
    const workbookPath = `${configDir}/GameModules/Localization_${profile.workbook}_${id}.xlsx`;
    for (const binding of bindings) {
      const slot = readSlot(record, binding, prefix);
      const before = slot.current ?? "";
      if (before !== binding.expectedValue)
        throw new Error(`${prefix}_FIELD_CONFLICT: ${binding.field} now contains ${JSON.stringify(before)}.`);
      const span = ranges.get(slot.data)?.get(slot.property);
      if (!span) throw new Error(`${prefix}_FIELD_MISSING: Cannot locate text for ${binding.field}.`);
      const changed = before !== binding.newValue;
      if (changed)
        replacements.push({ start: span[0], end: span[1], value: quoteEs3String(binding.newValue) });
      const receipt = { field: binding.field, before, after: binding.newValue, file: posix.join(projectPath, path) };
      if (slot.property === "Key") {
        if (changed) {
          const type = kind === "npc" ? npcPortraitSlotType(slot.data.ReferenceType, before) : slot.data.ReferenceType;
          const config = join(root, configDir);
          if (typeof type !== "number" || !Number.isInteger(type) || !binding.newValue ||
              !(kind === "npc"
                ? await resolveEditorTexture(root, config, type, binding.newValue, gameAssets && shippedConfigs(gameAssets))
                : await registeredResource([config, ...(gameAssets ? [gameAssets] : [])], type, binding.newValue)))
            throw new Error(`${prefix}_RESOURCE_NOT_FOUND: ${binding.field} cannot resolve ${JSON.stringify(binding.newValue)}.`);
          if (kind === "npc" && slot.data.ReferenceType !== type) {
            const typeSpan = ranges.get(slot.data)?.get("ReferenceType");
            if (!typeSpan) throw new Error(`${prefix}_FIELD_MISSING: Cannot locate text for ${binding.field}.`);
            replacements.push({ start: typeSpan[0], end: typeSpan[1], value: String(type) });
          }
        }
        changes.push(receipt);
        continue;
      }

      if (slot.data.SheetKey || slot.data.Characteristic)
        throw new Error(`${prefix}_LOCALIZATION_UNSUPPORTED: ${binding.field} uses a custom localization binding.`);
      if (kind === "npc" && binding.property === "CharacterName") nameRecords.add(Number(id));

      // An explicitly keyed profile field gets its own row. The old row can
      // still be in use by other game records or by a second workbook.
      const originalKey = typeof slot.data.TarKey === "string" ? slot.data.TarKey : "";
      const hash = binding.newValue === "" ? "" : inputTextKey(binding.newValue);
      const key = originalKey && !changed ? originalKey : originalKey && hash
        ? `dp_${kind}_${id}_${binding.property}_${hash}` : hash;
      if (originalKey && changed) {
        const keySpan = ranges.get(slot.data)?.get("TarKey");
        if (!keySpan) throw new Error(`${prefix}_FIELD_MISSING: Cannot locate the translation key for ${binding.field}.`);
        replacements.push({ start: keySpan[0], end: keySpan[1], value: quoteEs3String(key) });
      }
      if (key) {
        localization ??= await loadLocalizationIndex(root, configDir, paths, signal);
        if (localization.unreadable.length)
          throw new Error(`${prefix}_LOCALIZATION_UNREADABLE: ${localization.unreadable.join(", ")}.`);
        const existing = localization.rowIndex.get(translationIdentity(key, ""));
        const pending = registeredKeys.get(key);
        const values: Translation = new Map([["Chinese", binding.newValue]]);
        if (changed && (kind === "partner" ? before : originalKey)) {
          const oldRow = localization.rowIndex.get(translationIdentity(originalKey || inputTextKey(before), ""));
          if (oldRow?.ambiguous) throw new Error(`${prefix}_LOCALIZATION_CONFLICT: The old translation for ${binding.field} is ambiguous.`);
          for (const [language, text] of oldRow?.values ?? [])
            if (language !== "Chinese" && language !== "Characteristic" && text) values.set(language, text);
        }
        if (existing?.ambiguous || [existing?.values, pending].some(row => row &&
          [...values].some(([language, text]) => row.get(language) !== text)))
          throw new Error(`${prefix}_LOCALIZATION_CONFLICT: Another localization row uses key ${key}.`);
        if (!existing && !pending) newRows.set(key, values);
        registeredKeys.set(key, values);
      }
      changes.push({ ...receipt, localizationKey: key });
    }
    const next = replacements.sort((a, b) => b.start - a.start).reduce((text, patch) =>
      text.slice(0, patch.start) + patch.value + text.slice(patch.end), source);
    const candidate = recordValues(next, id, kind).record;
    for (const binding of bindings) {
      const saved = readSlot(candidate, binding, prefix);
      if ((saved.current ?? "") !== binding.newValue ||
          (binding.property === "CharacterIconReference" && binding.newValue && !npcPortraitSlotType(saved.data.ReferenceType, saved.current)))
        throw new Error(`${prefix}_VALIDATION_FAILED: Cannot round-trip ${binding.field}.`);
    }
    const bytes = Buffer.from(next);
    if (!bytes.equals(previous)) writes.push({ file, bytes, previous });

    if (newRows.size > 0) {
      const workbook = join(root, workbookPath);
      const cacheName = posix.basename(workbookPath, ".xlsx") + "_OnlyLoad.txt";
      // The game checks the parent's directory in _LoadExcelFileToData and the
      // workbook's directory in LoadFolderAllExcel.
      if (paths.has(posix.join(configDir, cacheName)) || paths.has(posix.join(posix.dirname(workbookPath), cacheName)))
        throw new Error(`${prefix}_LOCALIZATION_UNSUPPORTED: The profile workbook has an active localization cache.`);
      const prior = paths.has(workbookPath) ? await readFile(workbook, { signal }) : undefined;
      let priorRows: string[][] = [["Key", "Chinese"]];
      if (prior) {
        priorRows = await readEndingWorkbook(workbook, signal);
        const header = priorRows[0];
        if (header?.[0] !== "Key" || header[1] !== "Chinese" || !profileLocalizationWorkbook(priorRows).equals(prior))
          throw new Error(`${prefix}_LOCALIZATION_UNSUPPORTED: The profile workbook contains external changes.`);
      }
      const [oldHeader, ...oldRows] = priorRows;
      const header = [...new Set([...oldHeader, ...Array.from(newRows.values()).flatMap(values => [...values.keys()])])];
      const rows = [header, ...oldRows.map(row => header.map((_, column) => row[column] ?? "")),
        ...Array.from(newRows, ([key, values]) => [key, ...header.slice(1).map(language => values.get(language) ?? "")])];
      writes.push({ file: workbook, bytes: profileLocalizationWorkbook(rows), previous: prior });
      workbookChecks.push({ file: workbookPath, rows });
    }
  }
  const overrides = await readOverrides(root, projectPath, paths, nameRecords, signal);
  return { changes, overrides, writes, workbookChecks };
}
