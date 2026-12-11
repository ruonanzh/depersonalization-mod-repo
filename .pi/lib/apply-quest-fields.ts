import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type Slot = { field: string; text: string; slot: Row };
const fieldPattern = /^quest\/([^/]+)\/(?:(?:chain|category)\/[^/]+\/name|node\/[^/]+\/[^/]+\/(?:name|description|guide\/(?:0|[1-9]\d*))|clue\/[^/]+\/(?:name|description))$/u;
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(object).filter((row): row is Row => row !== undefined) : [];
const text = (value: unknown) => typeof value === "string" ? value : "";
const key = (value: unknown) => typeof value === "string" && value.isWellFormed() ? value : "";
const title = (value: unknown) => text(object(value)?.InputText);

export function isQuestField(field: unknown): boolean {
  return typeof field === "string" && field.startsWith("quest/");
}

function uniqueKeys(records: Row[], name: string) {
  const repeated = new Set<string>(), keys = new Set<string>();
  for (const record of records) {
    const value = key(record[name]);
    if (keys.has(value)) repeated.add(value);
    if (value) keys.add(value);
  }
  for (const value of repeated) keys.delete(value);
  return keys;
}

export function questDefinitions(form: Row, directory: string) {
  const module = object(object(form.Module)?.value);
  const record = object(object(form.ModuleRecord)?.value);
  const fields = new Map<string, Slot>();
  const prefix = `quest/${directory}`;
  function bind(field: string, value: unknown) {
    const slot = object(value);
    if (!slot || slot.SheetKey || slot.Characteristic || (slot.InputText != null && typeof slot.InputText !== "string")) return;
    const current = text(slot.InputText);
    fields.set(field, { field, text: current, slot });
    return { field, text: current };
  }

  const chains = rows(record?.TaskChainConfigs);
  const chainKeys = uniqueKeys(chains, "ChainKey");
  const tasks = chains.map(chain => {
    const chainKey = key(chain.ChainKey), ownsChain = chainKeys.has(chainKey);
    const binding = encodeURIComponent(chainKey);
    const name = ownsChain ? bind(`${prefix}/chain/${binding}/name`, chain.ChainName) : undefined;
    const nodes = rows(chain.Nodes), nodeKeys = uniqueKeys(nodes, "NodeKey");
    return { key: chainKey, name: title(chain.ChainName), fields: name ? [name] : [], nodes: nodes.map(node => {
      const nodeKey = key(node.NodeKey);
      const base = `${prefix}/node/${binding}/${encodeURIComponent(nodeKey)}`;
      const ownsNode = ownsChain && nodeKeys.has(nodeKey);
      const slots = ownsNode
        ? [bind(`${base}/name`, node.NodeName), bind(`${base}/description`, node.Description)].filter(Boolean) : [];
      const guides = (Array.isArray(node.GuideRooms) ? node.GuideRooms : []).flatMap((value, index) => {
        const guide = object(value);
        if (!guide) return [];
        const tip = ownsNode ? bind(`${base}/guide/${index}`, guide.Localization_Tip) : undefined;
        return [{ room: text(guide.RoomKey), text: title(guide.Localization_Tip), field: tip?.field }];
      });
      return { key: nodeKey, name: title(node.NodeName), description: title(node.Description),
        endpoint: node.IsEndpoint === true, next: Array.isArray(node.TargetNodeKeys)
          ? node.TargetNodeKeys.filter((item: unknown): item is string => typeof item === "string" && !!item) : [],
        guides, fields: slots };
    }) };
  });
  const categories = rows(record?.ChaptClueClassifies), categoryKeys = uniqueKeys(categories, "ClassifyKey");
  const categoriesWithFields = categories.map(category => {
    const id = key(category.ClassifyKey);
    const name = categoryKeys.has(id) ? bind(`${prefix}/category/${encodeURIComponent(id)}/name`, category.Name) : undefined;
    return { key: id, name: title(category.Name), fields: name ? [name] : [] };
  });
  const clues = rows(record?.ChaptClueConfigs), clueKeys = uniqueKeys(clues, "ClueKey");
  const cluesWithFields = clues.map(clue => {
    const clueKey = key(clue.ClueKey), base = `${prefix}/clue/${encodeURIComponent(clueKey)}`;
    const slots = clueKeys.has(clueKey)
      ? [bind(`${base}/name`, clue.Localization_Name), bind(`${base}/description`, clue.Localization_Des)].filter(Boolean) : [];
    return { key: clueKey, name: title(clue.Localization_Name), description: title(clue.Localization_Des),
      stage: text(clue.StageKey), link: text(clue.LinkKey), achievement: clue.IsAchievement === true, fields: slots };
  });
  return { module: text(module?.ModuleKey), tasks, clues: cluesWithFields, categories: categoriesWithFields, fields,
    records: rows(record?.ChaptRecordConfigs).map(row => text(row.RecordKey)).filter(Boolean) };
}

export async function planQuestFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[]) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 32)
    throw new Error("QUEST_FIELDS_INVALID: Provide between 1 and 32 quest edits.");
  const root = join(parent, PROJECT_NAME);
  const localization = localizedPageWorkbooks(root, paths, "quest");
  const bindings = new Map<string, ProfileFieldChange[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const [, directory] = typeof change?.field === "string" ? fieldPattern.exec(change.field) ?? [] : [];
    if (!directory || !isSafeSegment(directory) || seen.has(change.field) ||
        typeof change.expectedValue !== "string" || typeof change.newValue !== "string" || change.newValue.length > 32767 ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue))
      throw new Error("QUEST_FIELDS_INVALID: Use unique quest fields and valid text.");
    seen.add(change.field);
    if (!bindings.has(directory)) bindings.set(directory, []);
    bindings.get(directory)!.push(change);
  }
  const receipts: { field: string; after: string }[] = [];
  const writes: Write[] = [];
  for (const [directory, changes] of bindings) {
    const location = `${configDir}/GameModules/${directory}/ModuleForm.txt`;
    if (!paths.has(location)) throw new Error(`QUEST_MODULE_NOT_FOUND: ${location}.`);
    const file = join(root, location);
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true);
    const { fields } = questDefinitions(document.data, directory);
    const patches: { span: [number, number]; value: string }[] = [];
    for (const change of changes) {
      const field = fields.get(change.field);
      const span = field && document.ranges.get(field.slot);
      if (!field || !span) throw new Error(`QUEST_FIELD_NOT_FOUND: ${change.field}.`);
      if (field.text !== change.expectedValue)
        throw new Error(`QUEST_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(field.text)}.`);
      receipts.push({ field: change.field, after: change.newValue });
      if (field.text === change.newValue) continue;
      const workbook = `${configDir}/GameModules/Localization_Quest_${directory}.xlsx`;
      const key = await localization.add(workbook, change.field, field.text, change.newValue, field.slot.TarKey);
      const next = document.revise(field.slot, { InputText: change.newValue, TarKey: key });
      patches.push({ span, value: document.encode(next) });
    }
    if (!patches.length) continue;
    const output = patches.sort((a, b) => b.span[0] - a.span[0]).reduce((text, { span, value }) =>
      text.slice(0, span[0]) + value + text.slice(span[1]), source);
    const decoded = questDefinitions(es3Document(output).data, directory).fields;
    if (changes.some(change => decoded.get(change.field)?.text !== change.newValue))
      throw new Error("QUEST_FIELDS_INVALID: The edited quest text could not be read back.");
    writes.push({ file, previous, bytes: Buffer.from(output) });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}
