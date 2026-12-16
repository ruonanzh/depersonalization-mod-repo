import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import fieldControls from "../../editors/depersonalization_mod_page/field-controls.js";
import { isCatalogTextTable } from "./apply-catalog-text-fields";
import { deliveryFieldIndex, type DeliveryFieldOptions } from "./delivery-page-fields";
import { checkDeliveryRoomArt } from "./delivery-room-art";
import { parseEs3 } from "./es3";
import { itemEffectiveId } from "./item-id";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { object } from "./room-design";
import { isPrivateRoleModel, rolePortraitField } from "./role-model";

type DeliveryChange = { path: string; kind: "added" | "modified" | "deleted" };
export type DeliveryPageIssue = {
  kind: "summary-missing" | "summary-unclear" | "editor-missing" | "entry-missing" | "entry-deleted"
    | "broken-link" | "back-link-missing" | "binding-invalid" | "css-invalid"
    | "room-preview-missing" | "room-preview-mismatch" | "room-preview-unverified";
  path: string;
  page?: string;
};
type Page = {
  fields: Set<string>;
  delivery?: boolean;
  roleId?: string;
  privateKey?: string;
  badBindings: Set<string>;
  links: Set<string>;
  localLinks: Set<string>;
  styles: { text: string; line: number }[];
  roomPreview: { sources: string[]; unavailable: boolean; fallbackSources: string[] };
};
type Editor = { inSummary: boolean; prefixes: string[]; formerNames: string[]; modelName?: string };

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

function candidateLink(href: string) {
  const name = href.replace(/^\.\//, "");
  return /^asset-candidate-[a-f0-9]{64}\.png$/.test(name) ? name : undefined;
}

function expectedLocalLink(href: string) {
  if (!href || /^(?:#|https?:\/\/|\/\/|mailto:|tel:)/i.test(href)) return false;
  try { href = decodeURIComponent(href); } catch { /* The broken raw link still counts. */ }
  return /(?:\.modpage\.html|asset-candidate-[^/\\]+\.png)(?:$|[#?])/i.test(href);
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
  const page: Page = {
    fields: new Set(), badBindings: new Set(), links: new Set(), localLinks: new Set(), styles: [],
    roomPreview: { sources: [], unavailable: false, fallbackSources: [] },
  };
  const tags = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:-]*)\b((?:[^"'>]|"[^"]*"|'[^']*')*)>/gi;
  let templateDepth = 0;
  let hasLegacyView = false;
  for (let tag = tags.exec(source); tag; tag = tags.exec(source)) {
    const [, close, rawName, rawAttributes] = tag;
    const name = rawName?.toLowerCase();
    if (name === "template") { templateDepth = Math.max(0, templateDepth + (close ? -1 : 1)); continue; }
    let body: string | undefined;
    const bodyStart = tags.lastIndex;
    if (!close && name && /^(script|style|textarea|title)$/.test(name)) {
      const end = new RegExp(`<\\/${name}\\s*>`, "gi");
      end.lastIndex = bodyStart;
      const closing = end.exec(source);
      if (closing) body = source.slice(bodyStart, closing.index);
      tags.lastIndex = closing ? end.lastIndex : source.length;
    }
    if (close || templateDepth || !name ||
        !(/^(a|input|select|textarea|style|img|main)$/.test(name) || /\bdata-(?:field-binding|room-preview|role-copy-field|role-view)\b/i.test(rawAttributes))) continue;
    const attributes = new Map<string, string>();
    for (const [, key, double, single, unquoted] of rawAttributes.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const normalized = key.toLowerCase();
      if (!attributes.has(normalized)) attributes.set(normalized, decodeAttribute(double ?? single ?? unquoted ?? ""));
    }
    if (name === "a") {
      const href = attributes.get("href") ?? "";
      const sibling = siblingLink(href);
      if (sibling) page.links.add(sibling);
      if (sibling || expectedLocalLink(href)) page.localLinks.add(href);
    }
    if (name === "style" && (!attributes.get("type") || attributes.get("type") === "text/css")) {
      page.styles.push({ text: body ?? "{", line: (source.slice(0, bodyStart).match(/\n/g)?.length ?? 0) + 1 });
    }
    if (name === "main" && attributes.get("data-page-type") === "delivery") page.delivery = true;
    // Older multi-panel documents used a template for numbered private copies.
    const roleId = attributes.get("data-role-id");
    const copyField = attributes.get("data-role-copy-field");
    if (name === "main" && roleId !== undefined && !copyField) page.roleId = roleId;
    if (roleId && copyField === "roleModel.NPC_" + roleId + ".portrait") page.privateKey = "NPC_" + roleId;
    if (attributes.get("data-role-view")) hasLegacyView = true;
    const preview = attributes.get("data-room-preview");
    if (preview === "unavailable") page.roomPreview.unavailable = true;
    if (name === "img") {
      const src = attributes.get("src");
      if (preview === "text-room-background") page.roomPreview.sources.push(src ?? "");
      if (src && !preview && !attributes.has("data-asset-field") && page.roomPreview.fallbackSources.length < 2)
        page.roomPreview.fallbackSources.push(src);
    }
    if (attributes.has("data-field-binding")) {
      const field = attributes.get("name");
      const locator = attributes.get("id") ? "#" + attributes.get("id") : "<" + name + ">";
      const type = name === "select" ? (attributes.has("multiple") ? "select-multiple" : "select-one")
        : name === "input" ? (attributes.get("type") || "text").toLowerCase() : name;
      if (!field?.trim() || !fieldControls.isSupportedFieldControl(type, field) || attributes.has("disabled") || attributes.has("readonly"))
        page.badBindings.add(field?.trim() || locator);
      else if (page.fields.has(field)) page.badBindings.add(field);
      else page.fields.add(field);
    }
  }
  if (!hasLegacyView) delete page.privateKey;
  return page;
}

function cssProblem(styles: Page["styles"]) {
  if (!styles.some(({ text }) => text.trim())) return "missing embedded CSS";
  const rules = [];
  for (const { text, line } of styles) {
    const problem = (position: number, reason: string) =>
      `line ${line + (text.slice(0, position).match(/\n/g)?.length ?? 0)}: ${reason}`;
    // Skip complete strings, comments and escapes before counting braces. A
    // naked quote before :root can discard the rule without a browser error.
    const tokens = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|\\[\s\S]|\/\*|["'{}]/g;
    const blocks: number[] = [];
    let css = "";
    let from = 0;
    for (const token of text.matchAll(tokens)) {
      const value = token[0], index = token.index;
      if (value === '"' || value === "'") return problem(index, "unclosed string");
      if (value === "/*") return problem(index, "unclosed comment");
      if (value === "{") blocks.push(index);
      if (value === "}" && blocks.pop() === undefined) return problem(index, "unexpected closing brace");
      css += text.slice(from, index) + (value === "{" || value === "}" ? value : " ");
      from = index + value.length;
    }
    if (blocks.length) return problem(blocks[0], "unclosed rule");
    rules.push(css + text.slice(from));
  }
  const css = rules.join("\n");
  const declarations = [...css.matchAll(/(?:^|(?<=[{};]))([^{}]+)\{([^{}]*)\}/g)];
  const roots = declarations.filter(([, selectors]) => selectors.trim() === ":root").map(([, , values]) => values).join(";");
  const pageRules = declarations
    .filter(([, selectors]) => selectors.split(",").some(selector => /^(?::root|html|body|main)(?:\.[\w-]+)?$/.test(selector.trim())))
    .map(([, , declarations]) => declarations).join(";");
  if (!/(?:^|;)\s*background(?:-color)?\s*:\s*[^;\s]/.test(pageRules) ||
      !/(?:^|;)\s*color\s*:\s*[^;\s]/.test(pageRules)) return "missing page background or text color";
  for (const variable of ["--ground", "--text"]) {
    if (new RegExp(`var\\(\\s*${variable}\\s*\\)`).test(css) &&
        !new RegExp(`(?:^|;)\\s*${variable}\\s*:\\s*[^;\\s]`).test(roots))
      return `unresolved theme variable ${variable}`;
  }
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
  // One linked appearance editor may serve multiple NPCs. ModelName can differ
  // from the filename, so a deleted file alone does not identify a stale field.
  if (table === "RoleModel") {
    if (change.kind === "deleted") return;
    const source = await readRegular(join(root, change.path), signal);
    const name = source && object(object(parseEs3(source)?.Data)?.value)?.ModelName;
    if (typeof name !== "string" || !name || !name.isWellFormed()) return;
    return { inSummary: false, prefixes: [], formerNames: [], modelName: name };
  }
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
  if (editor.modelName) return page.fields.has(rolePortraitField(editor.modelName)) ||
    (page.privateKey && isPrivateRoleModel(editor.modelName, page.privateKey));
  return [...page.fields].some(field => editor.prefixes.some(prefix => field.startsWith(prefix) && field.length > prefix.length));
}

export async function checkDeliveryPages(
  parent: string,
  changes: readonly DeliveryChange[],
  summary: string,
  signal?: AbortSignal,
  options: DeliveryFieldOptions = {},
): Promise<DeliveryPageIssue[]> {
  const result = await inspectDelivery(parent, changes, summary, signal, options);
  return result?.issues ?? [];
}

export async function inspectDelivery(
  parent: string,
  changes: readonly DeliveryChange[],
  summary: string | undefined,
  signal?: AbortSignal,
  options: DeliveryFieldOptions = {},
): Promise<{ summary?: string; issues: DeliveryPageIssue[] } | undefined> {
  const root = join(parent, PROJECT_NAME, configDir);
  const owned: { change: DeliveryChange; editor: Editor }[] = [];
  for (const change of changes) {
    signal?.throwIfAborted();
    const editor = await editorFor(root, change, signal);
    if (editor) owned.push({ change, editor });
  }
  // A routine project check should not ask for pages for untouched or unsupported data.
  if (!summary && !owned.some(({ change }) => change.kind !== "deleted")) return;
  const preview = join(parent, ".preview");
  const pages = new Map<string, Page>();
  const files = new Set<string>();
  let directory = false;
  try { directory = (await lstat(preview)).isDirectory(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  if (directory) {
    for (const entry of await readdir(preview, { withFileTypes: true })) {
      signal?.throwIfAborted();
      if (!entry.isFile()) continue;
      files.add(entry.name);
      if (!pageName(entry.name)) continue;
      const source = await readRegular(join(preview, entry.name), signal);
      if (source !== undefined) pages.set(entry.name, inspectPage(source));
    }
  }
  if (!summary) {
    const marked = [...pages].filter(([, page]) => page.delivery);
    if (marked.length !== 1)
      return { issues: [{ kind: pages.size ? "summary-unclear" : "summary-missing", path: owned[0].change.path }] };
    summary = marked[0][0];
  }
  const home = pages.get(summary);
  if (!home) return { summary, issues: [{ kind: "summary-missing", path: owned[0]?.change.path ?? summary, page: summary }] };

  const issues: DeliveryPageIssue[] = [];
  const listedFields = deliveryFieldIndex(root, options, signal);
  // One page per NPC covers earlier private copies, but only with a current portrait binding.
  for (const page of pages.values()) {
    if (!page.roleId) continue;
    const portrait = [...page.fields].find(field => field.startsWith("roleModel."));
    if (portrait && !page.badBindings.has(portrait) && await listedFields.includes(portrait, page.roleId))
      page.privateKey = "NPC_" + page.roleId;
  }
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
  const stale = new Set(issues.filter(issue => issue.kind === "entry-deleted").map(issue => issue.page));
  const delivered = new Set([summary]);
  for (const [name, page] of pages) {
    signal?.throwIfAborted();
    if (name === summary || home.links.has(name) || !page.links.has(summary)) continue;
    if (issues.some(issue => issue.kind === "entry-missing" && issue.page === name)) continue;
    for (const field of page.fields) {
      if (page.badBindings.has(field)) continue;
      const path = await listedFields.owner(field);
      if (!path) continue;
      issues.push({ kind: "entry-missing", path, page: name });
      break;
    }
  }
  for (const name of delivered) {
    signal?.throwIfAborted();
    const page = pages.get(name)!;
    for (const href of page.localLinks) {
      const sibling = siblingLink(href);
      const candidate = candidateLink(href);
      if (sibling && pages.has(sibling)) delivered.add(sibling);
      else if (!(candidate && files.has(candidate)) && !(name === summary && sibling && stale.has(sibling)))
        issues.push({ kind: "broken-link", path: href, page: name });
    }
    if (name !== summary && !page.links.has(summary))
      issues.push({ kind: "back-link-missing", path: summary, page: name });
    for (const path of page.badBindings)
      issues.push({ kind: "binding-invalid", path, page: name });
    for (const field of page.fields) {
      if (!page.badBindings.has(field) && !await listedFields.includes(field, page.roleId))
        issues.push({ kind: "binding-invalid", path: field, page: name });
    }
    const css = cssProblem(page.styles);
    if (css) issues.push({ kind: "css-invalid", path: css, page: name });
    if (name === summary) continue;
    const rooms = new Set<string>();
    for (const field of page.fields) {
      const [, moduleKey, roomKey] = /^(?:textroom|map)\/([^/]+)\/([^/]+)\//.exec(field) ?? [];
      if (!moduleKey || !isSafeSegment(moduleKey) || !isSafeSegment(roomKey)) continue;
      const path = `GameModules/${moduleKey}/Room/${roomKey}.txt`;
      if (!options.configFiles || options.configFiles.has(path)) rooms.add(path);
    }
    for (const path of rooms) {
      const finding = await checkDeliveryRoomArt(parent, path, page.roomPreview, options.gameAssets, signal);
      if (finding) issues.push({ kind: `room-preview-${finding}`, path, page: name });
    }
  }
  return { summary, issues };
}
