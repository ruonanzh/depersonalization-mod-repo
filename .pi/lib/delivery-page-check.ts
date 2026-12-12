import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isCatalogTextTable } from "./apply-catalog-text-fields";
import { parseEs3 } from "./es3";
import { itemEffectiveId } from "./item-id";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";

type DeliveryChange = { path: string; kind: "added" | "modified" | "deleted" };
export type DeliveryPageIssue = {
  kind: "summary-missing" | "editor-missing" | "entry-missing" | "entry-deleted";
  path: string;
  page?: string;
};
type Page = { fields: Set<string>; links: Set<string> };
type Editor = { inSummary: boolean; prefixes: string[]; formerNames: string[] };

const records = {
  Charator: { field: "npc", id: "CharacterId", inSummary: true },
  CharacterCreation: { field: "investigator", id: "Index", inSummary: true },
  PartnerData: { field: "partner", id: "PartnerId", inSummary: true },
  Item: { field: "item", id: "ItemId", inSummary: false },
  Career: { field: "career", id: "Id", inSummary: false },
  Magic: { field: "magic", id: "Id", inSummary: false },
  Trait: { field: "trait", id: "Id", inSummary: false },
  Buff: { field: "buff", id: "Id", inSummary: false },
};

function pageName(name: string) {
  return isSafeSegment(name) && /^[^/\\:?#%\x00-\x1f]+\.modpage\.html$/i.test(name);
}

function siblingLink(href: string) {
  try {
    const name = decodeURIComponent(href.replace(/^\.\//, ""));
    return pageName(name) ? name : undefined;
  } catch { return undefined; }
}

function decodeAttribute(value: string) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[0-9a-f]+);/gi, entity => {
    const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
    if (/^&#/i.test(entity)) {
      const number = Number(entity.slice(2, -1).replace(/^x/i, "0x"));
      if (Number.isInteger(number) && number >= 0 && number <= 0x10ffff) return String.fromCodePoint(number);
    }
    return named[entity.toLowerCase() as keyof typeof named] ?? entity;
  });
}

function inspectPage(source: string): Page {
  const page: Page = { fields: new Set(), links: new Set() };
  const tags = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:-]*)\b((?:[^"'>]|"[^"]*"|'[^']*')*)>/gi;
  let templateDepth = 0;
  for (let tag = tags.exec(source); tag; tag = tags.exec(source)) {
    const [, close, rawName, rawAttributes] = tag;
    const name = rawName?.toLowerCase();
    if (name === "template") { templateDepth = Math.max(0, templateDepth + (close ? -1 : 1)); continue; }
    if (!close && name && /^(script|style|textarea|title)$/.test(name)) {
      const end = new RegExp(`<\\/${name}\\s*>`, "gi");
      end.lastIndex = tags.lastIndex;
      tags.lastIndex = end.exec(source) ? end.lastIndex : source.length;
    }
    if (close || templateDepth || !name || !/^(a|input|select|textarea)$/.test(name)) continue;
    const attributes = new Map<string, string>();
    for (const [, key, double, single, unquoted] of rawAttributes.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const normalized = key.toLowerCase();
      if (!attributes.has(normalized)) attributes.set(normalized, decodeAttribute(double ?? single ?? unquoted ?? ""));
    }
    if (name === "a") {
      const href = siblingLink(attributes.get("href") ?? "");
      if (href) page.links.add(href);
    } else {
      const field = attributes.get("name");
      if (field && attributes.has("data-field-binding")) page.fields.add(field);
    }
  }
  return page;
}

async function readRegular(file: string, signal?: AbortSignal) {
  try {
    if ((await lstat(file)).isFile()) return await readFile(file, { encoding: "utf8", signal });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function editorFor(root: string, change: DeliveryChange, signal?: AbortSignal): Promise<Editor | undefined> {
  if (!change.path.split("/").every(isSafeSegment)) return;
  const [, folder, leaf] = /^GameModules\/([^/]+)\/(?:Room\/([^/]+)\.txt|ModuleForm\.txt)$/.exec(change.path) ?? [];
  if (folder) return leaf ? {
    inSummary: false, prefixes: [`textroom/${folder}/${leaf}/`, `map/${folder}/${leaf}/`],
    formerNames: [`room-${leaf}.modpage.html`, `room-${folder}-${leaf}.modpage.html`, `map-${leaf}.modpage.html`],
  } : {
    inSummary: false, prefixes: [`module/${folder}/`], formerNames: [`module-${folder}.modpage.html`],
  };
  const [, table, filename] = /^Game\/([^/]+)\/([^/]+)\.txt$/.exec(change.path) ?? [];
  if (!table) return;
  const known = Object.hasOwn(records, table) ? records[table as keyof typeof records] : undefined;
  const catalog = isCatalogTextTable(table);
  if (!known && !catalog) return;
  let id: unknown;
  if (change.kind === "deleted") {
    if (/^-?(?:0|[1-9]\d{0,9})$/.test(filename)) id = Number(filename);
  } else {
    const source = await readRegular(join(root, change.path), signal);
    const record = source ? object(object(parseEs3(source)?.Data)?.value) : undefined;
    id = table === "Item" ? itemEffectiveId(record) : record?.[known?.id ?? (table === "MythicalItem" ? "Index" : "Id")];
  }
  if (typeof id !== "number" || !Number.isInteger(id) || id < -2147483648 || id > 2147483647) return;
  if (!known) return { inSummary: false, prefixes: [`catalogtext/${table}/${id}/`], formerNames: [] };
  return { inSummary: known.inSummary, prefixes: [`${known.field}.${id}.`], formerNames: [`${known.field}-${id}.modpage.html`] };
}

function matches(page: Page, editor: Editor) {
  return [...page.fields].some(field => editor.prefixes.some(prefix => field.startsWith(prefix) && field.length > prefix.length));
}

export async function checkDeliveryPages(parent: string, changes: readonly DeliveryChange[], summary: string, signal?: AbortSignal): Promise<DeliveryPageIssue[]> {
  const root = join(parent, PROJECT_NAME, configDir);
  const owned: { change: DeliveryChange; editor: Editor }[] = [];
  for (const change of changes) {
    signal?.throwIfAborted();
    const editor = await editorFor(root, change, signal);
    if (editor) owned.push({ change, editor });
  }
  if (!owned.length) return [];

  const preview = join(parent, ".preview");
  const pages = new Map<string, Page>();
  let directory = false;
  try { directory = (await lstat(preview)).isDirectory(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  if (directory) {
    for (const entry of await readdir(preview, { withFileTypes: true })) {
      signal?.throwIfAborted();
      if (!entry.isFile() || !pageName(entry.name)) continue;
      const source = await readRegular(join(preview, entry.name), signal);
      if (source !== undefined) pages.set(entry.name, inspectPage(source));
    }
  }
  const home = pages.get(summary);
  if (!home) return [{ kind: "summary-missing", path: owned[0].change.path, page: summary }];

  const issues: DeliveryPageIssue[] = [];
  for (const {change, editor} of owned) {
    const path = change.path;
    const independent = [...pages].filter(([name, page]) => name !== summary && matches(page, editor)).map(([name]) => name);
    if (change.kind === "deleted") {
      if (matches(home, editor)) issues.push({ kind: "entry-deleted", path, page: summary });
      for (const name of home.links) {
        if (independent.includes(name) || (!pages.has(name) && editor.formerNames.includes(name)))
          issues.push({ kind: "entry-deleted", path, page: name });
      }
    } else if (editor.inSummary ? !matches(home, editor) : !independent.length) {
      issues.push({ kind: "editor-missing", path });
    } else if (!editor.inSummary && !independent.some(name => home.links.has(name))) {
      issues.push({ kind: "entry-missing", path, page: independent[0] });
    }
  }
  return issues;
}
