import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { object, parseEs3 } from "./room-design";
import { itemEffectiveId } from "./item-id";
import {
  declaredElementTypes,
  readerSchemas,
  slotElementIssue,
  slotShapeIssue,
  splitTypeName,
  type SlotIssue,
} from "./native-element-types";
import { shippedConfigs } from "../../tools/shipped-configs.ts";

type Row = Record<string, unknown>;
type Findings = { errors: string[]; warnings: string[]; partial: boolean };
const targetIds = { Item: "ItemId", Magic: "Id", PartnerData: "PartnerId" } as const;
type TargetTable = keyof typeof targetIds;
export type TableReference = { source: string; table: TargetTable; id: number; target?: string };
export type PartnerEnding = { source: string; moduleKey: string; endingKey: string; target?: string };

// Build 21475384: ordinary GetAllFactoryConfig records use Data. SceneTemplate,
// RoleModel and TextModule also have specialized loaders and are handled separately.
const dataTables = new Set([
  "Magic", "Trait", "Item", "Career", "Charator", "PartnerData", "CharacterCreation",
  "Buff", "BattleSkill", "MonsterBattleSkill", "BattleEnhance", "BattleRandomEvent",
  "ExploreInitiativeSkill", "InterludeStudy", "InterludeVacat", "ItemProcess",
  "MythicalItem", "Speaker", "ExtraAnim", "TermData", "ChatParam", "CommonShop",
]);

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(object).filter((v): v is Row => !!v) : [];
}

export function visitRecords(
  value: unknown,
  path: string,
  visit: (row: Row, path: string) => void,
  onSlotIssue?: (issue: SlotIssue, path: string) => void,
) {
  // The two readers in native-element-types.ts skip properties that are not in
  // their switch, so actions behind those properties never reach the game.
  function walk(value: unknown, path: string, declaredType?: string) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((child, i) => walk(child, path + "[" + i + "]", declaredType));
      return;
    }
    const row = value as Row;
    visit(row, path);
    const rowType = typeof row.__type === "string" ? splitTypeName(row.__type).name : declaredType;
    const schema = rowType ? readerSchemas.get(rowType) : undefined;
    const declaredFields = rowType ? declaredElementTypes.get(rowType) : undefined;
    for (const [key, child] of Object.entries(row)) {
      if (schema && !schema.fields.has(key)) continue;
      const slot = schema?.slots.find((entry) => entry.field === key);
      if (slot) {
        // The list itself first, then each element the reader takes from it.
        const shape = slotShapeIssue(child, slot, schema!.method);
        if (shape) onSlotIssue?.(shape, path + "." + key);
        if (Array.isArray(child)) {
          child.forEach((element, i) => {
            const location = path + "." + key + "[" + i + "]";
            const issue = slotElementIssue(element, slot, schema!.method);
            if (issue) onSlotIssue?.(issue, location);
            walk(element, location);
          });
          continue;
        }
      }
      if (child && typeof child === "object") {
        walk(child, path + "." + key, declaredFields?.[key]);
      }
    }
  }
  walk(value, path);
}

function dataRecord(es3?: Row) {
  return object(object(es3?.Data)?.value);
}

// Consumers look records up by GetUniqueId. Only ItemData overrides it with a key.
function recordId(table: TargetTable, record: Row | undefined) {
  if (table === "Item") return itemEffectiveId(record);
  const id = record?.[targetIds[table]];
  return typeof id === "number" ? id : undefined;
}

export class TableChecks {
  readonly references: TableReference[] = [];
  readonly partnerEndings: PartnerEnding[] = [];
  private registeredEndings = new Map<string, Map<string, string>>();
  private opaqueForm = false;
  private local = { Item: new Map<number, string>(), Magic: new Map<number, string>(), PartnerData: new Map<number, string>() };
  private opaque = new Set<string>();

  registerForm(form: Row | undefined, file: string, modules = this.registeredEndings) {
    if (!form) { this.opaqueForm = true; return; }
    const key = object(object(form.Module)?.value)?.ModuleKey;
    const record = object(object(form.ModuleRecord)?.value);
    if (typeof key !== "string" || !record || modules.has(key)) return;
    const index = new Map<string, string>();
    for (const ending of rows(record?.EndingConfig)) {
      if (typeof ending.Key === "string" && !index.has(ending.Key)) index.set(ending.Key, file);
    }
    modules.set(key, index);
  }

  inspectTable(table: string, file: string, es3: Row | undefined, report: Findings) {
    // The built-in interlude corpus also uses a dedicated TextModule section.
    if (table === "TextModule" && es3 && !object(object(es3.TextModule)?.value) && !dataRecord(es3)) {
      report.errors.push(file + ": missing TextModule.value or Data.value for the interlude record.");
    }
    if (!dataTables.has(table)) return es3;
    if (!es3) { this.opaque.add(table); return; }
    const record = dataRecord(es3);
    if (!record) {
      report.errors.push(file + ": missing required ES3 load key Data or its value object.");
      return;
    }
    if (table === "Magic" || table === "Item" || table === "PartnerData") {
      const id = recordId(table, record);
      if (id !== undefined) this.local[table].set(id, file);
    }
    if (table === "Career" && Array.isArray(record.BaseItems)) {
      record.BaseItems.forEach((id, i) => this.add("Item", id, file + ": Data.value.BaseItems[" + i + "]"));
    }
    if (table === "PartnerData") {
      rows(record.EndingKeys).forEach((row, i) => {
        if (typeof row.ModuleKey === "string" && typeof row.EndingKey === "string")
          this.partnerEndings.push({ source: file + ": Data.value.EndingKeys[" + i + "]", moduleKey: row.ModuleKey, endingKey: row.EndingKey });
      });
    }
    return { Data: es3.Data };
  }

  private add(table: TargetTable, id: unknown, source: string) {
    if (typeof id === "number" && Number.isSafeInteger(id)) this.references.push({ table, id, source });
  }

  inspectAction(row: Row, location: string) {
    switch (String(row.__type).split(",")[0]) {
      case "MOD.TraitEvent.AddMagicOption":
        if (!row.IsRandom) this.add("Magic", object(row.Magic)?.Id, location + ".Magic.Id");
        break;
      case "GamePlayEvent.Drop.AddItemOption":
        if (Array.isArray(row.Ids) && row.Ids.length)
          row.Ids.forEach((id, i) => this.add("Item", id, location + ".Ids[" + i + "]"));
        else this.add("Item", row.Id, location + ".Id");
        break;
      case "GamePlayEvent.Drop.DeleteItemOption":
        if (Array.isArray(row.IdList))
          row.IdList.forEach((id, i) => this.add("Item", id, location + ".IdList[" + i + "]"));
        break;
      case "GamePlayEvent.UnlockPartnerOption":
        if (Array.isArray(row.Ids))
          row.Ids.forEach((id, i) => this.add("PartnerData", id, location + ".Ids[" + i + "]"));
        break;
    }
  }

  async resolve(assets: string | undefined, report: Findings, signal?: AbortSignal) {
    for (const table of Object.keys(targetIds) as TargetTable[]) {
      const unresolved = this.references.filter(ref => {
        if (ref.table !== table) return false;
        ref.target = this.local[table].get(ref.id);
        return !ref.target;
      });
      if (!unresolved.length) continue;
      const ids = new Set(unresolved.map(ref => ref.id));
      const found = new Map<number, string>();
      let incomplete = !assets || this.opaque.has(table);
      for (const root of assets ? shippedConfigs(assets) : []) {
        if (!ids.size) break;
        const dir = join(root, "Game", table);
        try {
          // The serialized ID identifies the record. A file can have a different name.
          const files = await readdir(dir, { withFileTypes: true });
          for (const entry of files) {
            signal?.throwIfAborted();
            if (!entry.isFile() || !entry.name.endsWith(".txt")) continue;
            const file = join(dir, entry.name);
            const doc = parseEs3(await readFile(file, { encoding: "utf8", signal }));
            if (!doc) incomplete = true;
            const id = recordId(table, dataRecord(doc));
            if (id !== undefined && ids.delete(id)) found.set(id, file);
            if (!ids.size) break;
          }
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code ?? "";
          if (root !== assets && (code === "ENOENT" || code === "ENOTDIR")) continue;
          if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
          incomplete = true;
        }
      }
      for (const ref of unresolved) {
        ref.target = found.get(ref.id);
        if (ref.target) continue;
        const diagnostic = ref.source + ": " + table + " ID " + ref.id;
        if (incomplete) {
          report.partial = true;
          report.warnings.push(diagnostic + " could not be verified against the project and installed game.");
        } else report.errors.push(diagnostic + " was not found in this project or the original Game/" + table + " records.");
      }
    }
    await this.resolvePartnerEndings(assets, report, signal);
  }

  private async resolvePartnerEndings(assets: string | undefined, report: Findings, signal?: AbortSignal) {
    // PartnerLibraryData reads ModuleRecord.EndingConfig for the referenced module,
    // even if another module happens to declare the same EndingKey.
    if (!this.partnerEndings.length) return;
    const original = new Map<string, Map<string, string>>();
    let incomplete = !assets || this.opaqueForm;
    for (const root of assets ? shippedConfigs(assets) : []) {
      if (this.partnerEndings.every(ref => original.has(ref.moduleKey))) break;
      const dir = join(root, "GameModules");
      try {
        for (const folder of await readdir(dir, { withFileTypes: true })) {
          signal?.throwIfAborted();
          if (!folder.isDirectory()) continue;
          const file = join(dir, folder.name, "ModuleForm.txt");
          try {
            this.registerForm(parseEs3(await readFile(file, { encoding: "utf8", signal })), file, original);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (code === "ENOENT" && root !== assets) continue;
        if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
        incomplete = true;
      }
    }
    for (const ref of this.partnerEndings) {
      // GetRecordSign selects one module record, starting with the built-in module.
      const endings = original.get(ref.moduleKey) ?? this.registeredEndings.get(ref.moduleKey);
      ref.target = endings?.get(ref.endingKey);
      if (ref.target) continue;
      const pair = JSON.stringify([ref.moduleKey, ref.endingKey]);
      if (incomplete || this.opaqueForm) {
        report.warnings.push(ref.source + ": could not verify module and ending " + pair + ".");
        report.partial = true;
      } else report.errors.push(ref.source + ": no registered module and ending " + pair + " in the original game or this project.");
    }
  }
}

type Ending = { key: string; text: string; source: string };
export class ModuleChecks {
  private endings = new Map<string, Ending>();
  private definitions: Row[];
  private chains: Row[];

  private formPath: string;
  private report: Findings;
  constructor(form: Row, formPath: string, report: Findings) {
    this.formPath = formPath;
    this.report = report;
    const records = object(object(form?.ModuleRecord)?.value);
    this.definitions = rows(records?.EndingConfig);
    this.chains = rows(records?.TaskChainConfigs);
  }

  inspect(row: Row, source: string) {
    switch (String(row.__type).split(",")[0]) {
      case "GamePlayEvent.ModuleClearOption":
        this.checkEnding(row, source);
        break;
      case "GamePlayEvent.Record.SaveTaskChainOption":
        rows(row.taskList).forEach((task, i) => {
          // Close/Delete operate on saved records. New/Complete/Change reference nodes.
          if (![0, 1, 2].includes(Number(task.TaskDataType ?? 0))) return;
          const where = source + ".taskList[" + i + "]";
          const chain = this.chains.find(c => c.ChainKey === task.ChainKey);
          if (!chain) this.report.errors.push(where + ": unknown ChainKey " + JSON.stringify(task.ChainKey) + " in " + this.formPath);
          else if (!rows(chain.Nodes).some(node => node.NodeKey === task.NodeKey))
            this.report.errors.push(where + ": unknown NodeKey " + JSON.stringify(task.NodeKey) + " for chain " + JSON.stringify(task.ChainKey) + " in " + this.formPath);
        });
        break;
    }
  }

  private checkEnding(action: Row, source: string) {
    // ModuleClearOption.Run uses either the current module's registered ending,
    // or the inline name and text. StoryModuleData.AddEnding deduplicates by title.
    const key = action.EndingKey;
    const definition = key ? this.definitions.find(d => d.Key === key) : undefined;
    if (key && !definition) {
      this.report.errors.push(source + ": EndingKey " + JSON.stringify(key) + " is missing from " + this.formPath + " ModuleRecord.value.EndingConfig.");
      return;
    }
    const name = object(definition ? definition.Name : action.Localization_Name);
    if (typeof name?.InputText !== "string" || !name.InputText || name.Characteristic) return;
    const title = name.InputText;
    const lines = rows(object((definition ?? action).ClearText)?.Datas);
    const text = lines.length ? lines : (definition ? [] : [object(action.Localization_Des)]);
    // Shipped endings may split exactly the same prose across different dialogue pages.
    const prose = text.map(line => line?.InputText ?? "").join("").replace(/\s+/gu, "");
    const current = { key: String(key || title), text: prose, source };
    // Different translation keys may resolve to different titles at run time.
    const identity = JSON.stringify([name.TarKey || "", title]);
    const previous = this.endings.get(identity);
    if (previous && (previous.key !== current.key || previous.text !== current.text)) {
      this.report.errors.push(source + ": distinct endings share the collection title " + JSON.stringify(title) + " with " + previous.source + "; the lobby retains only one.");
    } else if (!previous) this.endings.set(identity, current);
  }
}
