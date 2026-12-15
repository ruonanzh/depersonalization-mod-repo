/**
 * Depersonalization mod-page editor.
 *
 * Displays one generated page and collects comments, replacements, and control values.
 * Feedback is saved in the same HTML file under the `pi-page-feedback` script id.
 * The host bridge supplies the file, revision, theme, language, and write permission.
 */
const FEEDBACK_ID = "pi-page-feedback";
const PAGE_FEEDBACK_CONTROL = "piModPageFeedback";
const SCRIPT_RE = new RegExp(`<script[^>]*id="${FEEDBACK_ID}"[^>]*>[\\s\\S]*?</script>\\s*`, "i");
const BLOCK_RE = new RegExp(`<script[^>]*id="${FEEDBACK_ID}"[^>]*>([\\s\\S]*?)</script>`, "i");
const FIELD_BLOCK_RE = /<script\b[^>]*\bid="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/i;
const CONTROL_SELECTOR = "input[name], select[name], textarea[name]";
const ART_PROMPT_SELECTOR = "textarea[data-asset-prompt-for][name]";
const ART_SOURCE_PREFIX = "assetSource.";
const ART_PROMPT_PREFIX = "assetPrompt.";
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

const state = document.getElementById("state");
const count = document.getElementById("count");
const saveButton = document.getElementById("save");
const footerSendButton = document.getElementById("send-feedback");
const pageFeedbackNote = document.getElementById("page-feedback-note");
const previousAsset = document.getElementById("previous-asset");
const previousAssetLabel = document.getElementById("previous-asset-label");
const clearPreviousAsset = document.getElementById("clear-previous-asset");
const clearRequestKeys = new WeakMap();
const removeButton = document.getElementById("remove");
const reloadButton = document.getElementById("reload");
const page = document.getElementById("page");
const scroll = document.getElementById("scroll");
const toolbar = document.getElementById("toolbar");
const promptForm = document.getElementById("prompt");
const promptLabel = document.getElementById("promptLabel");
const promptText = document.getElementById("promptText");
const assetPreview = document.getElementById("asset-preview");
const assetPreviewImage = document.getElementById("asset-preview-image");

let pagePath = "";
let revision = null;
let source = "";
// Writes always target the file bound by the host. A linked room supplies the
// original controls; its filename travels with feedback in the bound file.
let shownSibling = "";
let shownRevision = null;
let shownContent = "";
let viewRequest = 0;
let assetPreviewRequest = 0;
let saving = false;
let baselineComments = "[]";
let writable = false;
let canApply = false;
let comments = [];
let baseline = {};
let pending = null;
let pendingReload = null;
let readRequestId = null;
let savedSinceLoad = false;
let feedbackToSend = null;
let sentFieldId = null;
let sentArtFeedback = "";
const boundFields = new Map();
const artPrompts = new Map();
const artPromptDrafts = new Map();
let selectedId = null;
let lastRange = null;
let seq = 0;
let statusKey = "loading";
let statusValues;
let savedAssetFields = {};
const waiting = new Map();

function post(message) {
  window.parent.postMessage(message, "*");
}

function request(type, payload) {
  const requestId = `r${++seq}`;
  return new Promise((resolve) => {
    waiting.set(requestId, resolve);
    post({ type, requestId, ...payload });
  });
}

function settle(requestId, value) {
  const resolve = waiting.get(requestId);
  if (resolve) {
    waiting.delete(requestId);
    resolve(value);
  }
}

function kindLabel(kind) {
  return kind === "comment" || kind === "delete" || kind === "replace" ? t(kind) : kind;
}

function renderStatus() {
  state.textContent = statusKey === "selected"
    ? t(statusKey, { ...statusValues, kind: kindLabel(statusValues.kind) })
    : t(statusKey, statusValues);
}

function say(key, values) {
  statusKey = key;
  statusValues = values;
  renderStatus();
}

function readFile() {
  readRequestId = `r${++seq}`;
  post({ type: "editor:readFile", requestId: readRequestId });
}

/** Reload from disk. Discard unsent comments by convention. */
function reloadFromDisk(reason) {
  pendingReload = reason;
  readFile();
}

reloadButton.addEventListener("click", () => reloadFromDisk("manual"));
clearPreviousAsset.addEventListener("click", () => clearAssetFeedback(clearPreviousAsset));

/* ---------- Read and write the file ---------- */

function readBlock(content) {
  const match = content.match(BLOCK_RE);
  if (!match) return { comments: [], controls: {} };
  try {
    const parsed = JSON.parse(match[1]);
    return {
      sourcePage: typeof parsed?.sourcePage === "string" ? parsed.sourcePage : "",
      comments: Array.isArray(parsed && parsed.comments) ? parsed.comments : [],
      controls:
        parsed && typeof parsed.controls === "object" && parsed.controls !== null ? parsed.controls : {},
    };
  } catch {
    return { comments: [], controls: {} };
  }
}

function feedbackForWrite(content) {
  const match = content.match(BLOCK_RE);
  if (!match) return { comments: [], controls: {} };
  // Unknown data must not be cleared or superseded by an image request.
  try {
    const data = JSON.parse(match[1]);
    if (data?.version !== 1 ||
        Object.keys(data).some(key => !["version", "sourcePage", "comments", "controls"].includes(key)) ||
        ("sourcePage" in data && typeof data.sourcePage !== "string") || !Array.isArray(data.comments) ||
        !data.controls || typeof data.controls !== "object" || Array.isArray(data.controls)) return null;
    return data;
  } catch {
    return null;
  }
}

function hasPendingFeedback(content) {
  const data = feedbackForWrite(content);
  return !data || data.comments.length > 0 || Object.keys(data.controls).length > 0;
}

function withBlock(content, nextComments, controls, sourcePage = "") {
  const cleaned = content.replace(SCRIPT_RE, "");
  if (nextComments.length === 0 && Object.keys(controls).length === 0) return cleaned;
  // Preserve literal markup in comments when the feedback is embedded in HTML.
  const payload = JSON.stringify({ version: 1, ...(sourcePage ? { sourcePage } : {}), comments: nextComments, controls }, null, 2).replace(/</g, "\\u003c");
  const block = `<script type="application/json" id="${FEEDBACK_ID}">\n${payload}\n</script>\n`;
  const bodyEnd = cleaned.toLowerCase().lastIndexOf("</body>");
  if (bodyEnd === -1) return `${cleaned.replace(/\s*$/, "\n")}${block}`;
  return `${cleaned.slice(0, bodyEnd)}${block}${cleaned.slice(bodyEnd)}`;
}

function readFieldEdits(content) {
  try {
    const block = JSON.parse(content.match(FIELD_BLOCK_RE)?.[1] ?? "null");
    if (block?.version === 1 && block.saved && typeof block.saved === "object") {
      // A regenerated card already reflects the project, even if the agent retained its old receipt.
      for (const field of Object.keys(block.saved)) {
        const revision = block.saved[field + ".roleRevision"];
        if (revision && (/^npc\.\d+\.model$/.test(field) || ROLE_PORTRAIT.test(field)) &&
            !content.includes(`data-role-revision="${revision}"`)) {
          delete block.saved[field];
          delete block.saved[field + ".roleRevision"];
        }
      }
      return block;
    }
  } catch {
    // Ignore malformed data in a generated page.
  }
  return { version: 1, saved: {} };
}

function withFieldEdits(content, block) {
  const payload = JSON.stringify(block, null, 2).replace(/</g, "\\u003c");
  const script = `<script type="application/json" id="pi-field-edits">\n${payload}\n</script>`;
  if (FIELD_BLOCK_RE.test(content)) return content.replace(FIELD_BLOCK_RE, () => script);
  const bodyEnd = content.toLowerCase().lastIndexOf("</body>");
  return bodyEnd < 0 ? content + script : content.slice(0, bodyEnd) + script + content.slice(bodyEnd);
}

/* ---------- Render the page ---------- */

function renderPage(content) {
  const doc = new DOMParser().parseFromString(content, "text/html");
  doc.querySelector(`#${FEEDBACK_ID}`)?.remove();
  doc.querySelectorAll("script").forEach((element) => element.remove());

  page.replaceChildren();
  doc.head.querySelectorAll("style").forEach((element) => page.append(element.cloneNode(true)));
  Array.from(doc.body.childNodes).forEach((node) => page.append(node.cloneNode(true)));
}

/* ---------- Form controls ---------- */

function siblingName(href) {
  if (!href) return "";
  try {
    const name = decodeURIComponent(href.replace(/^\.\//, ""));
    return /^[^/\\:?#%\x00-\x1f]+\.modpage\.html$/i.test(name) ? name : "";
  } catch {
    return "";
  }
}

async function showAssetPreview(name, label) {
  const ticket = ++assetPreviewRequest;
  const pageTicket = viewRequest;
  const result = await request("editor:readFile", { path: name });
  if (ticket !== assetPreviewRequest || pageTicket !== viewRequest) return;
  if (result?.type !== "editor:fileContent" || result.encoding !== "base64" || result.mime !== "image/png") {
    say("assetPreviewFailed");
    return;
  }
  const bytes = Uint8Array.from(atob(result.data), (byte) => byte.charCodeAt(0));
  assetPreviewImage.alt = label || name;
  assetPreviewImage.src = URL.createObjectURL(new Blob([bytes], { type: result.mime }));
  assetPreview.showModal();
}

document.getElementById("asset-preview-close").addEventListener("click", () => assetPreview.close());
assetPreview.addEventListener("close", () => {
  URL.revokeObjectURL(assetPreviewImage.src);
  assetPreviewImage.removeAttribute("src");
});
assetPreviewImage.addEventListener("error", () => {
  if (assetPreview.open) assetPreview.close();
  say("assetPreviewFailed");
});

function hasDraft() {
  return JSON.stringify(comments) !== baselineComments || !sameControls(readControls(), baseline) ||
    [...boundFields.values()].some(({ control, renderedValue }) => fieldValue(control) !== renderedValue);
}

async function showPage(name, status, readBound = false, retained = null) {
  const ticket = ++viewRequest;
  let content = source;
  page.inert = true;
  updateBar();
  if (name || readBound) {
    const result = await request("editor:readFile", name ? { path: name } : {});
    if (ticket !== viewRequest) return;
    if (result?.type !== "editor:fileContent") {
      page.inert = false;
      updateBar();
      sayError(READ_ERROR_TEXT, "readUnknown", result?.code ?? "READ_FAILED");
      return;
    }
    content = result.data;
    shownRevision = result.revision;
    if (!name) {
      revision = result.revision;
      source = content;
    }
  }
  page.inert = false;
  shownSibling = name;
  shownContent = content;
  const envelope = readBlock(source);
  const block = (envelope.sourcePage || "") === name ? envelope : name ? readBlock(content) : {};
  comments = block.comments || [];
  baselineComments = JSON.stringify(comments);
  selectedId = null;
  lastRange = null;
  hideToolbar();
  closePrompt();
  renderPage(content);
  const fieldEdits = readFieldEdits(content);
  const activeEdits = name ? readFieldEdits(source) : fieldEdits;
  const fieldRequest = (activeEdits.request?.sourcePage ?? "") === name ? activeEdits.request : undefined;
  if (name) {
    // The bound overview also records saves made while a linked page is open.
    for (const [field, value] of Object.entries(activeEdits.saved)) {
      if (isAssetField(field)) fieldEdits.saved[field] = value;
    }
  }
  mountRolePage({ ...fieldEdits.saved, ...activeEdits.saved });
  mountFieldButtons(fieldEdits, fieldRequest);
  mountAssetPrompts();
  applyControls(block.controls);
  for (const [controlName, value] of artPromptDrafts.get(name) ?? []) {
    const prompt = artPrompts.get(controlName);
    if (prompt) prompt.control.value = value;
  }
  baseline = readControls();
  if (retained) {
    comments = retained.comments;
    applyControls(retained.controls);
  }
  paintComments();
  scroll.scrollTop = 0;
  if (fieldRequest && activeEdits.result?.id === fieldRequest.id && activeEdits.result.status === "error") {
    say("fieldError", activeEdits.result);
  } else if (fieldRequest) {
    say("fieldPending");
  } else {
    say(status || (comments.length ? "previous" : "ready"));
  }
}

function isFieldControl(element, field) {
  return element.getAttribute("data-field-binding") !== null && isSupportedFieldControl(element.type, field);
}

function isAssetPromptControl(control, name) {
  return name.startsWith(ART_SOURCE_PREFIX) || name.startsWith(ART_PROMPT_PREFIX) ||
    control.type === "textarea" && control.getAttribute("data-asset-prompt-for") !== null;
}

function mountAssetPrompts() {
  artPrompts.clear();
  const controls = new Map();
  for (const control of page.querySelectorAll(ART_PROMPT_SELECTOR)) {
    const target = control.getAttribute("data-asset-prompt-for");
    const name = control.getAttribute("name");
    if (!target?.trim() || target !== target.trim() || name !== ART_PROMPT_PREFIX + target ||
        control.getAttribute("data-field-binding") !== null) continue;
    // Duplicate markers on one page would make the requested asset ambiguous.
    controls.set(name, controls.has(name) ? null : { control });
  }
  // Older pages can already have an explicit prompt for this asset.
  if (writable) for (const [field, { control: picker, button: save }] of boundFields) {
    const name = ART_PROMPT_PREFIX + field;
    if (controls.has(name) || !isAssetField(field) || field.endsWith(".model") ||
        picker.type !== "select-one" || picker.disabled || picker.getAttribute("readonly") !== null ||
        picker.closest?.("fieldset[disabled], [inert], [hidden]")) continue;
    const group = document.createElement("span");
    group.className = "asset-prompt-group";
    const control = document.createElement("textarea");
    control.id = "pi-asset-prompt-" + controls.size;
    control.setAttribute("name", name);
    control.setAttribute("data-asset-prompt-for", field);
    const label = document.createElement("label");
    label.htmlFor = control.id;
    label.textContent = t("assetPrompt");
    group.append(label, control);
    (save.closest(".field-save-group") ?? save).after(group);
    controls.set(name, { control, label });
  }
  for (const [name, prompt] of controls) {
    if (!prompt) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-generate-asset", name.slice(ART_PROMPT_PREFIX.length));
    button.textContent = t("generateAsset");
    button.addEventListener("click", () => submitAssetPrompt(name));
    prompt.control.after(button);
    artPrompts.set(name, { ...prompt, button });
    if (writable && !prompt.control.disabled && !prompt.control.readOnly) {
      mountImageSource(name.slice(ART_PROMPT_PREFIX.length), button, prompt.control);
    }
  }
  for (const image of page.querySelectorAll("img[data-asset-field]")) {
    const field = image.dataset.assetField;
    const picker = boundFields.get(field)?.control;
    const prompt = artPrompts.get(ART_PROMPT_PREFIX + field)?.control;
    if (picker?.type !== "select-one" || !prompt) continue;
    // Generated pages may nest the preview and picker in separate columns.
    // Only frame a shared container dedicated to this one asset.
    let panel = image.parentElement;
    while (panel && panel !== page && (!panel.contains(picker) || !panel.contains(prompt))) {
      panel = panel.parentElement;
    }
    if (!panel || panel === page || !panel.matches("div, section, figure, fieldset, article, li")) continue;
    const elements = panel.querySelectorAll("img, input, select, textarea");
    if (Array.from(elements).every(element => element === image || element === picker || element === prompt ||
        element === artPrompts.get(ART_SOURCE_PREFIX + field)?.control)) {
      panel.classList.add("asset-editor-panel");
    }
  }
}

function labelImageSource({ label, control, pick, button, hint, clear }) {
  clear.textContent = t("clearAsset");
  label.textContent = t("ownImage");
  control.placeholder = t("imageSource");
  pick.textContent = t("pickImage");
  button.textContent = t("replaceAsset");
  hint.textContent = t("replaceHint");
}

function mountImageSource(target, anchor, prompt) {
  const name = ART_SOURCE_PREFIX + target;
  const group = document.createElement("span");
  group.className = "asset-source-group";
  const label = document.createElement("label");
  const control = document.createElement("input");
  control.type = "text";
  control.autocomplete = "off";
  control.spellcheck = false;
  control.id = "pi-asset-source-" + artPrompts.size;
  control.setAttribute("name", name);
  label.htmlFor = control.id;
  const pick = document.createElement("button");
  const button = document.createElement("button");
  pick.type = button.type = "button";
  pick.setAttribute("data-pick-image", target);
  button.setAttribute("data-replace-asset", target);
  const hint = document.createElement("small");
  hint.id = control.id + "-hint";
  control.setAttribute("aria-describedby", hint.id);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.setAttribute("data-clear-asset", target);
  clear.addEventListener("click", () => clearAssetFeedback(clear));
  const entry = { label, control, pick, button, hint, prompt, clear };
  labelImageSource(entry);
  artPrompts.set(name, entry);
  pick.addEventListener("click", async () => {
    const result = await request("editor:pickImage");
    if (artPrompts.get(name) !== entry) return;
    if (result?.type !== "editor:imagePicked" || typeof result.path !== "string") { say("pickFailed"); return; }
    if (!result.path) return;
    control.value = result.path;
    rememberAssetPrompt(control);
    updateBar();
  });
  button.addEventListener("click", () => submitAssetPrompt(name));
  group.append(label, control, pick, button, hint, clear);
  anchor.after(group);
}

function rememberAssetPrompt(control) {
  const name = control.getAttribute("name");
  if (artPrompts.get(name)?.control !== control) return false;
  const drafts = artPromptDrafts.get(shownSibling) ?? new Map();
  drafts.set(name, control.value);
  artPromptDrafts.set(shownSibling, drafts);
  return true;
}

function fieldValue(control) {
  if (control.type !== "select-multiple") return mapValue(control, control.value);
  return `[${Array.from(control.selectedOptions, option => option.value).join(",")}]`;
}

function mapValue(control, value) {
  const field = control.getAttribute("name");
  const numberField = SHOP_FIELD.test(field) || TRAIT_FIELD.test(field) && field.endsWith(".duration");
  if (!numberField && (!MAP_FIELD.test(field) || field.endsWith("/description"))) return value;
  if (numberField || /\/[xy]$/.test(field)) {
    const number = Number(value);
    return value.trim() && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Math.fround(number)) ? String(number) : value;
  }
  try { return JSON.stringify(JSON.parse(value)); }
  catch { return value; }
}

function setFieldValue(control, value) {
  if (control.type !== "select-multiple") {
    const mapSelect = control.type === "select-one" && MAP_FIELD.test(control.getAttribute("name"));
    control.value = mapSelect ? Array.from(control.options).find(option => mapValue(control, option.value) === value)?.value ?? value : value;
    return;
  }
  try {
    const values = JSON.parse(value);
    if (!Array.isArray(values)) return;
    const selected = new Map();
    for (const entry of values) {
      const key = JSON.stringify(entry);
      selected.set(key, (selected.get(key) ?? 0) + 1);
    }
    for (const option of control.options) {
      try {
        const key = JSON.stringify(JSON.parse(option.value));
        const remaining = selected.get(key) ?? 0;
        option.selected = remaining > 0;
        if (option.selected) selected.set(key, remaining - 1);
      } catch {
        option.selected = false;
      }
    }
  } catch {
    // Retain the form selection if the saved value cannot be read.
  }
}

function mountFieldButtons(edits, fieldRequest) {
  boundFields.clear();
  savedAssetFields = {};
  for (const control of page.querySelectorAll(CONTROL_SELECTOR)) {
    const field = control.getAttribute("name");
    if (shownSibling && BOUND_FIELD.test(field)) continue;
    if (!isFieldControl(control, field) || boundFields.has(field)) continue;
    const expected = control.getAttribute("data-expected-value");
    if ((field.endsWith(".endings") || CAREER_FIELD.test(field) && field.endsWith(".baseItems")) && control.type === "select-one") {
      control.multiple = true;
      // A single select can auto-select the first option without a selected attribute.
      for (const option of control.options) option.selected = option.defaultSelected;
      if (expected !== null) setFieldValue(control, expected);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-save-field", field);
    labelSaveField(button);
    button.addEventListener("click", () => saveField(field));
    const label = control.closest?.("label");
    if (label) {
      const group = document.createElement("span");
      group.className = "field-save-group";
      label.after(group);
      group.append(label, button);
    } else {
      control.after(button);
    }
    const renderedValue = fieldValue(control);
    const expectedValue = expected === null ? renderedValue : mapValue(control, expected);
    boundFields.set(field, { control, button, expectedValue, renderedValue });
  }
  syncFieldValues(edits);
  const changes = fieldRequest?.changes;
  for (const change of Array.isArray(changes) ? changes : []) {
    const field = boundFields.get(change?.field);
    if (field && typeof change.newValue === "string") setFieldValue(field.control, change.newValue);
  }
  for (const item of boundFields.values()) refreshFieldSaveButton(item);
  refreshAssetPreviews();
}

function refreshFieldSaveButton({ button, control, renderedValue }) {
  button.setAttribute("data-field-dirty", String(fieldValue(control) !== renderedValue));
}

function syncFieldValues(edits) {
  savedAssetFields = { ...savedAssetFields, ...edits.saved };
  for (const [field, item] of boundFields) {
    const value = edits.saved[field];
    if (typeof value !== "string" || value === item.expectedValue) continue;
    const draft = fieldValue(item.control);
    const dirty = draft !== item.renderedValue;
    item.expectedValue = value;
    setFieldValue(item.control, value);
    item.renderedValue = fieldValue(item.control);
    if (dirty) setFieldValue(item.control, draft);
    refreshFieldSaveButton(item);
  }
  refreshMapPreview();
  for (const label of page.querySelectorAll("[data-room-text-label]")) {
    const field = label.dataset.roomTextLabel;
    const value = edits.saved[field];
    if (TEXT_ROOM_FIELD.test(field) && typeof value === "string") label.textContent = value;
  }
  for (const label of page.querySelectorAll("[data-quest-label]")) {
    const item = boundFields.get(label.dataset.questLabel);
    if (item) label.textContent = item.expectedValue;
  }
  for (const label of page.querySelectorAll("[data-module-label]")) {
    const item = boundFields.get(label.dataset.moduleLabel);
    if (item) label.textContent = item.expectedValue;
  }
  for (const label of page.querySelectorAll("[data-career-label]")) {
    const item = boundFields.get(label.dataset.careerLabel);
    if (item) label.textContent = item.expectedValue;
  }
  for (const label of page.querySelectorAll("[data-item-label]")) {
    const item = boundFields.get(label.dataset.itemLabel);
    if (item) label.textContent = item.expectedValue;
  }
  refreshAssetPreviews();
}

function isAssetField(field) {
  return ROLE_PORTRAIT.test(field) || (MODULE_FIELD.test(field) && field.endsWith("/cover")) ||
    (BOUND_FIELD.test(field) && /\.(?:portrait|model)$/.test(field)) ||
    ((ITEM_FIELD.test(field) || MAGIC_FIELD.test(field)) && field.endsWith(".icon"));
}

function setAssetPreview(image, url) {
  if (PNG_DATA_URL.test(url ?? "")) {
    image.setAttribute("src", url);
    image.hidden = false;
  } else {
    image.removeAttribute("src");
    image.hidden = true;
  }
}

function roleCopies(saved, field) {
  const prefix = field.replace(/\.model$/, ".copySource");
  const copies = new Map();
  for (const key of Object.keys(saved)) {
    if (key.startsWith(prefix + ".") && saved[key]) copies.set(key.slice(prefix.length + 1), saved[key]);
  }
  // Old pages record only the latest pair. Manual copies had no explicit target.
  const target = saved[field.replace(/\.model$/, ".copyTarget")] || "NPC_" + field.split(".")[1];
  if (saved[prefix] && !copies.has(target)) copies.set(target, saved[prefix]);
  return copies;
}

// Only mount controls for the model selected in the saved NPC record.
// Detached alternatives must never contribute prompts or submitted values.
function mountRolePage(saved) {
  for (const container of page.querySelectorAll("main[data-role-id]")) {
    const id = container.dataset?.roleId;
    if (!id) continue;
    const field = `npc.${id}.model`;
    const key = saved[field] ?? container.dataset.roleCurrent;
    const copies = roleCopies(saved, field);
    const panels = [...container.querySelectorAll("[data-role-view]")];
    let model = key;
    let panel = panels.find(el => el.dataset.roleView === model);
    while (!panel && copies.has(model)) {
      const from = copies.get(model);
      copies.delete(model);
      model = from;
      panel = panels.find(el => el.dataset.roleView === model);
    }
    for (const item of panels) if (item !== panel) item.remove();
    const missing = container.querySelector("[data-role-missing]");
    if (missing) missing.hidden = !!panel;
    if (!panel) continue;
    panel.hidden = false;
    const label = (selector, value) => {
      const node = panel.querySelector(selector);
      if (node) node.textContent = value;
    };
    // Game data stays read-only. Only the saved choice can create an NPC-specific copy.
    if (writable || key !== panel.dataset.roleView) {
      const template = panel.querySelector("template[data-role-readonly-picker]");
      const picker = template?.content.querySelector("select[data-role-picker]");
      if (picker) {
        template.replaceWith(picker);
        label("[data-role-origin]", "沿用游戏外观");
      }
      label("[data-role-readonly]", "保存头像时会自动为当前人物创建独立外观，保留原来的场内形象。");
      label("[data-role-warning]", "此外观由多人共用。保存头像时会自动为当前人物创建独立外观，其他人保持不变。");
    }
    if (key !== panel.dataset.roleView) {
      label("[data-role-origin]", "工程 · 独立外观");
      label("[data-role-code]", key);
      panel.querySelector("[data-role-readonly]")?.remove();
      const binding = "roleModel." + encodeURIComponent(key) + ".portrait";
      const select = panel.querySelector("select[data-role-picker]");
      if (select) select.name = binding;
      const preview = panel.querySelector("img[data-asset-field]");
      if (preview) preview.dataset.assetField = binding;
    }
    const control = panel.querySelector("select[data-role-picker]");
    // Older role pages omitted the empty choice or disabled it as a placeholder.
    if (control && writable) {
      const empty = Array.from(control.options).find(option => option.value === "");
      if (empty) empty.disabled = false;
      else {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "未配置";
        control.append(option);
      }
    }
    // Another NPC sharing this model can have a different set of suggested portraits.
    const chosen = control && saved[control.name];
    if (chosen && !Array.from(control.options).some(option => option.value === chosen)) {
      const doc = new DOMParser().parseFromString(source, "text/html");
      const savedImage = roleIconOptions(doc).get(chosen);
      if (savedImage) {
        const option = document.createElement("option");
        option.value = chosen;
        option.textContent = chosen;
        option.dataset.assetPreview = savedImage;
        control.append(option);
      }
    }
    let usage;
    try { usage = JSON.parse(container.dataset.roleUsage); } catch { continue; }
    if (!Array.isArray(usage?.users) || !Array.isArray(usage.rooms)) continue;
    const byId = new Map();
    const names = [];
    for (const user of usage.users) {
      if (!user) continue;
      const model = saved[`npc.${user.id}.model`] ?? user.model;
      byId.set(user.id, { ...user, original: user.model, model });
      if (model === key) names.push(saved[`npc.${user.id}.name`] ?? user.name);
    }
    const rooms = usage.rooms.filter(room => {
      if (!room || room.ref === null) return false;
      const owner = byId.get(room.id);
      return (room.ref && room.ref !== owner?.original ? room.ref : owner?.model) === key;
    });
    if (saved[`npc.${id}.name`]) label("[data-role-name]", saved[`npc.${id}.name`]);
    label("[data-role-users]", names.join("、") || "暂无");
    label("[data-role-rooms]", rooms.map(room => room.label).join("、") || "暂无");
    const warning = panel.querySelector("[data-role-warning]");
    if (warning) warning.hidden = (names.length < 2 && !rooms.some(room => String(room.id) !== id)) ||
      !!panel.querySelector("[data-role-readonly]");
  }
}

function roleIconOptions(root) {
  const icons = new Map();
  for (const template of root.querySelectorAll("template[data-role-icons]")) {
    for (const option of template.content?.querySelectorAll("option") ?? []) {
      if (PNG_DATA_URL.test(option.dataset.assetPreview ?? "")) icons.set(option.value, option.dataset.assetPreview);
    }
  }
  return icons;
}

function refreshRoleCards() {
  const icons = roleIconOptions(page);
  for (const card of page.querySelectorAll("[data-role-card]")) {
    const field = card.dataset?.roleCard;
    const item = boundFields.get(field);
    if (!item) continue;
    const select = item.control;
    const options = new Map(Array.from(select.options, option => [option.value, option]));
    const copies = roleCopies(savedAssetFields, field);
    for (const [target, from] of copies) {
      const original = options.get(from);
      if (!original) continue;
      let clone = options.get(target);
      // A regenerated page already contains the private model's own previews.
      if (clone?.dataset.rolePortrait && clone.dataset.rolePrivate === undefined) continue;
      if (!clone) {
        clone = document.createElement("option");
        clone.value = target;
        clone.textContent = target + "（独立外观）";
        clone.dataset.rolePrivate = "";
        select.append(clone);
        options.set(target, clone);
      }
      clone.hidden = clone.disabled = false;
      clone.dataset.assetPreview = original.dataset.assetPreview || "";
      clone.dataset.headPreview = original.dataset.headPreview || "";
      clone.dataset.rolePortrait = "roleModel." + encodeURIComponent(clone.value) + ".portrait";
      if (item.expectedValue === clone.value && item.renderedValue !== clone.value) {
        select.value = item.renderedValue = clone.value;
        refreshFieldSaveButton(item);
      }
    }
    const option = select.selectedOptions[0];
    const button = card.querySelector("[data-role-copy]");
    if (button) {
      const clone = select.querySelector("[data-role-private]");
      button.hidden = copies.size > 0;
      button.disabled = !writable || !clone || !option?.dataset.rolePortrait || item.expectedValue !== select.value;
      button.onclick = () => {
        if (saving || page.inert || button.disabled) return;
        select.value = clone.value;
        refreshFieldSaveButton(item);
        void saveField(field, true);
      };
    }
    const head = card.querySelector("img[data-role-head]");
    if (!head) continue;
    const portrait = savedAssetFields[option?.dataset.rolePortrait];
    const url = portrait === undefined ? option?.dataset.headPreview : icons.get(portrait);
    setAssetPreview(head, url);
  }
}

function refreshAssetPreviews() {
  refreshRoleCards();
  const readOnlyOptions = new Map(Array.from(page.querySelectorAll("template[data-asset-options]"), template =>
    [template.dataset.assetOptions, template.content.querySelectorAll("option[data-asset-preview]")]));
  for (const image of page.querySelectorAll("img[data-asset-field]")) {
    const field = image.dataset.assetField;
    if (!isAssetField(field)) continue;
    const control = boundFields.get(field)?.control;
    if (control?.type === "select-one") {
      const option = Array.from(control.options).find(candidate => candidate.value === control.value);
      setAssetPreview(image, option?.dataset.assetPreview);
      if (ROLE_PORTRAIT.test(field) && image.hidden && image.nextElementSibling?.tagName === "SPAN") {
        image.nextElementSibling.textContent = option?.value === "" ? "未配置" : "暂无预览";
      }
    } else if (typeof savedAssetFields[field] === "string") {
      const option = Array.from(readOnlyOptions.get(field) ?? []).find(candidate => candidate.value === savedAssetFields[field]);
      setAssetPreview(image, option?.dataset.assetPreview);
    }
  }
  for (const image of page.querySelectorAll("img[data-item-icon], img[data-magic-icon]")) {
    const magic = image.hasAttribute("data-magic-icon");
    const field = magic ? image.dataset.magicIcon : image.dataset.itemIcon;
    if (!(magic ? MAGIC_FIELD : ITEM_FIELD).test(field) || !field.endsWith(".icon")) continue;
    const item = boundFields.get(field);
    if (!item) continue;
    setAssetPreview(image, item.control.selectedOptions[0]?.dataset[magic ? "magicPreview" : "itemPreview"]);
  }
}

function refreshMapPreview() {
  for (const marker of page.querySelectorAll("[data-map-x][data-map-y]")) {
    const x = boundFields.get(marker.dataset.mapX), y = boundFields.get(marker.dataset.mapY);
    if (!x || !y) continue;
    const projection = marker.closest?.("[data-map-image-projection]")?.dataset.mapImageProjection;
    const position = projectMapPoint(Number(x.expectedValue), Number(y.expectedValue), parseMapImageProjection(projection));
    if (!position) continue;
    marker.dataset.mapOutside = String(!position.inside);
    marker.style.left = `${position.leftPercent}%`;
    marker.style.top = `${position.topPercent}%`;
  }
  for (const link of page.querySelectorAll("a[data-map-target]")) {
    const field = boundFields.get(link.dataset.mapTarget);
    if (!field) continue;
    const option = Array.from(field.control.options).find(candidate => mapValue(field.control, candidate.value) === field.expectedValue);
    const name = siblingName(option?.getAttribute("data-room-page"));
    link.hidden = !name;
    if (name) {
      link.setAttribute("href", name);
      link.textContent = option.textContent;
    } else link.removeAttribute("href");
  }
}

function staleSibling(result) {
  return result.revision !== shownRevision &&
    result.data.replace(FIELD_BLOCK_RE, "") !== shownContent.replace(FIELD_BLOCK_RE, "");
}

/** Read every named control so choices survive in the feedback block. */
function readControls() {
  const values = {};
  page.querySelectorAll(CONTROL_SELECTOR).forEach((element) => {
    const name = element.getAttribute("name");
    if (!name || name === PAGE_FEEDBACK_CONTROL || isAssetPromptControl(element, name) || isFieldControl(element, name)) return;
    if (element.type === "checkbox" || element.type === "radio") {
      if (element.checked) values[name] = element.value || "on";
      else if (!(name in values)) values[name] = "";
      return;
    }
    values[name] = element.value;
  });
  if (pageFeedbackNote.value.trim()) values[PAGE_FEEDBACK_CONTROL] = pageFeedbackNote.value;
  return values;
}

function applyControls(values) {
  const note = values?.[PAGE_FEEDBACK_CONTROL];
  pageFeedbackNote.value = typeof note === "string" ? note : "";
  if (!values) return;
  page.querySelectorAll(CONTROL_SELECTOR).forEach((element) => {
    const name = element.getAttribute("name");
    if (!name || name === PAGE_FEEDBACK_CONTROL || isFieldControl(element, name) || !(name in values)) return;
    const saved = values[name];
    if (element.type === "checkbox" || element.type === "radio") {
      element.checked = saved !== "" && saved === (element.value || "on");
      return;
    }
    element.value = saved;
  });
}

function sameControls(left, right) {
  const names = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const name of names) if ((left[name] ?? "") !== (right[name] ?? "")) return false;
  return true;
}

/* ---------- Comments ---------- */

/** Join page text nodes so each quote can be located. */
function textIndex() {
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let text = "";
  let node = walker.nextNode();
  while (node) {
    nodes.push({ node, from: text.length });
    text += node.nodeValue;
    node = walker.nextNode();
  }
  return { nodes, text };
}

/** Find the start of the requested quote occurrence. */
function findQuoteStart(quote, occurrence) {
  const { text } = textIndex();
  let at = -1;
  let seen = 0;
  for (;;) {
    at = text.indexOf(quote, at + 1);
    if (at === -1) return null;
    if (seen === occurrence) return at;
    seen += 1;
  }
}

/** Table structure elements cannot contain comment marks. */
const TABLE_STRUCTURE = new Set(["TABLE", "TBODY", "THEAD", "TFOOT", "TR", "COLGROUP", "CAPTION"]);

/** Split a global range across text nodes without changing surrounding tags. */
function segmentsFor(start, length) {
  const { nodes } = textIndex();
  const end = start + length;
  const out = [];
  for (const { node, from } of nodes) {
    const nodeEnd = from + node.nodeValue.length;
    if (nodeEnd <= start || from >= end) continue;
    const slice = node.nodeValue.slice(Math.max(0, start - from), Math.min(node.nodeValue.length, end - from));
    // Skip whitespace so highlighting does not change layout.
    if (!slice.trim()) continue;
    // Do not insert marks into table structure.
    if (TABLE_STRUCTURE.has(node.parentNode?.tagName)) continue;
    out.push({
      node,
      start: Math.max(0, start - from),
      end: Math.min(node.nodeValue.length, end - from),
    });
  }
  return out;
}

/** Highlight a comment one text segment at a time. */
function wrapQuote(quote, comment, occurrence) {
  if (!quote) return false;
  const start = findQuoteStart(quote, occurrence ?? 0);
  if (start === null) return false;
  segmentsFor(start, quote.length).forEach(({ node, start: from, end: to }) => {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const element = document.createElement("mark");
    element.dataset.comment = comment.id;
    element.dataset.kind = comment.kind;
    element.title = comment.text || kindLabel(comment.kind);
    range.surroundContents(element);
  });
  return true;
}

/** Return the global text offset for repeated-quote tracking. */
function globalOffset(node, offset) {
  const { nodes, text } = textIndex();
  for (const entry of nodes) {
    if (entry.node === node) return entry.from + offset;
  }
  return Math.min(offset, text.length);
}

function paintComments() {
  page.querySelectorAll("mark[data-comment]").forEach((element) => {
    const parent = element.parentNode;
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    parent.removeChild(element);
    parent.normalize();
  });
  comments.forEach((comment) => wrapQuote(comment.quote, comment, comment.occurrence ?? 0));
  updateBar();
}

function renderCount() {
  const total = comments.length;
  count.textContent = total === 0 ? "" : t(total === 1 ? "annotation" : "annotations", {
    count: new Intl.NumberFormat(document.documentElement.lang).format(total),
  });
}

function bindAssetClear(button, pending) {
  button.hidden = !pending;
  button.disabled = saveButton.disabled;
  clearRequestKeys.set(button, pending?.key);
}

function updateBar() {
  renderCount();
  // Keep the button enabled for empty feedback unless the file is read-only.
  saveButton.disabled = !writable || saving || page.inert;
  footerSendButton.disabled = saveButton.disabled;
  pageFeedbackNote.readOnly = saveButton.disabled;
  for (const { button } of boundFields.values()) button.disabled = saveButton.disabled;
  const pendingArt = pendingAssetFeedback();
  const localClear = pendingArt?.page === shownSibling && artPrompts.get(ART_SOURCE_PREFIX + pendingArt.target)?.clear;
  // Switching models can remove the only control for a request stored on the entry page.
  const previous = writable && !localClear && pendingArt;
  previousAsset.hidden = !previous;
  bindAssetClear(clearPreviousAsset, previous);
  previousAssetLabel.textContent = previous
    ? [t(previous.action), previous.page.replace(/\.modpage\.html$/i, ""), previous.target].filter(Boolean).join(" · ")
    : "";
  for (const [name, { control, button, pick, clear }] of artPrompts) {
    if (clear) bindAssetClear(clear, clear === localClear && pendingArt);
    if (pick) pick.disabled = control.readOnly = saveButton.disabled;
    button.disabled = saveButton.disabled || !control.value.trim() ||
      pendingArt?.key === sentArtFeedback && sentArtFeedback === artFeedbackKey(name, control.value);
  }
  removeButton.hidden = selectedId === null;
}

const SEND_ERROR_TEXT = {
  AGENT_BUSY: "sendBusy",
  NO_SESSION: "sendNoSession",
  NOT_ALLOWED: "sendNotAllowed",
  SEND_FAILED: "sendFailed",
};

const SAVE_ERROR_TEXT = {
  READ_ONLY: "readOnly",
  WRITE_DENIED: "writeDenied",
  CONFLICT: "conflict",
  TOO_LARGE: "tooLargeToSave",
};

const READ_ERROR_TEXT = {
  SCOPE_DENIED: "readDenied",
  READ_FAILED: "readFailed",
  TOO_LARGE: "tooLargeToRead",
};

function sayError(labels, fallback, code) {
  say(Object.hasOwn(labels, code) ? labels[code] : fallback, { code });
}

/** Identify which occurrence of a repeated quote was selected. */
function occurrenceFor(range) {
  const quote = range.toString();
  if (!quote) return 0;
  if (typeof range.startContainer.nodeValue !== "string") return 0;
  const start = globalOffset(range.startContainer, range.startOffset);
  const { text } = textIndex();
  let seen = 0;
  let at = text.indexOf(quote);
  while (at !== -1 && at < start) {
    seen += 1;
    at = text.indexOf(quote, at + 1);
  }
  return seen;
}

function addComment(kind, quote, text, occurrence) {
  comments.push({
    id: `c${Date.now().toString(36)}${comments.length}`,
    kind,
    quote,
    text: text || "",
    ...(occurrence ? { occurrence } : {}),
  });
  paintComments();
  say("added");
}

function closePrompt() {
  pending = null;
  lastRange = null;
  promptForm.hidden = true;
}

document.getElementById("promptCancel").addEventListener("click", closePrompt);

// Close the prompt after an outside click.
document.addEventListener("mousedown", (event) => {
  if (promptForm.hidden) return;
  if (promptForm.contains(event.target)) return;
  closePrompt();
});

// Close on focus changes within the editor, but preserve the draft while
// the host has focus (for example, while changing the app language).
promptForm.addEventListener("focusout", (event) => {
  if (!event.relatedTarget || promptForm.contains(event.relatedTarget)) return;
  if (document.activeElement && promptForm.contains(document.activeElement)) return;
  closePrompt();
});

function commitPrompt() {
  if (!pending) return;
  const text = pending.kind === "replace" ? promptText.value : promptText.value.trim();
  addComment(pending.kind, pending.quote, text, pending.occurrence);
  closePrompt();
  window.getSelection()?.removeAllRanges();
}

// Avoid a form because the editor sandbox blocks form submission.
document.getElementById("promptAdd").addEventListener("click", commitPrompt);

promptText.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter" && (pending?.kind !== "replace" || event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    commitPrompt();
  }
  if (event.key === "Escape") closePrompt();
});

/* ---------- Selection toolbar ---------- */

function hideToolbar() {
  toolbar.hidden = true;
}

function currentRange() {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (!range.collapsed && page.contains(range.commonAncestorContainer)) {
      lastRange = range.cloneRange();
      return range;
    }
  }
  return null;
}

function showToolbar() {
  const range = currentRange();
  if (!range) {
    hideToolbar();
    return;
  }
  // Position relative to the scrolling container.
  const box = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
  const frame = typeof scroll.getBoundingClientRect === "function" ? scroll.getBoundingClientRect() : null;
  toolbar.hidden = false;
  if (!box || !frame) return; // Show without positioning when geometry is unavailable.
  const width = toolbar.offsetWidth || 200;
  const left = box.left - frame.left + scroll.scrollLeft;
  const top = box.bottom - frame.top + scroll.scrollTop + 6;
  toolbar.style.left = `${Math.max(8, Math.min(left, scroll.clientWidth - width - 8))}px`;
  toolbar.style.top = `${Math.max(8, top)}px`;
}

function askForText(kind) {
  // Use the saved range because the button click clears the selection.
  if (!lastRange) return;
  pending = { kind, quote: lastRange.toString(), occurrence: occurrenceFor(lastRange) };
  if (!pending.quote) return;
  renderPromptLabel();
  promptText.value = "";
  promptForm.hidden = false;
  promptText.focus();
  hideToolbar();
}

function renderPromptLabel() {
  promptLabel.textContent = t(pending?.kind === "replace" ? "replacementText" : "commentText");
}

toolbar.addEventListener("mousedown", (event) => {
  // Preserve the text selection.
  event.preventDefault();
});

toolbar.addEventListener("click", (event) => {
  const kind = event.target.dataset?.kind;
  if (!kind) return;
  if (kind === "delete") {
    if (!lastRange) return;
    const quote = lastRange.toString();
    if (!quote) return;
    addComment("delete", quote, "", occurrenceFor(lastRange));
    lastRange = null;
    window.getSelection()?.removeAllRanges();
    hideToolbar();
    return;
  }
  askForText(kind);
});

document.addEventListener("selectionchange", () => {
  if (!promptForm.hidden) return;
  showToolbar();
});

function refreshEditedField(control) {
  const item = boundFields.get(control.getAttribute("name"));
  if (item?.control === control) refreshFieldSaveButton(item);
}

page.addEventListener("input", (event) => {
  if (rememberAssetPrompt(event.target)) updateBar();
  else refreshEditedField(event.target);
});

page.addEventListener("change", (event) => {
  if (rememberAssetPrompt(event.target)) { updateBar(); return; }
  refreshEditedField(event.target);
  if (isAssetField(event.target.getAttribute("name"))) refreshAssetPreviews();
  updateBar();
  if (isFieldControl(event.target, event.target.getAttribute("name"))) return;
  if (comments.length === 0) say("changedControl");
});

page.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href]");
  const href = link?.getAttribute("href");
  if (/^(?:\.\/)?asset-candidate-[a-f0-9]{64}\.png$/.test(href ?? "")) {
    event.preventDefault();
    void showAssetPreview(href.replace(/^\.\//, ""), link.textContent?.trim());
    return;
  }
  const name = siblingName(href);
  if (name) {
    event.preventDefault();
    if (saving) return;
    if (hasDraft()) { say("pendingEdits"); return; }
    const boundName = pagePath.split(/[\\/]/).pop();
    void showPage(name === boundName ? "" : name, "", name === boundName);
    return;
  }
  const mark = event.target.closest?.("mark[data-comment]");
  selectedId = mark ? mark.dataset.comment : null;
  if (selectedId) {
    const found = comments.find((item) => item.id === selectedId);
    if (found) say("selected", { kind: found.kind, text: found.text || found.quote });
  }
  updateBar();
});

removeButton.addEventListener("click", () => {
  comments = comments.filter((item) => item.id !== selectedId);
  selectedId = null;
  paintComments();
  say("removed");
});

/* ---------- Save ---------- */

function relativePagePath() {
  return /(?:^|\/)(your_mods\/(?!\.{1,2}\/)[^/\r\n]+\/\.preview\/[^/\r\n]+\.modpage\.html)$/i.exec(pagePath.replace(/\\/g, "/"))?.[1];
}

async function saveField(field, copyModel = false) {
  if (saving || !writable || page.inert) return;
  const relativePath = relativePagePath();
  if (!relativePath) { say("writeDenied"); return; }
  const item = boundFields.get(field);
  const edits = readFieldEdits(source);
  const pending = edits.request && edits.result?.id !== edits.request.id ? edits.request : null;
  const change = { field, expectedValue: item.expectedValue, newValue: fieldValue(item.control) };
  const roleRevision = item.control.closest?.("[data-role-revision]")?.dataset?.roleRevision;
  if (roleRevision) change.roleRevision = roleRevision;
  if (ROLE_PORTRAIT.test(field)) {
    const owner = item.control.closest?.("main[data-role-id]");
    if (owner) {
      if (!/^\d+$/.test(owner.dataset.roleId)) { say("writeDenied"); return; }
      change.characterId = Number(owner.dataset.roleId);
      const art = pendingAssetFeedback();
      if (art?.page === shownSibling && art.target === field) { say("assetFeedbackPending"); return; }
    }
  }
  if (copyModel || item.control.selectedOptions?.[0]?.matches?.("[data-role-private][hidden]")) change.copyModel = true;
  if (pending && (pending.id === sentFieldId || (pending.sourcePage ?? "") !== shownSibling || pending.changes?.[0]?.field !== field ||
      pending.changes[0].newValue !== change.newValue)) {
    say("fieldPending");
    return;
  }
  const recovering = edits.result?.status === "error" && edits.result.id === edits.request?.id &&
    (edits.request?.sourcePage ?? "") === shownSibling && edits.request?.changes?.[0]?.field === field;
  if (!pending && !recovering && change.newValue === item.renderedValue) { say("fieldUnchanged"); return; }
  const fieldRequest = pending ?? { id: crypto.randomUUID(), ...(shownSibling ? { sourcePage: shownSibling } : {}), changes: [change] };
  saving = true;
  updateBar();
  try {
    if (!pending) {
      if (shownSibling) {
        const current = await request("editor:readFile", { path: shownSibling });
        if (current?.type !== "editor:fileContent") {
          sayError(READ_ERROR_TEXT, "readUnknown", current?.code ?? "READ_FAILED");
          return;
        }
        if (staleSibling(current)) { say("conflict"); return; }
      }
      const next = withFieldEdits(source, { version: 1, saved: edits.saved, request: fieldRequest });
      const result = await request("editor:save", { data: next, baseRevision: revision });
      if (result?.type !== "editor:saved") {
        sayError(SAVE_ERROR_TEXT, "saveUnknown", result?.code ?? "SAVE_FAILED");
        return;
      }
      revision = result.revision;
      source = next;
      if (feedbackToSend !== null) feedbackToSend = next;
    }
    say("fieldPending");
    const result = canApply
      ? await request("editor:apply", { changeId: fieldRequest.id })
      : await request("editor:sendPrompt", { text: `/dp-apply-fields ${relativePath} ${fieldRequest.id}` });
    if (readFieldEdits(source).result?.id === fieldRequest.id) return;
    if (result?.type === "editor:applied") {
      sentFieldId = fieldRequest.id;
      reloadFromDisk("changed");
    } else if (result?.type === "editor:sent") sentFieldId = fieldRequest.id;
    else say("fieldTransportError", { code: result?.code ?? "NO_REPLY" });
  } finally {
    saving = false;
    updateBar();
  }
}

function canSubmitFeedback() {
  if (saving || page.inert) return false;
  if (sentFieldId && readFieldEdits(source).request?.id === sentFieldId) { say("fieldPending"); return false; }
  if (!writable) {
    say("readOnly");
    return false;
  }
  return true;
}

function artFeedbackKey(name, value, sourcePage = shownSibling) {
  return JSON.stringify([sourcePage, name, value]);
}

function pendingAssetFeedback() {
  const block = feedbackForWrite(source);
  if (!block) return;
  const entries = Object.entries(block.controls);
  if (block.comments.length || entries.length !== 1) return "";
  const [[name, value]] = entries;
  const prefix = [ART_PROMPT_PREFIX, ART_SOURCE_PREFIX].find(p => name.startsWith(p));
  if (!prefix || typeof value !== "string") return;
  const page = block.sourcePage || "";
  const action = prefix === ART_SOURCE_PREFIX ? "replaceAsset" : "generateAsset";
  return { page, target: name.slice(prefix.length), key: artFeedbackKey(name, value, page), action };
}

async function clearAssetFeedback(button) {
  const pending = pendingAssetFeedback();
  if (!canSubmitFeedback() || !pending || clearRequestKeys.get(button) !== pending.key) return;
  saving = true;
  updateBar();
  try {
    const next = withBlock(source, [], {});
    const result = await request("editor:save", { data: next, baseRevision: revision });
    if (result?.type !== "editor:saved") {
      sayError(SAVE_ERROR_TEXT, "saveUnknown", result?.code ?? "SAVE_FAILED");
      return;
    }
    revision = result.revision;
    source = next;
    sentArtFeedback = "";
    feedbackToSend = null;
    say("assetCleared");
  } finally {
    saving = false;
    updateBar();
  }
}

function assetSkill(target, control) {
  const picker = boundFields.get(target)?.control;
  for (const element of [control, picker?.type === "select-one" ? picker : null]) {
    const skill = element?.getAttribute("data-asset-skill")?.trim();
    if (skill === "character-art-design" || skill === "asset-design") return skill;
  }
  return /^(?:roleModel|npc|investigator|partner)\./.test(target) ? "character-art-design" : "asset-design";
}

async function submitAssetPrompt(name) {
  if (!canSubmitFeedback()) return;
  const prompt = artPrompts.get(name);
  if (!prompt?.control.value.trim()) return;
  const path = relativePagePath();
  const replacing = name.startsWith(ART_SOURCE_PREFIX);
  const target = name.slice(replacing ? ART_SOURCE_PREFIX.length : ART_PROMPT_PREFIX.length);
  if (!path || /["\r\n]/.test(target) || path.includes('"')) { say("writeDenied"); return; }
  const targetArg = /[\s']/.test(target) ? `"${target}"` : target;
  const action = replacing ? "/dp-replace-asset" : "/dp-generate-asset";
  const command = `${action} "${path}" ${targetArg} ${assetSkill(target, prompt.prompt ?? prompt.control)}`;
  rememberAssetPrompt(prompt.control);
  const value = prompt.control.value;
  const key = artFeedbackKey(name, value);
  const pending = pendingAssetFeedback();
  const retry = pending?.key === key;
  if (retry ? key === sentArtFeedback : hasPendingFeedback(source) &&
      (!pending || pending.page !== shownSibling || pending.target !== target)) {
    say("assetFeedbackPending");
    return;
  }
  await writeFeedback(retry ? source : withBlock(source, [], { [name]: value }, shownSibling), command, { artKey: key, replacing });
}

async function submitFeedback() {
  if (!canSubmitFeedback()) return;
  if (pendingAssetFeedback()) { say("assetFeedbackPending"); return; }
  const controls = readControls();
  if (hasPendingFeedback(source) && (readBlock(source).sourcePage || "") !== shownSibling) {
    say("pendingPage");
    return;
  }
  if (feedbackToSend === null && comments.length === 0 && sameControls(controls, baseline)) {
    say("empty");
    return;
  }
  const next = withBlock(source, comments, controls, shownSibling);
  const command = pagePath ? `/page-annotated ${JSON.stringify(pagePath)}` : "/page-annotated";
  await writeFeedback(next, command, { controls });
}

async function writeFeedback(next, text, { artKey, controls, replacing }) {
  saving = true;
  updateBar();
  say("sending");
  try {
    if (next !== feedbackToSend && (!artKey || next !== source)) {
      if (shownSibling) {
        const current = await request("editor:readFile", { path: shownSibling });
        if (current?.type !== "editor:fileContent" || staleSibling(current) || hasPendingFeedback(current.data)) {
          if (current?.type !== "editor:fileContent") sayError(READ_ERROR_TEXT, "readUnknown", current?.code ?? "READ_FAILED");
          else say(staleSibling(current) ? "conflict" : "pendingPage");
          return;
        }
      }
      const result = await request("editor:save", { data: next, baseRevision: revision });
      if (result?.type !== "editor:saved") {
        sayError(SAVE_ERROR_TEXT, "saveUnknown", result?.code ?? "SAVE_FAILED");
        return;
      }
      revision = result.revision;
      source = next;
      if (artKey) sentArtFeedback = "";
      else {
        baseline = controls;
        baselineComments = JSON.stringify(comments);
      }
      savedSinceLoad = true;
      feedbackToSend = next;
    }
    say("notifying");
    const sent = await request("editor:sendPrompt", { text });
    if (sent?.type === "editor:sent") {
      feedbackToSend = null;
      if (artKey) sentArtFeedback = artKey;
      say(replacing ? "replaceSent" : artKey ? "assetFeedbackSent" : "sent");
    } else if (artKey) {
      say(replacing ? "replaceFailed" : "assetFeedbackFailed", { code: sent?.code ?? "NO_REPLY" });
    } else {
      sayError(SEND_ERROR_TEXT, "sendUnknown", sent?.code ?? "NO_REPLY");
    }
  } finally {
    saving = false;
    updateBar();
  }
}

saveButton.addEventListener("click", submitFeedback);
footerSendButton.addEventListener("click", submitFeedback);

/* ---------- Host bridge ---------- */

/** Apply the host theme and font stack. */
function setTheme(data) {
  if (data.theme) document.body.dataset.theme = data.theme;
  if (typeof data.fontFamily === "string" && data.fontFamily) {
    document.documentElement.style.setProperty("--app-font", data.fontFamily);
  }
}

function renderSaveTitle() {
  saveButton.title = writable ? "" : t("readOnly");
  footerSendButton.title = saveButton.title;
}

function labelSaveField(button) {
  const label = t("saveField");
  button.textContent = label;
  button.title = label;
}

function updateLanguage(language) {
  if (!setEditorLanguage(language)) return;
  renderStatus();
  updateBar();
  renderPromptLabel();
  renderSaveTitle();
  for (const { button } of boundFields.values()) labelSaveField(button);
  for (const entry of artPrompts.values()) {
    if (entry.pick) { labelImageSource(entry); continue; }
    const { label, button } = entry;
    if (label) label.textContent = t("assetPrompt");
    button.textContent = t("generateAsset");
  }
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  for (const mark of page.querySelectorAll("mark[data-comment]")) {
    const comment = byId.get(mark.dataset.comment);
    if (comment && !comment.text) mark.title = kindLabel(comment.kind);
  }
}

window.addEventListener("message", (event) => {
  const data = event.data ?? {};
  if ((data.type === "editor:imagePicked" || data.type === "editor:fileContent" || data.type === "editor:error") && waiting.has(data.requestId)) {
    settle(data.requestId, data);
    return;
  }
  if (data.type === "editor:init") {
    writable = data.writable === true;
    canApply = data.canApply === true;
    pagePath = typeof data.file?.path === "string" ? data.file.path : "";
    sentFieldId = null;
    sentArtFeedback = "";
    artPromptDrafts.clear();
    setTheme(data);
    updateLanguage(data.language);
    renderSaveTitle();
    readFile();
    return;
  }
  if (data.type === "editor:theme") {
    setTheme(data);
    updateLanguage(data.language);
    return;
  }
  if (data.type === "editor:fileContent") {
    if (data.requestId !== readRequestId) return;
    readRequestId = null;
    const reload = pendingReload;
    pendingReload = null;
    const incoming = data.revision ?? null;
    // Ignore an unchanged notification caused by our own save.
    if (reload === "changed" && incoming !== null && incoming === revision) return;
    const next = typeof data.data === "string" ? data.data : "";
    const previousEdit = readFieldEdits(source).request;
    const fieldEdits = readFieldEdits(next);
    const fieldResult = fieldEdits.result;
    if (reload === "changed" && previousEdit && (previousEdit.sourcePage ?? "") === shownSibling && fieldResult?.id === previousEdit.id &&
        source.replace(FIELD_BLOCK_RE, "") === next.replace(FIELD_BLOCK_RE, "")) {
      revision = incoming;
      source = next;
      sentFieldId = null;
      if (feedbackToSend !== null) feedbackToSend = next;
      const change = previousEdit.changes?.[0];
      const target = fieldEdits.saved[`npc.${change?.characterId}.model`];
      const portrait = target && "roleModel." + encodeURIComponent(target) + ".portrait";
      if (fieldResult.status === "saved" && portrait && change.field !== portrait &&
          fieldEdits.saved[portrait] === change.newValue) {
        // The receipt names the new model, never the original shared field.
        const drafts = artPromptDrafts.get(shownSibling);
        for (const prefix of [ART_SOURCE_PREFIX, ART_PROMPT_PREFIX]) {
          if (drafts?.has(prefix + change.field)) {
            drafts.set(prefix + portrait, drafts.get(prefix + change.field));
            drafts.delete(prefix + change.field);
          }
        }
        void showPage(shownSibling, "fieldSaved", false, { comments, controls: readControls() });
        return;
      }
      syncFieldValues(shownSibling ? { saved: Object.fromEntries((previousEdit.changes ?? [])
        .map(change => [change.field, fieldEdits.saved[change.field]])) } : fieldEdits);
      if (fieldResult.status === "saved" && Array.isArray(previousEdit.changes) && previousEdit.changes.length === 1 &&
          previousEdit.changes.every((change) => typeof change?.newValue === "string" && fieldEdits.saved[change.field] === change.newValue)) {
        say("fieldSaved");
      } else {
        say("fieldError", { message: fieldResult.message ?? t("fieldNoReceipt") });
      }
      return;
    }
    const draft = hasDraft();
    const dropped = draft && !savedSinceLoad;
    revision = incoming;
    source = next;
    if (source !== feedbackToSend) feedbackToSend = null;
    const block = readBlock(source);
    if (reload === "changed" && draft && shownSibling) { updateBar(); say("pendingEdits"); return; }
    savedSinceLoad = false;
    const key = reload === "changed" ? "rewritten" : "reloaded";
    void showPage(reload ? shownSibling : siblingName(block.sourcePage), reload ? (dropped ? key + "Dropped" : key) : "");
    return;
  }
  if (data.type === "editor:fileChanged") {
    // Reload after an external rewrite and discard old comments.
    reloadFromDisk("changed");
    return;
  }
  if (data.type === "editor:saved" || data.type === "editor:sent" || data.type === "editor:applied" || data.type === "editor:error") {
    if (data.type === "editor:error" && readRequestId !== null && data.requestId === readRequestId) {
      readRequestId = null;
      pendingReload = null;
      sayError(READ_ERROR_TEXT, "readUnknown", data.code ?? "READ_FAILED");
      return;
    }
    settle(data.requestId, data);
  }
});
