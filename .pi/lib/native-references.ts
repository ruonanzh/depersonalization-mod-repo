import { unchecked, type PartialFindings } from "./unchecked-finding";
import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { EndingLocalization } from "./ending-localization";
import { object, parseEs3 } from "./room-design";
import { readEs3Int32, type Es3FieldText, type Es3Int32 } from "./es3";
import { characterSources } from "./npc-model-check";
import { candidateIndex } from "./candidate-index.ts";
import { itemEffectiveId } from "./item-id";
import { additionalSlots } from "./es3-27439983";
import type { ReaderBuild } from "./game-build";
import { readerChildFields } from "./native-reader-fields";
import {
  actionSlotReader,
  baseName,
  declaredElementTypes,
  eventActionFields,
  nestedCheckListSchemas,
  nestedListSchemas,
  readerSchemas,
  slotElementIssue,
  slotShapeIssue,
  splitTypeName,
  type ElementSlot,
  type SlotIssue,
} from "./native-element-types";
import { buildInConfigs, shippedConfigs } from "../../tools/shipped-configs.ts";
import {
  editorTransliterates,
  notePinyinUnavailable,
  toPinYin,
  unconvertibleCharacter,
  type PinyinTableState,
} from "./pinyin";

type Row = Record<string, unknown>;
type Findings = PartialFindings & { errors: string[] };
type EndingIndex = Map<string, string>;
// One ModuleForm.txt as GetRecordSign reads it. "absent" means the file has no
// ModuleRecord key, so the next source is read; "unreadable" means the file or
// its record could not be parsed.
type ModuleForm = { file: string; endings: EndingIndex | "absent" | "unreadable" };
type ModuleForms = {
  folders: Map<string, ModuleForm>;
  // Declared module keys, from the form and its record. Used to report a form
  // whose folder is not the name GetRecordSign builds.
  byKey: Map<string, string>;
};
type ModuleSource = { forms: ModuleForms; dir?: string };

// GameHelper.CheckStrExitCN tests char[0]; ToPinYin then rewrites the key and the
// editor names the module folder after the result. toPinYin replays that rewrite
// with the pinyin table the game ships.
const targetIds = { Item: "ItemId", Magic: "Id", PartnerData: "PartnerId" } as const;
type TargetTable = keyof typeof targetIds;
export type TableReference = { source: string; table: TargetTable; id: number; target?: string };
export type PartnerEnding = { source: string; moduleKey: string; endingKey: string; target?: string };
// CharacterData answers BaseFactory.GetConfig(id) under its file name: neither
// Data.Install nor room loading preloads characters (Launcher calls
// PreLoadAllData only in EnterRTE), so the lookup reaches InternalFileLoad, which
// compares ResloadFileData.FileName to id.ToString(). LoadDataFile takes that
// name from Path.GetFileNameWithoutExtension.
export type CharacterReference = { source: string; table: "Charator"; id: number; target?: string };
// RoleData.LoadConfigData walks MonsterSkillList.Ids and installs the first
// MonsterBattleSkill record whose Data.value.Id matches, unless that record's
// IsCover is true. BaseFactory<BattleSkillTableData>.All holds UGC before
// CloudStorage before BuildIn and keeps only the first record of each
// GetConfigName (= Id), so a project record shadows a same-id installed record
// instead of joining it.
export type MonsterSkillReference = { source: string; table: "MonsterBattleSkill"; id: number; target?: string };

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

function fieldMatches(type: string, slot: ElementSlot & { shape?: string }) {
  const base = baseName(slot.base);
  const list = "System.Collections.Generic.List<" + base + ">";
  if (slot.read === "single") return type === base;
  if (slot.shape === "nested") return type === "System.Collections.Generic.List<" + list + ">";
  if (slot.shape === "dictionary") return type.startsWith("System.Collections.Generic.Dictionary<") && type.endsWith(", " + list + ">");
  return type === list;
}

export function visitRecords(
  value: unknown,
  path: string,
  visit: (row: Row, path: string) => void,
  onSlotIssue?: (issue: SlotIssue, path: string) => void,
  build: ReaderBuild = "legacy",
  hierarchy?: ReadonlyMap<string, string>,
) {
  function walk(value: unknown, path: string, declaredType?: string) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((child, i) => walk(child, path + "[" + i + "]", declaredType));
      return;
    }
    const row = value as Row;
    visit(row, path);
    const type = typeof row.__type === "string" ? splitTypeName(row.__type).name : declaredType;
    // Room load keys store UnityEngine.GameObject under its short ES3 type name.
    const rowType = type === "GameObject" ? "UnityEngine.GameObject" : type;
    const schema = rowType ? readerSchemas.get(rowType) : undefined;
    const children = rowType ? readerChildFields.get(rowType) : undefined;
    const declaredFields = rowType ? declaredElementTypes.get(rowType) : undefined;
    // Ordinary action fields of this row type, from the reader graph in
    // native-element-types.ts. The table is the same one the room-target
    // collection walks, so a field that holds actions is a slot here as well.
    const actionFields = rowType ? eventActionFields.get(rowType) : undefined;
    // Lists this row type's own reader reads as List<BaseBuffOption> or
    // List<BattleSkillBaseOption>, keyed by parent type and field. The same field
    // name can carry two different bases on two different parents, so only the
    // parent type selects the rule.
    const nested = rowType ? nestedListSchemas.get(rowType) : undefined;
    // Lists this row type's own reader reads as List<BaseBuffCheck> or
    // List<BattleSkillBaseCheck>, keyed the same way.
    const nestedCheck = rowType ? nestedCheckListSchemas.get(rowType) : undefined;
    const extra = rowType && (build === "27439983" || hierarchy) ? additionalSlots.get(rowType) : undefined;
    for (const [key, child] of Object.entries(row)) {
      const field = extra?.get(key);
      if (hierarchy && rowType && child != null) {
        const entry = actionFields?.find(item => item[0] === key && item[3] === 1);
        const known = field ?? schema?.slots.find(item => item.field === key)
          ?? nested?.slots.find(item => item.field === key) ?? nestedCheck?.slots.find(item => item.field === key)
          ?? (entry && { field: key, base: "BaseOption" as const, read: entry[2] ? "list" as const : "single" as const });
        if (known) {
          let owner: string | undefined = rowType;
          const seen = new Set<string>();
          while (owner && !seen.has(owner) && !hierarchy.has("#" + owner + "." + key)) {
            seen.add(owner);
            owner = hierarchy.get(owner);
          }
          const actual = owner && hierarchy.get("#" + owner + "." + key);
          if (!actual || !fieldMatches(actual, known)) {
            onSlotIssue?.({ checked: false, message: "Could not verify the current field type of " + rowType + "." + key + "." }, path + "." + key);
            walk(child, path + "." + key);
            continue;
          }
        }
      }
      if (field) {
        const method = actionSlotReader(rowType!);
        const inspect = (item: unknown, location: string) => {
          const issue = slotElementIssue(item, field, method, build, hierarchy);
          if (issue) onSlotIssue?.(issue, location);
          walk(item, location);
        };
        const inspectList = (list: unknown, location: string) => {
          const shape = slotShapeIssue(list, field, method);
          if (shape) onSlotIssue?.(shape, location);
          if (Array.isArray(list)) list.forEach((item, i) => inspect(item, location + "[" + i + "]"));
        };
        const location = path + "." + key;
        if (field.shape === "single") inspect(child, location);
        else if (field.shape === "list") inspectList(child, location);
        else if (field.shape === "nested" && Array.isArray(child)) child.forEach((list, i) => inspectList(list, location + "[" + i + "]"));
        else if (field.shape === "dictionary" && object(child)) {
          for (const [id, list] of Object.entries(object(child)!)) inspectList(list, location + "." + id);
        }
        continue;
      }
      // Skip the entire subtree before either slot checks or the reference visitor can see it.
      if (schema ? !schema.fields.has(key) : children && !children.includes(key)) continue;
      const slot = schema?.slots.find((entry) => entry.field === key);
      if (slot) {
        // The list itself first, then each element the reader takes from it.
        const shape = slotShapeIssue(child, slot, schema!.method);
        if (shape) onSlotIssue?.(shape, path + "." + key);
        if (Array.isArray(child)) {
          child.forEach((element, i) => {
            const location = path + "." + key + "[" + i + "]";
            const issue = slotElementIssue(element, slot, schema!.method, build, hierarchy);
            if (issue) onSlotIssue?.(issue, location);
            walk(element, location);
          });
          continue;
        }
      }
      // A slot the generated reader of this type reads but readerSchemas does
      // not: its element base is the same GamePlayEvent.BaseOption, and the
      // declared types below lead the walk into the actions it holds. A field
      // that readerSchemas already checks is skipped so one element never
      // produces two reports.
      const action = actionFields?.find((entry) => entry[0] === key);
      const checkedBySchema = schema?.slots.some((entry) => entry.field === key && entry.base === "BaseOption");
      if (action?.[3] === 1 && !checkedBySchema) {
        const actionSlot: ElementSlot = { field: key, base: "BaseOption", read: action[2] ? "list" : "single" };
        const method = actionSlotReader(rowType!);
        const shape = slotShapeIssue(child, actionSlot, method);
        if (shape) onSlotIssue?.(shape, path + "." + key);
        if (action[2] && Array.isArray(child)) {
          child.forEach((element, i) => {
            const issue = slotElementIssue(element, actionSlot, method, build, hierarchy);
            if (issue) onSlotIssue?.(issue, path + "." + key + "[" + i + "]");
          });
        } else if (!action[2] && child && typeof child === "object" && !Array.isArray(child)) {
          const issue = slotElementIssue(child, actionSlot, method, build, hierarchy);
          if (issue) onSlotIssue?.(issue, path + "." + key);
        }
      }
      // A nested List<BaseBuffOption>/List<BattleSkillBaseOption> of a parent
      // type whose reader declares it. Its own reader supplies the method, so a
      // report names the reader of the parent that owns the list. A field a
      // readerSchemas row already checks is skipped so one element never produces
      // two reports.
      const nestedSlot = nested && !schema?.slots.some((entry) => entry.field === key)
        ? nested.slots.find((entry) => entry.field === key)
        : undefined;
      if (nestedSlot && nested) {
        const shape = slotShapeIssue(child, nestedSlot, nested.method);
        if (shape) onSlotIssue?.(shape, path + "." + key);
        if (Array.isArray(child)) {
          child.forEach((element, i) => {
            const issue = slotElementIssue(element, nestedSlot, nested.method, build, hierarchy);
            if (issue) onSlotIssue?.(issue, path + "." + key + "[" + i + "]");
          });
        }
      }
      // A nested List<BaseBuffCheck>/List<BattleSkillBaseCheck> of a parent type
      // whose reader declares it. Same rules and the same reason for keying by
      // parent type; the fields are distinct from the action lists above.
      const checkSlot = nestedCheck && !schema?.slots.some((entry) => entry.field === key)
        ? nestedCheck.slots.find((entry) => entry.field === key)
        : undefined;
      if (checkSlot && nestedCheck) {
        const shape = slotShapeIssue(child, checkSlot, nestedCheck.method);
        if (shape) onSlotIssue?.(shape, path + "." + key);
        if (Array.isArray(child)) {
          child.forEach((element, i) => {
            const issue = slotElementIssue(element, checkSlot, nestedCheck.method, build, hierarchy);
            if (issue) onSlotIssue?.(issue, path + "." + key + "[" + i + "]");
          });
        }
      }
      if (child && typeof child === "object") {
        // The action table names the declared type of the fields it reads, so a
        // row the editor wrote without __type still reaches its own reader.
        walk(child, path + "." + key, declaredFields?.[key] ?? action?.[1]);
      }
    }
  }
  // At the document root, ES3 stores the declared type on the load-key wrapper.
  // Only its value is an instance of that type.
  for (const [key, entry] of Object.entries(object(value) ?? {})) {
    const wrapper = object(entry);
    if (wrapper && Object.hasOwn(wrapper, "value")) {
      const type = typeof wrapper.__type === "string" ? splitTypeName(wrapper.__type).name : undefined;
      walk(wrapper.value, path + "." + key + ".value", type);
    } else {
      walk(entry, path + "." + key);
    }
  }
}

function dataRecord(es3?: Row) {
  return object(object(es3?.Data)?.value);
}

type Int32Failure = Extract<Es3Int32, { ok: false }>;

const int32Reasons = {
  quoted: "it is quoted, and ES3JSONReader.Read_int passes the quotation marks to int.Parse, which throws a FormatException",
  format: "it is not a decimal integer, and ES3JSONReader.Read_int passes it to int.Parse, which throws a FormatException",
  overflow: "it is outside the Int32 range -2147483648..2147483647, and ES3JSONReader.Read_int passes it to int.Parse, which throws an OverflowException",
} as const;

// Assembly-CSharp-firstpass, build 21475384: ES3JSONReader.Read_int calls
// int.Parse(GetValueString()), so a token int.Parse rejects makes ES3 throw while
// it reads the record. The field then holds no id at all, which is not a missing
// record in the lookup the game would have performed.
export function int32TokenError(location: string, issue: Int32Failure) {
  return location + ": the value " + JSON.stringify(issue.token) + " cannot be read as an Int32 because " + int32Reasons[issue.kind];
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
  readonly characterReferences: CharacterReference[] = [];
  readonly characterModels = new Map<string, ReturnType<typeof characterSources>>();
  readonly monsterSkillReferences: MonsterSkillReference[] = [];
  // Project battle-skill records by Data.value.Id, with the IsCover flag the
  // role loader tests.
  private monsterSkills = new Map<number, { file: string; cover: boolean }>();
  // Project battle-skill files this check could not parse. A wanted id may sit in
  // one of them, so an unresolved reference stays unverified.
  private monsterSkillUnreadable: string[] = [];
  // Project character records by file name, by their CharacterId, and by file
  // name when the load key could not be read.
  private characterFiles = new Map<string, string>();
  private characterIds = new Map<number, string>();
  private characterUnreadable = new Map<string, string>();
  private localForms: ModuleForms = { folders: new Map(), byKey: new Map() };
  private moduleDir = "Assets/Resources/Config/GameModules";
  private local = { Item: new Map<number, string>(), Magic: new Map<number, string>(), PartnerData: new Map<number, string>() };
  private opaque = new Set<string>();
  // Extra sentences for a reference diagnostic, keyed by the same source string.
  // A text-command check adds one when the source parameter it could not convert
  // belongs to the action this reference points at.
  private notes = new Map<string, string[]>();

  note(source: string, message: string) {
    const list = this.notes.get(source) ?? [];
    if (!list.includes(message)) list.push(message);
    this.notes.set(source, list);
  }

  private withNotes(source: string, message: string) {
    const notes = this.notes.get(source);
    return notes?.length ? message + " " + notes.join(" ") : message;
  }

  registerModuleDir(directory: string) {
    this.moduleDir = directory.replaceAll("\\", "/").replace(/\/+$/, "");
  }

  registerForm(form: Row | undefined, file: string) {
    this.addModuleForm(this.localForms, form, file, basename(dirname(file)));
  }

  private addModuleForm(source: ModuleForms, form: Row | undefined, file: string, folder: string) {
    const id = folder.toLowerCase();
    if (source.folders.has(id)) return;
    const record = object(form?.ModuleRecord);
    const config = object(record?.value);
    let endings: ModuleForm["endings"];
    if (!form || (record && !config)) {
      endings = "unreadable";
    } else if (!record) {
      endings = "absent";
    } else {
      const index: EndingIndex = new Map();
      for (const ending of rows(config?.EndingConfig)) {
        if (typeof ending.Key === "string" && !index.has(ending.Key)) index.set(ending.Key, file);
      }
      endings = index;
    }
    source.folders.set(id, { file, endings });
    for (const key of [object(object(form?.Module)?.value)?.ModuleKey, config?.ModuleKey]) {
      if (typeof key === "string" && key && !source.byKey.has(key)) source.byKey.set(key, folder);
    }
  }

  inspectTable(table: string, file: string, es3: Row | undefined, report: Findings, raw?: Es3FieldText) {
    // The built-in interlude corpus also uses a dedicated TextModule section.
    if (table === "TextModule" && es3 && !object(object(es3.TextModule)?.value) && !dataRecord(es3)) {
      report.errors.push(file + ": missing TextModule.value or Data.value for the interlude record.");
    }
    if (!dataTables.has(table)) return es3;
    if (!es3) {
      // A character file that cannot be parsed still answers the factory by its
      // file name; record it so the reference is reported unverified instead of
      // missing.
      if (table === "Charator") this.characterUnreadable.set(basename(file).replace(/\.txt$/i, ""), file);
      // A battle-skill file that cannot be parsed may still hold the wanted id.
      if (table === "MonsterBattleSkill") this.monsterSkillUnreadable.push(file);
      this.opaque.add(table);
      return;
    }
    const record = dataRecord(es3);
    if (table === "Charator") {
      const name = basename(file).replace(/\.txt$/i, "");
      if (!record) this.characterUnreadable.set(name, file);
      else {
        this.characterFiles.set(name, file);
        this.characterModels.set(file, characterSources(record));
        const id = record.CharacterId;
        if (typeof id === "number" && Number.isSafeInteger(id)) this.characterIds.set(id, file);
      }
      // LoadConfigData reads MonsterSkillList.Ids in both character-type
      // branches, so no character type skips this list.
      const skillList = object(record?.MonsterSkillList);
      const skillIds = this.int32Items(skillList?.Ids, file, "Data.value.MonsterSkillList.Ids", report, raw,
        "; RoleData.LoadConfigData cannot install this MonsterSkillList entry, so the character does not get this skill.");
      for (const item of skillIds ?? [])
        this.monsterSkillReferences.push({ table: "MonsterBattleSkill", ...item });
    }
    if (!record) {
      report.errors.push(file + ": missing required ES3 load key Data or its value object.");
      return;
    }
    if (table === "Magic" || table === "Item" || table === "PartnerData") {
      const id = recordId(table, record);
      if (id !== undefined) this.local[table].set(id, file);
    }
    if (table === "MonsterBattleSkill") {
      // The role loader matches Data.value.Id, not the file name. UGC is read
      // before BuildIn, so the first project record of an id is the one the
      // factory keeps.
      const id = record.Id;
      if (typeof id === "number" && Number.isSafeInteger(id) && !this.monsterSkills.has(id))
        this.monsterSkills.set(id, { file, cover: record.IsCover === true });
    }
    if (table === "Career") {
      const baseItems = this.int32Items(record.BaseItems, file, "Data.value.BaseItems", report, raw,
        "; the game cannot read this career record's BaseItems, so HallWorld.GenerateCareerItemsList cannot grant this starting item.");
      for (const item of baseItems ?? []) this.add("Item", item.id, item.source);
    }
    if (table === "PartnerData") {
      // PartnerLibraryData.Init reads EndingKeys[j] by its position in the list,
      // so the source keeps the original index: a null entry is skipped without
      // moving the entries that follow it.
      const endingKeys = record.EndingKeys;
      if (Array.isArray(endingKeys)) {
        endingKeys.forEach((entry, i) => {
          const row = object(entry);
          if (typeof row?.ModuleKey === "string" && typeof row.EndingKey === "string")
            this.partnerEndings.push({ source: file + ": Data.value.EndingKeys[" + i + "]", moduleKey: row.ModuleKey, endingKey: row.EndingKey });
        });
      }
    }
    return { Data: es3.Data };
  }

  private add(table: TargetTable, id: unknown, source: string) {
    if (typeof id === "number" && Number.isSafeInteger(id)) this.references.push({ table, id, source });
  }

  // ES3UserType_MOD_NameToIdList and ES3UserType_MOD_CareerData read each list
  // item as an Int32, so the raw token decides whether an id exists at all. An
  // unreadable token throws while the game reads that record, which is not the
  // missing record the lookup would report.
  private int32Items(
    ids: unknown,
    file: string,
    field: string,
    report: Findings,
    raw: Es3FieldText | undefined,
    effect: string,
  ): { id: number; source: string }[] | undefined {
    if (!Array.isArray(ids)) return undefined;
    const items: { id: number; source: string }[] = [];
    ids.forEach((id, i) => {
      const source = file + ": " + field + "[" + i + "]";
      const token = raw?.(ids, String(i));
      if (token === undefined) {
        // Without the original span, keep the previous parsed-number rule.
        if (typeof id === "number" && Number.isSafeInteger(id)) items.push({ id, source });
        return;
      }
      const spelling = readEs3Int32(token);
      if (!spelling.ok) {
        report.errors.push(int32TokenError(source, spelling) + effect);
        return;
      }
      items.push({ id: spelling.value, source });
    });
    return items;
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

  // MOD_Data_Npc.CreateComponent hands RoleConfigId to CreateInitNpc, which
  // installs an NpcRoleData and so reaches CharaFactory through
  // RoleData.LoadConfigData. A hero NPC transfers a teammate record and a partner
  // asks PartnerFactory, so neither uses this lookup.
  checkCharacter(source: string, id: number) {
    this.characterReferences.push({ source, table: "Charator", id });
  }

  private async resolveCharacters(assets: string | undefined, report: Findings, signal?: AbortSignal) {
    const pending = new Map<number, CharacterReference[]>();
    for (const ref of this.characterReferences) {
      const list = pending.get(ref.id) ?? [];
      list.push(ref);
      pending.set(ref.id, list);
    }
    if (!pending.size) return;
    const found = new Map<number, string>();
    const unreadableFile = new Map<number, string>();
    // GetConfig reads the file name, not the record's CharacterId, so the check
    // needs the file names of every source the player's install loads. The player
    // path registers BuildIn before any UGC folder (GetAllFactoryConfig runs
    // BuildIn first) and InternalFileLoad takes the first matching file name, so
    // the first source that has <id>.txt decides the answer; a later source cannot
    // replace it.
    let incomplete = !assets;
    const decided = (id: number) => found.has(id) || unreadableFile.has(id);
    const decide = (id: number, file: string, readable: boolean) => {
      if (decided(id)) return;
      if (readable) found.set(id, file);
      else unreadableFile.set(id, file);
    };
    const scan = async (dir: string) => {
      const files = new Map<string, string>();
      try {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
          signal?.throwIfAborted();
          if (entry.isFile() && /\.txt$/i.test(entry.name)) files.set(entry.name.replace(/\.txt$/i, ""), entry.name);
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
        // A folder that is not there has no such record; a denied read leaves the
        // source unchecked.
        if (code !== "ENOENT" && code !== "ENOTDIR") incomplete = true;
        return;
      }
      for (const id of pending.keys()) {
        if (decided(id)) continue;
        const name = files.get(String(id));
        if (!name) continue;
        const file = join(dir, name);
        let readable = false;
        try {
          const doc = parseEs3(await readFile(file, { encoding: "utf8", signal }));
          const record = dataRecord(doc);
          readable = Boolean(record);
          if (record) this.characterModels.set(file, characterSources(record));
        } catch (error) {
          if (signal?.aborted) throw error;
          const code = (error as NodeJS.ErrnoException).code ?? "";
          if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
        }
        decide(id, file, readable);
      }
    };
    const snapshot = assets ? undefined : candidateIndex();
    const scanSnapshot = (catalog: ReturnType<typeof candidateIndex>["base"]) => {
      for (const id of pending.keys()) {
        if (decided(id)) continue;
        const row = catalog.filename("Charator", String(id));
        if (!row) continue;
        const file = catalog.target(row.file);
        if (row.model) this.characterModels.set(file, { name: row.model.name || row.model.prefab, prefab: row.model.prefab });
        decide(id, file, true);
      }
    };
    if (assets) await scan(join(assets, "Game", "Charator"));
    if (snapshot) scanSnapshot(snapshot.base);
    // The project's records are UGC, so they answer after the installed game.
    for (const id of pending.keys()) {
      if (decided(id)) continue;
      const name = String(id);
      const unreadable = this.characterUnreadable.get(name);
      if (unreadable) { decide(id, unreadable, false); continue; }
      const file = this.characterFiles.get(name);
      if (file) decide(id, file, true);
    }
    if (snapshot) scanSnapshot(snapshot.MDJX);
    for (const root of assets && ![...pending.keys()].every(decided) ? shippedConfigs(assets).slice(1) : []) {
      if ([...pending.keys()].every(decided)) break;
      await scan(join(root, "Game", "Charator"));
    }
    for (const [id, refs] of pending) {
      const target = found.get(id);
      if (target) {
        for (const ref of refs) ref.target = target;
        continue;
      }
      const unreadable = unreadableFile.get(id);
      if (incomplete) {
        for (const ref of refs)
          unchecked(report, ref.source + ": could not verify character config " + id + " because the installed game's Game/Charator records could not be read.");
        continue;
      }
      if (unreadable) {
        for (const ref of refs)
          unchecked(report, ref.source + ": could not verify character config " + id + " because " + unreadable + " could not be read as a character record.");
        continue;
      }
      // A record whose CharacterId matches but whose file name does not still
      // answers the editor's preloaded list, so the diagnostic names it.
      const misplaced = this.characterIds.get(id);
      for (const ref of refs) {
        report.errors.push(
          ref.source + ": character config " + id + " has no Game/Charator/" + id + ".txt in this project, the installed game, or the bundled UGC and DLC projects, so CharaFactory.Find(" + id + ") returns null and RoleData.LoadConfigData cannot load the record." +
          (misplaced
            ? " " + misplaced + " has Data.value.CharacterId " + id + ", but BaseFactory.InternalFileLoad compares the file name; only the editor's preloaded list reads CharacterData.GetConfigName."
            : ""),
        );
      }
    }
  }

  // RoleData.LoadConfigData walks MonsterSkillList.Ids and installs the first
  // record whose Data.value.Id matches, unless that record's IsCover is true; a
  // missing record is skipped without a message. BaseFactory<BattleSkillTableData>
  // .All holds UGC before CloudStorage before BuildIn and keeps only the first
  // record of each GetConfigName (= Id), so the project's UGC record decides even
  // when the installed game has a record with the same id.
  private async resolveMonsterSkills(assets: string | undefined, report: Findings, signal?: AbortSignal) {
    if (!this.monsterSkillReferences.length) return;
    const pending = new Map<number, MonsterSkillReference[]>();
    for (const ref of this.monsterSkillReferences) {
      const list = pending.get(ref.id) ?? [];
      list.push(ref);
      pending.set(ref.id, list);
    }
    const found = new Map<number, { file: string; cover: boolean }>();
    const settle = (id: number, file: string, cover: boolean) => {
      if (!found.has(id)) found.set(id, { file, cover });
    };
    for (const id of pending.keys()) {
      const record = this.monsterSkills.get(id);
      if (record) settle(id, record.file, record.cover);
      else if (!assets) {
        const hit = candidateIndex().lookup("MonsterBattleSkill", id);
        if (hit) settle(id, hit.catalog.target(hit.row.file), !!hit.row.cover);
      }
    }
    // A folder that is not there has no such record; a denied read leaves that
    // source unchecked. A file that does not parse may hold the wanted id.
    const unreadable: string[] = [...this.monsterSkillUnreadable];
    let incomplete = !assets;
    for (const root of assets && found.size < pending.size ? buildInConfigs(assets) : []) {
      if (found.size === pending.size) break;
      const dir = join(root, "Game", "MonsterBattleSkill");
      let names: string[];
      try {
        names = (await readdir(dir, { withFileTypes: true }))
          .filter((entry) => entry.isFile() && /\.txt$/i.test(entry.name))
          .map((entry) => entry.name);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
        if (code !== "ENOENT" && code !== "ENOTDIR") incomplete = true;
        continue;
      }
      for (const name of names) {
        signal?.throwIfAborted();
        const file = join(dir, name);
        let doc: Row | undefined;
        try {
          doc = parseEs3(await readFile(file, { encoding: "utf8", signal }));
        } catch (error) {
          if (signal?.aborted) throw error;
          const code = (error as NodeJS.ErrnoException).code ?? "";
          if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
          unreadable.push(file);
          continue;
        }
        if (!doc) {
          unreadable.push(file);
          continue;
        }
        const record = dataRecord(doc);
        const id = record?.Id;
        if (record && typeof id === "number" && Number.isSafeInteger(id) && pending.has(id))
          settle(id, file, record.IsCover === true);
        if (found.size === pending.size) break;
      }
    }
    for (const [id, refs] of pending) {
      const record = found.get(id);
      if (record) {
        for (const ref of refs) ref.target = record.file;
        if (!record.cover) continue;
        // The id resolves, but the role loader rejects the record itself.
        for (const ref of refs)
          report.errors.push(
            ref.source + ": monster battle skill " + id + " resolves to " + record.file +
            ", whose Data.value.IsCover is true, so RoleData.LoadConfigData skips this MonsterSkillList entry and the character does not get the skill.",
          );
        continue;
      }
      if (incomplete) {
        for (const ref of refs)
          unchecked(report, ref.source + ": could not verify monster battle skill " + id + " because the installed game's Game/MonsterBattleSkill records could not be read.");
        continue;
      }
      if (unreadable.length) {
        for (const ref of refs)
          unchecked(report, ref.source + ": could not verify monster battle skill " + id + " because " + unreadable[0] + " could not be read as a battle skill record.");
        continue;
      }
      for (const ref of refs)
        report.errors.push(
          ref.source + ": monster battle skill " + id + " has no Game/MonsterBattleSkill record with Data.value.Id " + id +
          " in this project or the installed game, so ResManager.MonsterBattleSkillData.Find returns null and RoleData.LoadConfigData skips this MonsterSkillList entry; the character does not get the skill.",
        );
    }
  }

  async resolve(assets: string | undefined, report: Findings, getPinyin: () => Promise<PinyinTableState>, signal?: AbortSignal) {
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
      if (!assets) for (const id of ids) {
        const hit = candidateIndex().lookup(table, id);
        if (hit) found.set(id, hit.catalog.target(hit.row.file));
      }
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
          unchecked(report, this.withNotes(ref.source, diagnostic + " could not be verified against the project and installed game."));
        } else report.errors.push(this.withNotes(ref.source, diagnostic + " was not found in this project or the original Game/" + table + " records."));
      }
    }
    await this.resolvePartnerEndings(assets, report, getPinyin, signal);
    await this.resolveCharacters(assets, report, signal);
    await this.resolveMonsterSkills(assets, report, signal);
  }

  private moduleFormPath(source: ModuleSource, folder: string) {
    return source.dir ? join(source.dir, folder, "ModuleForm.txt") : this.moduleDir + "/" + folder + "/ModuleForm.txt";
  }

  private async readShippedForms(dir: string, wanted: Set<string>, signal?: AbortSignal) {
    const forms: ModuleForms = { folders: new Map(), byKey: new Map() };
    let complete = true;
    try {
      // Keep case-insensitive matching and never construct paths from an unchecked module key.
      const folders = (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isDirectory());
      const read = async (folder: string) => {
        signal?.throwIfAborted();
        const file = join(dir, folder, "ModuleForm.txt");
        let form: Row | undefined;
        try {
          form = parseEs3(await readFile(file, { encoding: "utf8", signal }));
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code ?? "";
          // A folder without ModuleForm.txt is not a module.
          if (code === "ENOENT" || code === "ENOTDIR") return;
          // A code means an I/O failure this walk cannot classify. A parse error
          // has no code, so the form is kept as unreadable.
          if (code && !["EACCES", "EPERM"].includes(code)) throw error;
        }
        this.addModuleForm(forms, form, file, folder);
      };
      for (const { name } of folders) {
        if (wanted.has(name.toLowerCase())) await read(name);
      }
      // Only a missing record needs the diagnostic search for a renamed folder.
      const missing = (source: ModuleForms, key: string) =>
        !source.folders.has(key) || source.folders.get(key)?.endings === "absent";
      if ([...wanted].some(key => missing(forms, key) && missing(this.localForms, key))) {
        for (const { name } of folders) {
          if (!wanted.has(name.toLowerCase())) await read(name);
        }
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
      // GetRecordSign asks ES3.FileExists whether a module form exists, and that
      // answers false for a path that is not there. A missing GameModules
      // directory therefore still answers every lookup: the game has no module
      // records. Only a read the process was denied leaves the game unchecked.
      if (code !== "ENOENT" && code !== "ENOTDIR") complete = false;
    }
    return { forms, complete };
  }

  private async resolvePartnerEndings(assets: string | undefined, report: Findings, getPinyin: () => Promise<PinyinTableState>, signal?: AbortSignal) {
    // PartnerLibraryData.Init reads each EndingKeys entry through
    // MODHelper.GetRecordSign(moduleKey), which checks the installed game first and
    // the current project second. Each check is FileExists plus KeyExists on
    // ModuleRecord, so a form without that key does not answer the lookup.
    if (!this.partnerEndings.length) return;
    const shippedDir = assets ? join(assets, "GameModules") : undefined;
    let complete = Boolean(shippedDir);
    const shipped: ModuleSource = { forms: { folders: new Map(), byKey: new Map() }, dir: shippedDir };
    const pinyin = this.partnerEndings.some(ref => editorTransliterates(ref.moduleKey)) ? await getPinyin() : undefined;
    const table = pinyin?.ok ? pinyin.first : undefined;
    const folderFor = (key: string) => !editorTransliterates(key) ? key : table && toPinYin(table, key);
    const wanted = new Set<string>();
    for (const ref of this.partnerEndings) {
      const folder = folderFor(ref.moduleKey);
      if (folder) wanted.add(folder.toLowerCase());
    }
    if (shippedDir && wanted.size) {
      const read = await this.readShippedForms(shippedDir, wanted, signal);
      shipped.forms = read.forms;
      complete = read.complete;
    }
    const project: ModuleSource = { forms: this.localForms, dir: undefined };
    for (const ref of this.partnerEndings) {
      // GetRecordSign builds the folder name with ToPinYin: the key itself, or the
      // pinyin of a key that starts with a CJK ideograph. Undefined means the
      // folder name is unknown: the game's converter has no entry for one of the
      // characters, or the local pinyin table is missing or does not match the
      // installed DLL. Either way the lookup stays unverified.
      const folderName = folderFor(ref.moduleKey);
      if (!assets) {
        const { base } = candidateIndex();
        const match = Object.entries(base.modules).find(([folder, m]) =>
          m.hasRecord && m.key === ref.moduleKey && m.endings.includes(ref.endingKey) &&
          (!folderName || folder.toLowerCase() === folderName.toLowerCase()));
        if (match) {
          ref.target = base.target("GameModules/" + match[0] + "/ModuleForm.txt");
          continue;
        }
      }
      const pair = JSON.stringify([ref.moduleKey, ref.endingKey]);
      const searched: string[] = [];
      let unreadable: string | undefined;
      let recordWithoutEnding: string | undefined;
      // A project form only answers the lookup after the installed game's own
      // form was read and had no ModuleRecord key. When the game could not be
      // read, this ending is a candidate, not a confirmed target.
      let unconfirmed: string | undefined;
      let recordedElsewhere: { folder: string; form: string } | undefined;
      for (const source of [shipped, project]) {
        if (folderName === undefined) break;
        const form = source.forms.folders.get(folderName.toLowerCase());
        if (!form) {
          searched.push(this.moduleFormPath(source, folderName));
          // A form that records this key under another folder cannot answer the
          // lookup: the game never reads that folder for this key.
          const recorded = source.forms.byKey.get(ref.moduleKey);
          const recordedForm = recorded && source.forms.folders.get(recorded.toLowerCase());
          if (recorded && recordedForm && recorded.toLowerCase() !== folderName.toLowerCase())
            recordedElsewhere ??= { folder: recorded, form: recordedForm.file };
          continue;
        }
        if (form.endings === "unreadable") {
          unreadable = form.file;
          break;
        }
        if (form.endings === "absent") {
          searched.push(form.file);
          continue;
        }
        const ending = form.endings.get(ref.endingKey);
        if (ending) {
          if (source === shipped || complete) ref.target = ending;
          else unconfirmed = ending;
          break;
        }
        recordWithoutEnding = form.file;
        break;
      }
      if (ref.target) continue;
      if (unconfirmed) {
        unchecked(report, ref.source + ": could not verify module and ending " + pair + " because the installed game's GameModules could not be read. The project has ending key " + JSON.stringify(ref.endingKey) + " in " + unconfirmed + ", but GetRecordSign reads the installed game first, so this ending stays unconfirmed.");
      } else if (unreadable) {
        unchecked(report, ref.source + ": could not verify module and ending " + pair + " because " + unreadable + " could not be read.");
      } else if (folderName === undefined && !table) {
        if (pinyin && !pinyin.ok) notePinyinUnavailable(report, pinyin, ref.source);
      } else if (!complete) {
        unchecked(report, ref.source + ": could not verify module and ending " + pair + " because the installed game's GameModules could not be read.");
      } else if (recordWithoutEnding) {
        report.errors.push(ref.source + ": no ending key " + JSON.stringify(ref.endingKey) + " in ModuleRecord.value.EndingConfig of " + recordWithoutEnding + " (module key " + JSON.stringify(ref.moduleKey) + "). PartnerLibraryData.Init keeps only this module record, so the experience is dropped.");
      } else if (recordedElsewhere) {
        report.errors.push(ref.source + ": module key " + JSON.stringify(ref.moduleKey) + " is recorded in " + recordedElsewhere.form + ", whose folder is " + JSON.stringify(recordedElsewhere.folder) + ", but GetRecordSign reads ToPinYin(moduleKey) = " + JSON.stringify(folderName) + ". " + searched.join(" or ") + " does not exist, so PartnerLibraryData.Init drops the experience.");
      } else if (folderName === undefined) {
        const character = table ? unconvertibleCharacter(table, ref.moduleKey) : undefined;
        const codePoint = character ? " (U+" + character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0") + ")" : "";
        unchecked(report, ref.source + ": could not verify module and ending " + pair + ". GetRecordSign builds the folder from ToPinYin(moduleKey), and the game's pinyin converter has no entry for " + JSON.stringify(character ?? ref.moduleKey) + codePoint + ", so the folder name cannot be computed.");
      } else {
        report.errors.push(ref.source + ": no module record for module key " + JSON.stringify(ref.moduleKey) + " in " + searched.join(" or ") + ". GetRecordSign reads the installed game and then the project, and neither has a ModuleRecord for this key, so the experience is dropped.");
      }
    }
  }
}

type Ending = { key: string; text: string; source: string; name: Row };
export class ModuleChecks {
  private endings: Ending[] = [];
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
          const where = source + ".taskList[" + i + "]";
          const kind = Number(task.TaskDataType ?? 0);
          // Run checks the keys of every task before it changes any saved
          // record, and Delete/Close require ChainKey alone: the editor hides
          // NodeKey for both, and an empty ChainKey ends the whole group early.
          // These two kinds match saved records, so a chain missing from the
          // current module's TaskChainConfigs is not an error.
          if (kind === 3 || kind === 4) {
            if (task.ChainKey === null || task.ChainKey === undefined || task.ChainKey === "")
              this.report.errors.push(where + ".ChainKey: " + JSON.stringify(task.ChainKey ?? null) +
                " is empty. SaveTaskChainOption.Run checks every task in the group before it runs any of them, so one Delete or Close task with an empty ChainKey ends the whole group early, and no task record in the group is changed. Delete and Close require ChainKey only; NodeKey and SubTaskDataNodeKey may be empty.");
            return;
          }
          // New/Complete/Change reference nodes.
          if (![0, 1, 2].includes(kind)) return;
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
    // Only the ordinary calculation modes reach HallWorld.AddModuleEnding.
    // The action changes None to Normal before opening the clear panel.
    const mode = action.ClearMode === undefined ? 0 : action.ClearMode;
    if (mode !== 0 && mode !== 1 && mode !== 3 && mode !== 4) return;
    const name = object(definition ? definition.Name : action.Localization_Name);
    if (!name) return;
    const lines = rows(object((definition ?? action).ClearText)?.Datas);
    const text = lines.length ? lines : (definition ? [] : [object(action.Localization_Des)]);
    // Shipped endings may split exactly the same prose across different dialogue pages.
    const prose = text.map(line => line?.InputText ?? "").join("").replace(/\s+/gu, "");
    this.endings.push({ key: String(key || name.InputText || ""), text: prose, source, name });
  }

  async checkEndingCollisions(loadLocalization: () => Promise<EndingLocalization>, unverifiedFiles: Set<string>) {
    if (this.endings.length < 2) return;
    const resolveTitle = await loadLocalization();
    const seen = new Map<string, Ending>();
    for (const current of this.endings) {
      const { titles, unverified } = resolveTitle(current.name);
      for (const file of unverified) unverifiedFiles.add(file);
      let collision: { title: string; source: string } | undefined;
      for (const [language, title] of titles) {
        const identity = JSON.stringify([language, title]);
        const previous = seen.get(identity);
        if (!previous) seen.set(identity, current);
        else if (previous.key !== current.key || previous.text !== current.text) {
          collision ??= { title, source: previous.source };
        }
      }
      if (collision) this.report.errors.push(current.source + ": distinct endings share the collection title " + JSON.stringify(collision.title) + " with " + collision.source + "; the lobby retains only one.");
    }
  }
}
