"use strict";
const config = configRoot;
const local = {},
  locations = new Map();
let index;
// Match GameHelper.UniqueKeyToInt using the browser build of uuid's MD5.
function uniqueKeyToInt(key) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(key);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const digest = itemHash(encoder.encode(btoa(binary)));
  return new DataView(digest.buffer, digest.byteOffset).getInt32(0, true);
}
let project;
const tableFor = (kind, ref) =>
  ref.resource
    ? "resource:" + ref.resource
    : kind === "clue"
      ? "clue"
      : ref.page;
function projectRows(kind, key) {
  const ref = sheetBook.types[kind];
  return (project?.matches(tableFor(kind, ref), key) ?? []).filter(
    (row) => kind !== "clue" || row.module === $("#module").value,
  );
}
function projectChoices() {
  resetLocal();
  const blocked = new Map();
  for (const [kind, ref] of Object.entries(sheetBook.types)) {
    for (const [key] of project.tables.get(tableFor(kind, ref)) ?? []) {
      const row = projectRows(kind, key)[0];
      if (!row) continue;
      if (
        !ref.resource &&
        kind !== "clue" &&
        kind !== "person" &&
        row.declared === undefined
      )
        continue;
      if (!project.selectable(tableFor(kind, ref), key)) {
        if (!blocked.has(kind)) blocked.set(kind, new Set());
        blocked.get(kind).add(key);
        continue;
      }
      if (kind !== "model" && kind !== "clue" && !ref.resource && !int32(key))
        continue;
      register(kind, key, row.name || String(key), row.file, row.itemType);
    }
  }
  // A covered local combat record shadows the same ID from both snapshots.
  const available = {};
  for (const source of ["base", "MDJX"]) {
    const values = { ...sheetSnapshot[source].values };
    for (const [kind, ids] of blocked)
      values[kind] = values[kind].filter(([id]) => !ids.has(id));
    available[source] = { values };
  }
  index = sheetBook.candidates(available, local);
}
async function refresh() {
  const { rows, unreadable } = await query("get_candidates");
  const next = new ModIndex();
  for (const row of rows) next.add(row);
  next.unreadable = unreadable;
  project = next;
  const modules = [
    ...new Set(
      project.rows.filter((r) => r.table === "clue").map((r) => r.module),
    ),
  ];
  const select = $("#module"),
    old = select.value;
  select.replaceChildren(
    new Option("选择线索所属模块", ""),
    ...modules.map((m) => new Option(m, m)),
  );
  select.hidden = !sheetBook.types.clue || !modules.length;
  select.value = modules.includes(old)
    ? old
    : modules.length === 1
      ? modules[0]
      : "";
  projectChoices();
  $("#coverage").textContent =
    "当前 Mod · " +
    project.rows.length +
    " 条记录和资源" +
    (project.unreadable.length
      ? " · " + project.unreadable.length + " 处未读取，索引不完整"
      : "");
  $("#coverage").title = project.unreadable.join("\n");
}
$("#refresh").onclick = async () => {
  if (busy || showInvalidRow()) return;
  setBusy(true);
  try {
    await refresh();
    render();
    notice("候选已刷新，当前草稿已保留。");
  } catch {
    notice("候选刷新失败，已保留原有候选和当前草稿。请稍后重试。");
  } finally {
    setBusy(false);
  }
};
$("#module").onchange = () => {
  projectChoices();
  render();
};
function resetLocal() {
  locations.clear();
  for (const kind of Object.keys(sheetBook.types)) local[kind] = [];
  index = sheetBook.candidates(sheetSnapshot, local);
}
function register(kind, key, name, path, itemType) {
  const id = kind + ":" + key;
  if (!locations.has(id)) local[kind].push([key, name, itemType]);
  locations.set(id, path);
}
function segment(s) {
  return (
    typeof s === "string" &&
    s.trim() === s &&
    !!s &&
    !/[/\\:\0]/.test(s) &&
    s !== "." &&
    s !== ".."
  );
}
function pathFor(kind, key, filename) {
  const ref = sheetBook.types[kind];
  if (!ref) return;
  if (ref.resource) return config + "InternalConfigure.txt";
  if (kind === "clue")
    return segment(filename)
      ? config + "GameModules/" + filename + "/ModuleForm.txt"
      : undefined;
  const stem = filename || String(key);
  if (segment(stem)) return config + "Game/" + ref.page + "/" + stem + ".txt";
}
async function probe(kind, key, path, provided) {
  if (!path) return false;
  const { data } = provided ?? (await read(path)),
    ref = sheetBook.types[kind];
  if (ref.resource) {
    const registry =
      parseCompatibleEs3(data)?.ResourceReferenceConfigure?.value;
    for (const name of Object.keys(sheetBook.types).filter(
      (k) => sheetBook.types[k].resource,
    )) {
      const type = sheetBook.types[name].resource;
      const rows = resourceRows(registry, type);
      for (const row of rows)
        if (
          typeof row?.Key === "string" &&
          row.Key &&
          typeof row.Path === "string" &&
          row.Path
        )
          register(name, row.Key, row.Path, path);
      if (ref.resource === type && typeof key === "string")
        return rows.some((row) => row?.Key === key && row.Path);
    }
    return locations.has(kind + ":" + key);
  }
  if (kind === "clue") {
    const rows =
      parseCompatibleEs3(data)?.ModuleRecord?.value?.ChaptClueConfigs;
    if (!Array.isArray(rows) || !rows.some((row) => row?.ClueKey === key))
      return false;
    for (const [old] of local.clue) locations.delete("clue:" + old);
    local.clue = [];
    for (const row of rows)
      if (row?.ClueKey) register(kind, row.ClueKey, row.ClueKey, path);
    return true;
  }
  const name = matchRecord(kind, key, data);
  if (name === undefined) return false;
  register(kind, key, name, path);
  return true;
}
async function loadReferences(value) {
  if (canApply) {
    try {
      await refresh();
    } catch {
      project = new ModIndex();
      project.unreadable.push(config);
      $("#module").hidden = true;
      $("#coverage").textContent =
        "暂时无法读取当前 Mod 的候选，请点击刷新重试。";
      $("#coverage").title = "";
    }
    return;
  }
  const jobs = new Map();
  function walk(v, path, owner) {
    if (Array.isArray(v)) {
      for (const x of v) walk(x, path + "[]", owner);
      return;
    }
    if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v))
        walk(child, path ? path + "." + k : k, v);
      return;
    }
    const r = sheetBook.field(path);
    if (!v || r?.control !== "reference") return;
    const ref = sheetBook.target(r, owner);
    if (!ref || ref.resource || ref.kind === "clue") return;
    const pathToRead =
      locations.get(ref.kind + ":" + v) ?? pathFor(ref.kind, v);
    if (pathToRead) jobs.set(pathToRead, [ref.kind, v, pathToRead]);
  }
  walk(value, "");
  const registryKind = Object.keys(sheetBook.types).find(
    (k) => sheetBook.types[k].resource,
  );
  if (registryKind)
    jobs.set("registry", [registryKind, null, pathFor(registryKind)]);
  const queue = jobs.values();
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (const job of queue)
        try {
          await probe(...job);
        } catch {
          /* Optional local target may be absent. */
        }
    }),
  );
  index = sheetBook.candidates(sheetSnapshot, local);
}
function links(r, key, owner) {
  if (r.control !== "reference" || key === null || key === "") return "";
  if (r.zeroUnset && key === 0) return "";
  const ref = sheetBook.target(r, owner);
  if (
    !ref ||
    (ref.resource && ![0, ref.resource].includes(owner.ReferenceType))
  )
    return "";
  const id = ref.kind + ":" + key;
  const label = locations.has(id) ? "打开当前 Mod" : "查找当前 Mod";
  const files = [...new Set(projectRows(ref.kind, key).map((row) => row.file))];
  const hits = index
    .matches(ref.kind, key)
    .filter((hit) => hit.source !== "Mod");
  const info = hits
    .map(
      (hit) =>
        '<small class="origin">' +
        esc(hit.label + " · " + (hit.title || key)) +
        "（只读）</small>",
    )
    .join("");
  if (
    !files.length &&
    canApply &&
    project &&
    !project.unreadable.length &&
    ref.kind === "clue" &&
    !$("#module").value &&
    !$("#module").hidden
  )
    return '<small class="origin">请先选择线索所属模块。</small>';
  if (!files.length && canApply && project && !project.unreadable.length)
    return (
      info || '<small class="origin">暂未找到对应记录，可保留当前值。</small>'
    );
  const localButton = files.length
    ? files
        .map(
          (file, i) =>
            '<button data-link="' +
            ref.kind +
            '" data-key="' +
            esc(JSON.stringify(key)) +
            '" data-path="' +
            esc(file) +
            '">' +
            (files.length === 1
              ? "打开当前 Mod"
              : "打开第 " + (i + 1) + " 个文件") +
            " ↗</button>",
        )
        .join(" ")
    : '<button data-link="' +
      ref.kind +
      '" data-key="' +
      esc(JSON.stringify(key)) +
      '">' +
      label +
      " ↗</button>";
  return info + localButton;
}
async function go(kind, key, exactPath, filename) {
  if (busy) return;
  const box = $("#resolve");
  const path =
    exactPath ||
    (!filename && locations.get(kind + ":" + key)) ||
    pathFor(kind, key, filename);
  setBusy(true);
  try {
    if (canApply && !filename) {
      await refresh();
      const files = [...new Set(projectRows(kind, key).map((row) => row.file))];
      if (!files.includes(path)) {
        render();
        if (files.length) {
          notice("目标路径已变更，已刷新候选。请重新选择。");
          return;
        }
      }
      if (!files.includes(path)) {
        notice(
          project.unreadable.length
            ? "部分文件未能读取，请刷新当前 Mod 候选后再试。"
            : "当前 Mod 没有对应记录，已刷新候选。",
        );
        return;
      }
    }
    if (canApply) {
      const fresh = new ModIndex();
      fresh.ingest(path, (await read(path)).data);
      if (!fresh.first(tableFor(kind, sheetBook.types[kind]), key))
        throw Error();
    } else {
      if (!(await probe(kind, key, path))) throw Error();
      index = sheetBook.candidates(sheetSnapshot, local);
    }
    // The host owns the unsaved-changes dialog and may cancel navigation.
    await request("openFile", { path });
  } catch (e) {
    if (e?.code === "CANCELLED") return;
    const clue = kind === "clue";
    box.hidden = false;
    box.innerHTML =
      "<p>未能打开当前 Mod 的" +
      esc(sheetBook.types[kind].label) +
      " · " +
      esc(key) +
      "。请核对文件和记录键。</p>" +
      (canApply || sheetBook.types[kind].resource
        ? ""
        : '<input aria-label="目标文件" placeholder="' +
          (clue ? "模块目录名" : "文件名，不含 .txt") +
          '"><button id="retry">核对并打开</button>') +
      '<button id="dismiss">关闭</button>';
    if ($("#retry"))
      $("#retry").onclick = () =>
        go(kind, key, undefined, box.querySelector("input").value);
    $("#dismiss").onclick = () => (box.hidden = true);
    box.scrollIntoView({ block: "center" });
  } finally {
    setBusy(false);
  }
}
resetLocal();
for (const [kind, ref] of Object.entries(sheetBook.types)) {
  if (!ref.resource) $("#table").add(new Option(ref.label, kind));
}
$("#lookup").onclick = async () => {
  if (busy || mode !== "form" || showInvalidRow()) return;
  const kind = $("#table").value;
  const stem = $("#stem")
    .value.trim()
    .replace(/\.txt$/i, "");
  if (!segment(stem)) return notice("请填文件名或模块目录名，不含路径。");
  const path = pathFor(kind, null, stem);
  setBusy(true);
  try {
    const file = await read(path);
    const parsed = parseCompatibleEs3(file.data);
    const value = parsed?.Data?.value;
    const key =
      kind === "clue"
        ? parsed?.ModuleRecord?.value?.ChaptClueConfigs?.[0]?.ClueKey
        : value && modRecordKey(sheetBook.types[kind].page, value);
    if (kind === "person" && String(key) !== stem)
      return notice("人物编号与文件名不一致。");
    if (
      (["model", "clue"].includes(kind)
        ? typeof key !== "string" || !key
        : !int32(key)) ||
      !(await probe(kind, key, path, file))
    )
      return notice("无法核实该记录的编号或键名。");
    index = sheetBook.candidates(sheetSnapshot, local);
    render();
    notice(
      "已添加 " +
        index.matches(kind, key).find((h) => h.source === "Mod").title,
    );
  } catch {
    notice("无法读取 " + path + "，请核对文件名和类别。");
  } finally {
    setBusy(false);
  }
};
