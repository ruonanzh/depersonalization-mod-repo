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
const ART_SKILLS = new Set([
  "general", "character-art-design", "item-art-design", "magic-art-design", "module-art-design",
  "shop-art-design", "text-room-art-design", "map-art-design", "room-art-design", "trait-art-design", "battle-art-design",
]);
const PNG_DATA_URL = /^data:image\/png;base64,[a-z0-9+/\s]+={0,2}$/i;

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
let openRequestId = null;
let reportedDirty;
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
let feedbackToSend = null;
let sentFieldId = null;
let sentArtFeedback = "";
const boundFields = new Map();
let staleFields = new Set();
const artPrompts = new Map();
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

function withBlock(content, nextComments, controls) {
  const cleaned = content.replace(SCRIPT_RE, "");
  if (nextComments.length === 0 && Object.keys(controls).length === 0) return cleaned;
  // Preserve literal markup in comments when the feedback is embedded in HTML.
  const payload = JSON.stringify({ version: 1, comments: nextComments, controls }, null, 2).replace(/</g, "\\u003c");
  const block = `<script type="application/json" id="${FEEDBACK_ID}">\n${payload}\n</script>\n`;
  const bodyEnd = cleaned.toLowerCase().lastIndexOf("</body>");
  if (bodyEnd === -1) return `${cleaned.replace(/\s*$/, "\n")}${block}`;
  return `${cleaned.slice(0, bodyEnd)}${block}${cleaned.slice(bodyEnd)}`;
}

function readFieldEdits(content) {
  try {
    const block = JSON.parse(content.match(FIELD_BLOCK_RE)?.[1] ?? "null");
    if (block?.version === 1 && block.saved && typeof block.saved === "object") {
      // Old pages kept the original request even after it completed.
      if (block.request && block.request.id === block.result?.id &&
          (block.result.status === "error" || block.result.status === "saved")) delete block.request;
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

// The manifest only matches your_mods/*/.preview/*.modpage.html.
// The host reads from the mod root, while HTML paths start beside the page.
const PAGE_DIR = ".preview";
function modPngPath(src) {
  if (!/\.png$/i.test(src)) return null;
  const parts = [PAGE_DIR];
  for (const segment of src.split("/")) {
    if (segment === ".") continue;
    if (segment === "..") {
      if (!parts.length) return null;
      parts.pop();
      continue;
    }
    let name;
    try {
      name = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (!name || /[/\\:\x00-\x1f?#]|[. ]$/.test(name)) return null;
    parts.push(name);
  }
  return parts.join("/");
}

let imageReads = new Map();
const imageRequests = new WeakMap();

function readPng(path) {
  if (!imageReads.has(path)) imageReads.set(path, request("editor:readFile", { path }));
  return imageReads.get(path);
}

function isPng(result) {
  return result?.type === "editor:fileContent" && result.encoding === "base64" &&
    result.mime === "image/png" && !!result.data;
}

function renderPage(content) {
  const doc = new DOMParser().parseFromString(content, "text/html");
  doc.querySelector(`#${FEEDBACK_ID}`)?.remove();
  doc.querySelectorAll("script").forEach((element) => element.remove());

  page.replaceChildren();
  doc.head.querySelectorAll("style").forEach((element) => page.append(element.cloneNode(true)));
  imageReads = new Map();
  doc.body.querySelectorAll("img[srcset], picture source[srcset]").forEach(node => node.removeAttribute("srcset"));
  for (const image of doc.body.querySelectorAll("img[src]")) {
    const src = image.getAttribute("src").trim();
    if (!PNG_DATA_URL.test(src)) void setAssetPreview(image, src, true);
  }
  page.append(...doc.body.childNodes);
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

function isFrameImage(href) {
  const match = /^(?:\.\/)?asset-(generated|expanded|grounded|video)-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}(\.raw|\.hires)?\.png$/.exec(href);
  return match && (!match[2] || match[1] === "generated" && match[2] === ".raw" ||
    match[1] === "expanded" && match[2] === ".hires");
}

async function showAssetPreview(name, label) {
  const ticket = ++assetPreviewRequest;
  const result = await request("editor:readFile", { path: `${PAGE_DIR}/${name}` });
  if (ticket !== assetPreviewRequest) return;
  if (!isPng(result)) {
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

function hasPageDraft() {
  return Boolean(pending && promptText.value) || JSON.stringify(comments) !== baselineComments || !sameControls(readControls(), baseline) ||
    [...boundFields.values()].some(({ control, renderedValue }) => fieldValue(control) !== renderedValue);
}

function reportDirty() {
  if (reportedDirty === undefined) return;
  const dirty = hasPageDraft() || [...artPrompts.values()].some(({ control, initial }) => control.value !== initial);
  if (reportedDirty !== dirty) {
    reportedDirty = dirty;
    post({ type: "editor:dirty", dirty });
  }
}

function showPage(status, keepPrompts) {
  ++assetPreviewRequest;
  reportedDirty = undefined;
  const previous = keepPrompts ? new Map(artPrompts) : null;
  const feedback = readBlock(source);
  // Legacy entry files can hold feedback for a different document.
  const block = feedback.sourcePage ? {} : feedback;
  comments = block.comments || [];
  baselineComments = JSON.stringify(comments);
  selectedId = null;
  lastRange = null;
  hideToolbar();
  closePrompt();
  renderPage(source);
  const fieldEdits = readFieldEdits(source);
  const fieldRequest = fieldEdits.request?.sourcePage ? undefined : fieldEdits.request;
  staleFields = new Set(Array.isArray(fieldEdits.staleFields) ? fieldEdits.staleFields : []);
  mountFieldButtons(fieldEdits, fieldRequest);
  mountAssetPrompts();
  applyControls(block.controls);
  for (const [name, prompt] of artPrompts) {
    const old = previous?.get(name);
    prompt.initial = prompt.control.value;
    if (old && (old.control.value !== old.initial || !prompt.initial)) {
      prompt.control.value = old.control.value;
      if (old.control.value === old.initial) prompt.initial = old.initial;
    }
  }
  baseline = readControls();
  reportedDirty = null;
  paintComments();
  scroll.scrollTop = 0;
  if (fieldRequest) {
    say("fieldPending");
  } else if (staleFields.size) {
    say("fieldStale");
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

function motionType(target) {
  return /^roleModel\..+\.(idle|move|walk|run|attack|shoot|magic|throw|brawl|death)$/.exec(target)?.[1];
}

function generationLabel(target) {
  if (/^roleModel\..+\.idleFrame$/.test(target)) return "generateIdleFrame";
  const motion = motionType(target);
  if (motion) return { idle: "generateIdle", move: "generateMove", walk: "generateWalk", run: "generateRun" }[motion] ?? "generateCombat";
  return "generateAsset";
}

function motionTiming(target, values) {
  if (!["idle", "move", "walk", "run"].includes(motionType(target))) return {};
  const fields = values ?? readControls();
  const names = ["frameCount." + target, "frameDuration." + target];
  return Object.fromEntries(names.filter(name => name in fields).map(name => [name, fields[name]]));
}

function mountAssetPrompts() {
  artPrompts.clear();
  const controls = new Map();
  for (const control of page.querySelectorAll(ART_PROMPT_SELECTOR)) {
    const target = control.getAttribute("data-asset-prompt-for");
    const name = control.getAttribute("name");
    if (control.closest?.("[data-role-view][hidden]") || !target?.trim() || target !== target.trim() || name !== ART_PROMPT_PREFIX + target ||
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
    const labelKey = generationLabel(name.slice(ART_PROMPT_PREFIX.length));
    button.textContent = t(labelKey);
    button.addEventListener("click", () => submitAssetPrompt(name));
    prompt.control.after(button);
    artPrompts.set(name, { ...prompt, button });
    if (labelKey === "generateAsset" && writable && !prompt.control.disabled && !prompt.control.readOnly) {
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
    updateBar();
  });
  button.addEventListener("click", () => submitAssetPrompt(name));
  group.append(label, control, pick, button, hint, clear);
  anchor.after(group);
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
    if (!isFieldControl(control, field) || boundFields.has(field) || control.closest?.("[data-role-view][hidden]")) continue;
    // Early portrait pages omitted the empty option or disabled it as a placeholder.
    if (writable && ROLE_PORTRAIT.test(field) && control.options && control.closest?.("main[data-role-id]")) {
      const empty = Array.from(control.options).find(option => option.value === "");
      if (empty) empty.disabled = false;
      else {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "未配置";
        control.append(option);
      }
    }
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
    if (dirty && !staleFields.has(field)) setFieldValue(item.control, draft);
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

async function setAssetPreview(image, url, initial = false) {
  imageRequests.delete(image);
  image.onerror = null;
  if (PNG_DATA_URL.test(url ?? "")) {
    image.setAttribute("src", url);
    image.hidden = false;
    return;
  }
  image.removeAttribute("src");
  if (!initial) image.hidden = true;
  if (!url) return;
  const path = modPngPath(url);
  const failed = () => {
    image.onerror = null;
    image.removeAttribute("src");
    if (initial && !image.hidden && !image.matches("[data-asset-field],[data-role-head],[data-item-icon],[data-magic-icon],[data-battle-icon-for]")) {
      image.replaceWith(t("assetPreviewFailed") + " " + url);
      return;
    }
    image.hidden = true;
    say("assetPreviewFailed");
  };
  if (!path) return failed();
  const pendingRead = readPng(path);
  imageRequests.set(image, pendingRead);
  const result = await pendingRead;
  if (!image.isConnected || imageRequests.get(image) !== pendingRead) return;
  if (!isPng(result)) return failed();
  image.onerror = failed;
  image.setAttribute("src", "data:image/png;base64," + result.data);
  if (!initial) image.hidden = false;
}

function refreshBattlePreviews() {
  const icons = page.querySelectorAll("img[data-battle-icon-for]");
  for (const hint of page.querySelectorAll("[data-battle-priority-for]")) {
    const mode = boundFields.get(hint.dataset.battlePriorityFor)?.control.value;
    hint.textContent = mode === "priority" ? "优先级生效" : "当前模式不使用优先级";
  }
  if (!icons.length) return;
  const catalog = new Map(Array.from(page.querySelectorAll("[data-battle-key]"),
    node => [node.dataset.battleKey, node.dataset]));
  const selected = field => {
    const ref = boundFields.get(field)?.control.selectedOptions?.[0]?.dataset.battleRef;
    return catalog.get(ref);
  };
  for (const label of page.querySelectorAll("[data-battle-target-for]"))
    label.textContent = selected(label.dataset.battleTargetFor)?.battleTarget || "未核实";
  for (const row of page.querySelectorAll("[data-battle-prefer-for]")) {
    const name = row.dataset.battlePreferFor;
    const skill = boundFields.get(name);
    const applicable = selected(name)?.battleApplicable;
    const note = row.lastElementChild;
    if (!skill || !note?.firstElementChild) continue;
    const input = row.querySelector("fieldset");
    let status = applicable === "false" ? "不适用 · 原配置 " :
      applicable === "true" ? "" : "适用范围未核实 · 原配置 ";
    if (input) {
      const pref = boundFields.get(input.querySelector("select")?.name);
      if (!pref?.control.options) continue;
      const dirty = fieldValue(pref.control) !== pref.renderedValue;
      const pending = fieldValue(skill.control) !== skill.renderedValue;
      if (pending && !status) status = "保存招式后可编辑 · 原配置 ";
      if (dirty && status) status = "偏好草稿已保留，恢复原招式可编辑 · " + status;
      input.disabled = !!status;
      input.hidden = !!status && !dirty;
      note.hidden = !status;
      const option = Array.from(pref.control.options).find(o=>o.value === pref.renderedValue);
      if (option) note.lastElementChild.textContent = option.textContent;
    }
    note.firstElementChild.textContent = status;
  }
  for (const image of icons)
    setAssetPreview(image, selected(image.dataset.battleIconFor)?.battleIcon);
  for (const empty of page.querySelectorAll("[data-battle-empty-for]")) {
    const icon = selected(empty.dataset.battleEmptyFor)?.battleIcon ?? "";
    empty.hidden = PNG_DATA_URL.test(icon) || !!modPngPath(icon);
  }
  for (const description of page.querySelectorAll("[data-battle-description-for]"))
    description.textContent = selected(description.dataset.battleDescriptionFor)?.battleDescription ?? "";
}

function refreshAssetPreviews() {
  refreshBattlePreviews();
  for (const card of page.querySelectorAll("[data-role-card]")) {
    const select = boundFields.get(card.dataset.roleCard)?.control;
    const head = card.querySelector("img[data-role-head]");
    if (select && head) setAssetPreview(head, select.selectedOptions[0]?.dataset.headPreview);
  }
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
  reportDirty();
  renderCount();
  // Keep the button enabled for empty feedback unless the file is read-only.
  saveButton.disabled = !writable || saving;
  reloadButton.disabled = saving;
  footerSendButton.disabled = saveButton.disabled;
  pageFeedbackNote.readOnly = saveButton.disabled;
  for (const [field, { button, control }] of boundFields) {
    button.disabled = saveButton.disabled || staleFields.has(field);
    if (staleFields.has(field)) {
      control.disabled = true;
      button.textContent = button.title = t("fieldNeedsUpdate");
    }
  }
  const pendingArt = pendingAssetFeedback();
  const localClear = pendingArt && !pendingArt.page && artPrompts.get(ART_SOURCE_PREFIX + pendingArt.target)?.clear;
  // A retired control or legacy request still needs a clear action.
  const previous = writable && !localClear && pendingArt;
  previousAsset.hidden = !previous;
  bindAssetClear(clearPreviousAsset, previous);
  previousAssetLabel.textContent = previous
    ? [t(previous.action), previous.page.replace(/\.modpage\.html$/i, ""), previous.target].filter(Boolean).join(" · ")
    : "";
  for (const [name, { control, button, pick, clear }] of artPrompts) {
    if (clear) bindAssetClear(clear, clear === localClear && pendingArt);
    const stale = staleFields.has(name.slice(pick ? ART_SOURCE_PREFIX.length : ART_PROMPT_PREFIX.length));
    if (stale) control.disabled = true;
    if (pick) pick.disabled = control.readOnly = saveButton.disabled || stale;
    button.disabled = saveButton.disabled || stale || !control.value.trim() ||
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
  reportDirty();
}

document.getElementById("promptCancel").addEventListener("click", closePrompt);
promptText.addEventListener("input", reportDirty);
pageFeedbackNote.addEventListener("input", reportDirty);

// Close the prompt after an outside click.
document.addEventListener("mousedown", (event) => {
  if (promptForm.hidden) return;
  if (promptForm.contains(event.target) || event.target.closest?.("a[href]")) return;
  closePrompt();
});

// Close on focus changes within the editor, but preserve the draft while
// the host has focus (for example, while changing the app language).
promptForm.addEventListener("focusout", (event) => {
  if (!event.relatedTarget || promptForm.contains(event.relatedTarget) || event.relatedTarget.closest?.("a[href]")) return;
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
  refreshEditedField(event.target);
  if (artPrompts.has(event.target.getAttribute("name"))) updateBar();
  else reportDirty();
});

page.addEventListener("change", (event) => {
  if (artPrompts.has(event.target.getAttribute("name"))) { updateBar(); return; }
  refreshEditedField(event.target);
  if (isAssetField(event.target.getAttribute("name"))) refreshAssetPreviews();
  else if (event.target.getAttribute("name")?.startsWith("characterBattle.")) refreshBattlePreviews();
  updateBar();
  if (isFieldControl(event.target, event.target.getAttribute("name"))) return;
  if (comments.length === 0) say("changedControl");
});

page.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href]");
  const href = link?.getAttribute("href");
  // Only in-page anchors may navigate the frame itself.
  if (link && !href?.startsWith("#")) event.preventDefault();
  if (/^(?:\.\/)?asset-candidate-[a-f0-9]{64}\.png$/.test(href ?? "") || isFrameImage(href)) {
    void showAssetPreview(href.replace(/^\.\//, ""), link.textContent?.trim());
    return;
  }
  const name = siblingName(href);
  if (name) {
    if (saving) return;
    if (sentFieldId && readFieldEdits(source).request?.id === sentFieldId) { say("fieldPending"); return; }
    // Desktop owns tab reuse and discard confirmation. Leave this form intact on cancellation.
    const requestId = "r" + ++seq;
    openRequestId = requestId;
    post({ type: "editor:openFile", requestId, path: `${PAGE_DIR}/${name}` });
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

async function saveField(field) {
  if (saving || !writable || staleFields.has(field)) return;
  const relativePath = relativePagePath();
  if (!relativePath) { say("writeDenied"); return; }
  const item = boundFields.get(field);
  const edits = readFieldEdits(source);
  const pending = edits.request;
  const change = { field, expectedValue: item.expectedValue, newValue: fieldValue(item.control) };
  if (ROLE_PORTRAIT.test(field)) {
    const owner = item.control.closest?.("main[data-role-id]");
    if (owner) {
      if (!/^\d+$/.test(owner.dataset.roleId)) { say("writeDenied"); return; }
      change.characterId = Number(owner.dataset.roleId);
      const art = pendingAssetFeedback();
      if (!art?.page && art?.target === field) { say("assetFeedbackPending"); return; }
    }
  }
  if (pending && (pending.id === sentFieldId || pending.sourcePage || pending.changes?.[0]?.field !== field ||
      pending.changes[0].newValue !== change.newValue)) {
    say("fieldPending");
    return;
  }
  if (!pending && change.newValue === item.renderedValue) { say("fieldUnchanged"); return; }
  const fieldRequest = pending ?? { id: crypto.randomUUID(), changes: [change] };
  saving = true;
  updateBar();
  try {
    if (!pending) {
      const next = withFieldEdits(source, { version: 1, saved: edits.saved, staleFields: edits.staleFields, request: fieldRequest });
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
  if (saving) return false;
  if (sentFieldId && readFieldEdits(source).request?.id === sentFieldId) { say("fieldPending"); return false; }
  if (!writable) {
    say("readOnly");
    return false;
  }
  return true;
}

function artFeedbackKey(name, value, sourcePage = "", values) {
  const target = name.slice(ART_PROMPT_PREFIX.length);
  if (motionType(target)) return JSON.stringify([sourcePage, name, value, motionTiming(target, values)]);
  return JSON.stringify([sourcePage, name, value]);
}

function pendingAssetFeedback() {
  const block = feedbackForWrite(source);
  if (!block) return;
  const entries = Object.entries(block.controls).filter(([key]) => key.startsWith(ART_SOURCE_PREFIX) || key.startsWith(ART_PROMPT_PREFIX));
  if (block.comments.length || entries.length !== 1) return "";
  const [[name, value]] = entries;
  const prefix = [ART_PROMPT_PREFIX, ART_SOURCE_PREFIX].find(p => name.startsWith(p));
  if (!prefix || typeof value !== "string") return;
  const page = block.sourcePage || "";
  const target = name.slice(prefix.length);
  if (Object.keys(block.controls).length !== 1 + Object.keys(motionTiming(target, block.controls)).length) return;
  const action = prefix === ART_SOURCE_PREFIX ? "replaceAsset" : generationLabel(target);
  return { page, target: name.slice(prefix.length), key: artFeedbackKey(name, value, page, block.controls), action };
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
  if (generationLabel(target) === "generateIdleFrame") return "animation-art-design";
  if (motionType(target)) return "2d-animation-design";
  const picker = boundFields.get(target)?.control;
  for (const element of [control, picker?.type === "select-one" ? picker : null]) {
    const skill = element?.getAttribute("data-asset-skill")?.trim();
    if (skill === "asset-design") return "general";
    if (ART_SKILLS.has(skill)) return skill;
  }
  if (/^buff\.[1-9]\d*\.IconPathReference$/.test(target)) return "trait-art-design";
  if (/^MonsterBattleSkill\.[1-9]\d*\.MonsterSkillIconReference$/.test(target) ||
      /^BattleSkill\.[1-9]\d*\.BattleSkillIconReference$/.test(target)) return "battle-art-design";
  if (ITEM_FIELD.test(target) && target.endsWith(".icon")) return "item-art-design";
  if (MAGIC_FIELD.test(target) && target.endsWith(".icon")) return "magic-art-design";
  if (MODULE_FIELD.test(target) && target.endsWith("/cover")) return "module-art-design";
  if (/^shop\.[^./\\]+\.RoleImgReference$/u.test(target) && target.split(".")[1].trim()) return "shop-art-design";
  const parts = target.split("/");
  const [kind, folder, key, field, index, resource] = parts;
  if ([folder, key].every(part => part?.trim() && ![".", ".."].includes(part.trim()) && !part.includes("\\"))) {
    if (kind === "map" && parts.length === 4 && field === "DefaultMapBg") return "map-art-design";
    if (kind === "room" && parts.length === 5 && /^\d+$/.test(field) && index === "SpriteTexture") return "room-art-design";
    if (kind === "shop" && parts.length === 4 && field === "RoleImgReference") return "shop-art-design";
    if (kind === "text-room") {
      if (parts.length === 4 && field === "DefaultRoomCover") return "text-room-art-design";
      if (parts.length === 6 && field === "TriggerDatas" && /^(?:0|[1-9]\d*)$/.test(index) && resource === "RoomCoverRes") return "text-room-art-design";
    }
  }
  return /^(?:roleModel|npc|investigator|partner)\./.test(target) ? "character-art-design" : "general";
}

async function submitAssetPrompt(name) {
  if (!canSubmitFeedback()) return;
  const prompt = artPrompts.get(name);
  if (!prompt?.control.value.trim()) return;
  const path = relativePagePath();
  const replacing = name.startsWith(ART_SOURCE_PREFIX);
  const target = name.slice(replacing ? ART_SOURCE_PREFIX.length : ART_PROMPT_PREFIX.length);
  if (staleFields.has(target)) return;
  if (!path || /["\r\n]/.test(target) || path.includes('"')) { say("writeDenied"); return; }
  const targetArg = /[\s']/.test(target) ? `"${target}"` : target;
  const action = replacing ? "/dp-replace-asset" : motionType(target) ? "/dp-generate-animation" : "/dp-generate-asset";
  const command = `${action} "${path}" ${targetArg} ${assetSkill(target, prompt.prompt ?? prompt.control)}`;
  const value = prompt.control.value;
  const key = artFeedbackKey(name, value);
  const pending = pendingAssetFeedback();
  const retry = pending?.key === key;
  if (retry ? key === sentArtFeedback : hasPendingFeedback(source) &&
      (!pending || pending.page || pending.target !== target)) {
    say("assetFeedbackPending");
    return;
  }
  await writeFeedback(retry ? source : withBlock(source, [], { [name]: value, ...motionTiming(target) }), command, { artKey: key, replacing, prompt, value });
}

async function submitFeedback() {
  if (!canSubmitFeedback()) return;
  if (pendingAssetFeedback()) { say("assetFeedbackPending"); return; }
  const controls = readControls();
  if (hasPendingFeedback(source) && readBlock(source).sourcePage) {
    say("pendingPage");
    return;
  }
  if (feedbackToSend === null && comments.length === 0 && sameControls(controls, baseline)) {
    say("empty");
    return;
  }
  const next = withBlock(source, comments, controls);
  const command = pagePath ? `/page-annotated ${JSON.stringify(pagePath)}` : "/page-annotated";
  await writeFeedback(next, command, { controls });
}

async function writeFeedback(next, text, { artKey, controls, replacing, prompt, value }) {
  saving = true;
  updateBar();
  say("sending");
  try {
    if (next !== feedbackToSend && (!artKey || next !== source)) {
      const result = await request("editor:save", { data: next, baseRevision: revision });
      if (result?.type !== "editor:saved") {
        sayError(SAVE_ERROR_TEXT, "saveUnknown", result?.code ?? "SAVE_FAILED");
        return;
      }
      revision = result.revision;
      source = next;
      if (artKey) {
        sentArtFeedback = "";
        prompt.initial = value;
        Object.assign(baseline, motionTiming(prompt.control.getAttribute("data-asset-prompt-for"), readBlock(next).controls));
      } else {
        baseline = controls;
        baselineComments = JSON.stringify(readBlock(next).comments);
      }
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
  renderPromptLabel();
  renderSaveTitle();
  for (const { button } of boundFields.values()) labelSaveField(button);
  updateBar();
  for (const entry of artPrompts.values()) {
    if (entry.pick) { labelImageSource(entry); continue; }
    const { label, button } = entry;
    if (label) label.textContent = t("assetPrompt");
    button.textContent = t(generationLabel(button.getAttribute("data-generate-asset")));
  }
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  for (const mark of page.querySelectorAll("mark[data-comment]")) {
    const comment = byId.get(mark.dataset.comment);
    if (comment && !comment.text) mark.title = kindLabel(comment.kind);
  }
}

window.addEventListener("message", (event) => {
  const data = event.data ?? {};
  if (openRequestId && data.requestId === openRequestId && (data.type === "editor:opened" || data.type === "editor:error")) {
    openRequestId = null;
    if (data.type === "editor:error" && data.code !== "CANCELLED") sayError(READ_ERROR_TEXT, "readUnknown", data.code);
    return;
  }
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
    reportedDirty = undefined;
    openRequestId = null;
    pendingReload = null;
    feedbackToSend = null;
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
    if (reload === "changed" && previousEdit && !previousEdit.sourcePage && fieldResult?.id === previousEdit.id &&
        source.replace(FIELD_BLOCK_RE, "") === next.replace(FIELD_BLOCK_RE, "")) {
      revision = incoming;
      source = next;
      sentFieldId = null;
      if (feedbackToSend !== null) feedbackToSend = next;
      const change = previousEdit.changes?.[0];
      const matches = !fieldResult.sourcePage && (fieldResult.field === undefined || fieldResult.field === change?.field);
      const value = fieldResult.value ?? fieldEdits.saved[change?.field];
      if (fieldResult.status === "saved" && matches && previousEdit.changes?.length === 1 &&
          typeof change?.newValue === "string" && value === change.newValue) {
        if (fieldResult.stale) staleFields.add(change.field);
        syncFieldValues(fieldEdits);
        say(fieldResult.stale ? "fieldStale" : "fieldSaved");
      } else if (fieldResult.message === "NPC_FIELD_CONFLICT") {
        say("fieldConflict");
      } else {
        say("fieldError", { message: fieldResult.message ?? t("fieldNoReceipt") });
      }
      updateBar();
      return;
    }
    // Keep the old base revision so saving a draft cannot overwrite the external edit.
    if (reload === "changed" && hasPageDraft()) {
      say("pendingEdits");
      return;
    }
    const dropped = reportedDirty;
    revision = incoming;
    source = next;
    if (source !== feedbackToSend) feedbackToSend = null;
    const status = reload === "changed" ? "rewritten" : reload && (dropped ? "reloadedDropped" : "reloaded");
    showPage(status, reload === "changed");
    return;
  }
  if (data.type === "editor:fileChanged") {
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
