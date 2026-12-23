"use strict";
const characterBook = createCharacterBook(characterCandidates.explore);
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
  canList = false,
  busy = false,
  changed = false,
  initialized = false,
  encodeError = "";
const pending = new Map();
let serial = 0;
function post(message) {
  parent.postMessage(message, "*");
}
function request(type, params = {}) {
  const requestId = "character-" + ++serial;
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
    canList = !!msg.canList;
    $("#filename").textContent = msg.file.name;
    if (!initialized) {
      initialized = true;
      load();
    }
    return;
  }
  if (msg.type === "editor:fileChanged") {
    if (busy) return;
    if (changed) notice("磁盘文件已被修改，当前草稿已保留。");
    else load();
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
function dirty() {
  changed = initial !== raw || !!invalidRows.size || !!encodeError;
  post({ type: "editor:dirty", dirty: changed });
  $("#save").disabled = busy || !writable || !changed;
  $("#filename").classList.toggle("changed", changed);
  if (changed && $("#status").textContent === "已保存到当前 Mod")
    notice("有未保存的修改");
}
function sync() {
  try {
    raw = model.encode();
    encodeError = "";
  } catch (e) {
    encodeError = e.message;
    notice(encodeError);
  }
  dirty();
  const profile = $("#profile");
  if (profile) profile.innerHTML = preview();
  characterPanel.report();
}
function showInvalidRow() {
  if (encodeError) {
    notice(encodeError);
    return true;
  }
  if (!invalidRows.size) return false;
  const el = main.querySelector('[aria-invalid="true"]');
  characterPanel.reveal(el);
  el?.focus();
  notice("请修正标红的输入。");
  return true;
}
function setBusy(value) {
  busy = value;
  main.inert = busy;
  $("#add-local").inert = busy;
  $("#mod-index").inert = busy;
  for (const button of document.querySelectorAll("header button"))
    button.disabled = busy;
  $("#save").disabled = busy || !writable || !changed;
}
async function read(path) {
  const result = await request("readFile", path ? { path } : {});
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
  model = openCharacter(raw);
  doc = model.data;
  encodeError = "";
  invalidRows.clear();
}
async function load() {
  if (busy) return;
  setBusy(true);
  try {
    const file = await read();
    initial = raw = file.data;
    revision = file.revision;
    invalidRows.clear();
    encodeError = "";
    resetLocal();
    try {
      parse();
      await loadReferences(doc.Data.value);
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
  if (busy || !changed || !writable || !revision || showInvalidRow()) return;
  let checked;
  try {
    checked = openCharacter(raw);
    let previous;
    try {
      previous = openCharacter(initial).data;
    } catch {
      /* Repairing a previously unreadable source. */
    }
    if (previous) checkCharacterChanges(checked.data, previous);
  } catch (e) {
    notice(e.message);
    return;
  }
  setBusy(true);
  try {
    const saved = await request("save", { data: raw, baseRevision: revision });
    if (!saved.revision) throw Error("缺少保存版本，请重新读取。");
    revision = saved.revision;
    initial = raw;
    model = checked;
    doc = model.data;
    dirty();
    notice("已保存到当前 Mod");
    if (mode === "form") render();
  } catch (e) {
    notice(
      e.code === "CONFLICT"
        ? "磁盘文件已被修改。当前草稿已保留，可复制源码后重新读取。"
        : "保存失败，草稿已保留。" + (e.message || e.code),
    );
  } finally {
    setBusy(false);
  }
}
function render() {
  actions.length = 0;
  visibleRows = [];
  $("#add-local").hidden = canList || mode !== "form";
  $("#mod-index").hidden = mode !== "form" || !canList;
  $("#resolve").hidden = true;
  $("#form").classList.toggle("active", mode === "form");
  $("#code").classList.toggle("active", mode === "code");
  if (mode === "form") {
    try {
      main.innerHTML = characterPanel.form();
      for (const row of visibleRows) row.paint();
      characterPanel.mount();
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
    await loadReferences(doc.Data.value);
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
function preview() {
  const v = doc.Data.value;
  return (
    "<h2>" +
    esc(v.CharacterName?.InputText || "未命名人物") +
    " <code>" +
    esc(v.CharacterId) +
    "</code></h2>"
  );
}
function referenceField(parent, k, kind, r) {
  const label = kind === "model" ? "人物外观" : "敌方战技",
    n = visibleRows.length;
  const mem = (rowsFor(parent)[k] ??= { previous: parent[k] });
  const box = () => $("#ref-" + n),
    input = () => box().querySelector("input[data-field]");
  const row = characterPanel.draft(r, parent, k, mem, input, paint);
  function paint() {
    const el = input(),
      result = characterPanel.check(r, el.value, mem.good, parent);
    const bad = invalidRows.has(mem);
    el.setAttribute("aria-invalid", String(bad));
    const status = box().querySelector("output");
    status.className = bad ? "bad" : "warn";
    status.textContent = mem.recovered || result.message;
    box().querySelector("select").value = bad ? "" : String(parent[k] ?? "");
    box().querySelector(".links").innerHTML = bad
      ? ""
      : links(r, parent[k], parent);
  }
  visibleRows.push({ ...row, paint });
  const act = actions.push((el) => {
    if (el.tagName === "SELECT") {
      if (!el.value) return;
      input().value = el.value;
      row.change(input());
      row.settle();
    } else row.change(el);
  });
  const options = characterPanel
    .listOptions(kind)
    .map(
      ([id, name, source]) =>
        '<option value="' +
        esc(id) +
        '">' +
        esc(source + " · " + name + " · " + id) +
        "</option>",
    )
    .join("");
  return (
    '<div class="field reference" id="ref-' +
    n +
    '"><span><strong>' +
    label +
    "</strong><code>" +
    esc(r.short) +
    "</code><small>" +
    esc(r.help) +
    "</small></span><div>" +
    '<input type="search" aria-label="筛选' +
    label +
    '" placeholder="搜索名称、编号或来源"><select data-field="' +
    act +
    '" aria-label="选择' +
    label +
    '"><option value="">手动输入…</option>' +
    options +
    "</select>" +
    '<input aria-label="' +
    label +
    '" data-field="' +
    act +
    '" value="' +
    esc(mem.bad ?? parent[k] ?? "") +
    '"><output aria-live="polite"></output><div class="links"></div>' +
    btn("恢复原值", () => {
      mem.good = mem.previous;
      input().value = mem.previous ?? "";
      row.change(input());
      row.settle();
    }) +
    "</div></div>"
  );
}
