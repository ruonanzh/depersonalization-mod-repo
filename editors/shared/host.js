"use strict";

const $ = (selector) => document.querySelector(selector),
  main = $("main");
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const actions = [],
  invalidRows = new Set(),
  memory = new WeakMap();
const btn = (text, fn, cls = "") =>
  '<button class="' +
  cls +
  '" data-action="' +
  actions.push(fn) +
  '">' +
  text +
  "</button>";
function rowsFor(parent) {
  if (!memory.has(parent))
    memory.set(parent, Array.isArray(parent) ? [] : Object.create(null));
  return memory.get(parent);
}
let visibleRows = [],
  doc,
  model,
  initial,
  raw,
  revision,
  mode = "form",
  writable = false,
  canApply = false,
  busy = false,
  pendingFileChange = false,
  changed = false,
  initialized = false,
  encodeError = "";
const pending = new Map();
let serial = 0;
function post(message) {
  parent.postMessage(message, "*");
}
async function query(action, params) {
  return (await request("apply", { action, params })).result;
}
function request(type, params = {}) {
  const requestId = sheetDefinition.id + "-" + ++serial;
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject });
    post({ type: "editor:" + type, requestId, ...params });
  });
}
window.addEventListener("message", (event) => {
  if (event.source !== parent || !event.data) return;
  const msg = event.data;
  if (msg.type === "editor:init") {
    writable = !!msg.writable;
    canApply = !!msg.canApply;
    $("#filename").textContent = msg.file.name;
    $("#filename").dataset.modPath = (msg.file.path || msg.file.name)
      .replaceAll("\\", "/")
      .replace(/^.*?(?=Project_Depersonal\/)/, "");
    if (!initialized) {
      initialized = true;
      load();
    }
    return;
  }
  if (msg.type === "editor:fileChanged") {
    pendingFileChange = true;
    checkFileChange();
    return;
  }
  const task = pending.get(msg.requestId);
  if (!task) return;
  pending.delete(msg.requestId);
  if (msg.type === "editor:error") task.reject(msg);
  else task.resolve(msg);
});
function notice(text) {
  $("#status").textContent = text;
}
let pendingEncoding = false;
function dirty() {
  changed =
    pendingEncoding || initial !== raw || !!invalidRows.size || !!encodeError;
  post({ type: "editor:dirty", dirty: changed });
  $("#save").disabled = busy || !writable || !changed;
  $("#filename").classList.toggle("changed", changed);
  if (changed && $("#status").textContent.startsWith("已保存"))
    notice("有未保存的修改");
}
function sync(typing = false) {
  const previous = raw;
  // Avoid serializing multi-megabyte dialogue files on every keystroke.
  if (typing && raw.length > 250000) {
    pendingEncoding = true;
  } else
    try {
      pendingEncoding = false;
      raw = model.encode();
      encodeError = "";
    } catch (e) {
      encodeError = e.message;
      notice(encodeError);
    }
  dirty();
  const profile = $("#profile");
  if (profile) profile.innerHTML = preview();
  sheetPanel.report();
  sheetPanel.synced?.(previous);
}
function showInvalidRow() {
  if (pendingEncoding) sync();
  if (encodeError) {
    notice(encodeError);
    return true;
  }
  if (!invalidRows.size) return false;
  const el = main.querySelector('[aria-invalid="true"]');
  sheetPanel.reveal(el);
  el?.focus();
  notice("请修正标红的输入。");
  return true;
}
function checkFileChange() {
  if (busy || !pendingFileChange) return;
  pendingFileChange = false;
  if (changed) notice("磁盘文件已被修改，当前草稿已保留。");
  else load({ onlyIfChanged: true });
}
function setBusy(value) {
  busy = value;
  main.inert = busy;
  $("#mod-index").inert = busy;
  for (const button of document.querySelectorAll("header button"))
    button.disabled = busy;
  $("#save").disabled = busy || !writable || !changed;
  checkFileChange();
}
async function read(path) {
  let result;
  try {
    result = await request("readFile", path ? { path } : {});
  } catch (e) {
    if (path || !canApply || e.code !== "TOO_LARGE") throw e;
    result = await query("read_document");
    if (!result) throw Error("只支持不超过 8 MiB 的 UTF-8 文件。");
  }
  if (
    result.encoding !== "utf8" ||
    typeof result.data !== "string" ||
    result.truncated ||
    !result.revision
  )
    throw Error("未获得完整的 UTF-8 文件。");
  return result;
}
function parse() {
  pendingEncoding = false;
  model = sheetDefinition.open(raw);
  doc = model.data;
  encodeError = "";
  invalidRows.clear();
}
async function load({ onlyIfChanged = false } = {}) {
  if (busy) return;
  setBusy(true);
  try {
    const file = await read();
    if (onlyIfChanged && revision === file.revision) return;
    sheetPanel.clearPictures?.();
    initial = raw = file.data;
    revision = file.revision;
    invalidRows.clear();
    encodeError = "";
    try {
      parse();
      await loadReferences();
      notice(writable ? "已读取磁盘文件" : "只读");
    } catch (error) {
      mode = "code";
      notice(error.message);
    }
    render();
    dirty();
  } catch (e) {
    notice("读取失败，未替换草稿。" + (e.message || e.code));
  } finally {
    setBusy(false);
  }
}
async function save() {
  if (busy || !writable || !revision || showInvalidRow() || !changed) return;
  let checked,
    localized = false,
    transferChanged = false,
    manual = false;
  try {
    checked = sheetDefinition.open(raw, mode === "code");
    let previous;
    try {
      previous = sheetDefinition.open(initial, mode === "code").data;
    } catch {
      /* Repairing a previously unreadable source. */
    }
    if (previous) {
      sheetDefinition.check(checked.data, previous);
      const edits =
        sheetDefinition.textChanges?.(previous, checked.data) ??
        sheetTextChanges(
          sheetDefinition.id,
          previous.Data.value,
          checked.data.Data.value,
        );
      localized = edits.some((edit) => !edit.manual);
      const map = checked.data.Data.value.transferMap;
      transferChanged = !!map && JSON.stringify(previous.Data.value.transferMap) !== JSON.stringify(map);
      manual = edits.some((edit) => edit.manual);
    }
  } catch (e) {
    notice(e.message);
    return;
  }
  setBusy(true);
  try {
    const linked = localized || transferChanged;
    if (linked && !canApply) {
      notice(transferChanged ? "无法同步传送地图，草稿已保留。" : "无法同步中文翻译，草稿已保留。");
      return false;
    }
    const pictures = sheetPanel.pendingPictures?.();
    const saved = await request(
      linked || pictures?.length ? "apply" : "save",
      {
        ...(pictures?.length
          ? { action: "import_picture", params: { pictures, localized: linked } }
          : linked
            ? { action: "save_document" }
            : {}),
        data: raw,
        baseRevision: revision,
      },
    );
    if (!saved.revision) throw Error("缺少保存版本，请重新读取。");
    if (localized) {
      if (typeof saved.data !== "string") throw Error("未收到同步后的内容。");
      raw = saved.data;
      checked = sheetDefinition.open(raw);
    }
    revision = saved.revision;
    initial = raw;
    sheetPanel.clearPictures?.();
    model = checked;
    doc = model.data;
    dirty();
    notice(
      manual
        ? "已保存。自定义翻译绑定已保留，请单独核对相应译文。"
        : localized
          ? "已保存到当前 Mod，中文翻译已同步。"
          : "已保存到当前 Mod",
    );
    if (pictures?.length) await loadReferences();
    if (mode === "form" || localized) render();
    return true;
  } catch (e) {
    notice(
      e.code === "MOD_DIRECTORY_REQUIRED"
        ? "请从绑定此 Mod 的会话打开文件，再保存修改。草稿已保留。"
        : /INVALID_TRANSLATION_TEXT/.test(e.message)
          ? "文字过长或包含翻译表无法保存的字符，草稿已保留。"
          : /LOCALIZATION_CONFLICT/.test(e.message)
            ? "翻译表中存在冲突，请核对后再保存。当前草稿已保留。"
            : e.code === "CONFLICT"
              ? "磁盘文件已被修改。当前草稿已保留，可复制源码后重新读取。"
              : "保存失败，草稿已保留。" + (e.message || e.code),
    );
  } finally {
    setBusy(false);
  }
}
function render() {
  if (mode === "form" && sheetPanel.refreshSection?.()) return;
  actions.length = 0;
  visibleRows = [];
  $("#mod-index").hidden = mode !== "form" || !canApply;
  $("#resolve").hidden = true;
  $("#form").classList.toggle("active", mode === "form");
  $("#code").classList.toggle("active", mode === "code");
  if (mode === "form") {
    try {
      main.innerHTML = sheetPanel.form();
      for (const row of visibleRows) row.paint();
      sheetPanel.mount();
      return;
    } catch (e) {
      console.error(e);
      notice("表单无法显示，已保留原始 ES3。");
      mode = "code";
    }
  }
  main.innerHTML =
    '<textarea id="source" spellcheck="false" aria-label="ES3 源码"></textarea>';
  const source = $("#source"),
    start = raw;
  source.value = start;
  source.oninput = () => {
    const newline = start.match(/\r\n|\n|\r/)?.[0] ?? "\n";
    raw = source.value.replaceAll("\n", newline);
    dirty();
  };
}
$("#form").onclick = async () => {
  if (mode === "form" || raw === undefined) return;
  try {
    parse();
  } catch (e) {
    notice(e.message);
    return;
  }
  setBusy(true);
  try {
    await loadReferences();
    mode = "form";
    render();
    notice("已读取源码草稿。");
  } finally {
    setBusy(false);
  }
};
$("#code").onclick = () => {
  if (mode === "code" || raw === undefined || showInvalidRow()) return;
  mode = "code";
  render();
};
$("#save").onclick = save;
$("#reload").onclick = () => {
  if (!changed) return load();
  const box = $("#resolve");
  box.hidden = false;
  box.innerHTML =
    "重新读取将放弃当前草稿。<button>放弃草稿并读取</button><button>取消</button>";
  box.firstElementChild.onclick = load;
  box.lastElementChild.onclick = () => (box.hidden = true);
};
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    save();
  }
});
main.addEventListener("input", (e) => {
  if (e.target.dataset.field) actions[e.target.dataset.field - 1](e.target);
});
main.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button) actions[button.dataset.action - 1]();
  const link = e.target.closest("[data-link]");
  if (link)
    go(link.dataset.link, JSON.parse(link.dataset.key), link.dataset.path);
});
