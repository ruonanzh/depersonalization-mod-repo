"use strict";
let index = sheetBook.candidates(sheetSnapshot);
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
function projectRows(kind, key, source = project) {
  const ref = sheetBook.types[kind];
  return (source?.matches(tableFor(kind, ref), key) ?? []).filter((row) => {
    if (kind === "sceneBattle") return row.battleRoom;
    if (kind === "room")
      return (
        (!sheetBook.types.sceneBattle || !row.battleRoom) &&
        (!doc.Data.value.ModuleKey ||
          !row.module ||
          row.module === doc.Data.value.ModuleKey)
      );
    return kind !== "clue" || row.module === $("#module").value;
  });
}
function projectChoices() {
  const local = {};
  const blocked = new Map();
  for (const [kind, ref] of Object.entries(sheetBook.types)) {
    local[kind] = [];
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
      if (
        ![
          "model",
          "clue",
          "room",
          "speaker",
          "sceneBattle",
          "sceneTemplate",
          "extraAnim",
        ].includes(kind) &&
        !ref.resource &&
        !int32(key)
      )
        continue;
      local[kind].push([key, ref.resource ? "" : row.name, row.itemType]);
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
  const { rows, unreadable, uses, focus } = await query("get_candidates");
  const next = new ModIndex();
  next.taskUses = uses;
  next.eventFocus = focus;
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
    notice("可选内容已刷新，当前草稿已保留。");
  } catch {
    notice("可选内容刷新失败，已保留原列表和当前草稿。请稍后重试。");
  } finally {
    setBusy(false);
  }
};
$("#module").onchange = () => {
  projectChoices();
  render();
};
async function loadReferences() {
  try {
    if (canApply) {
      await refresh();
      return;
    }
  } catch {
    $("#coverage").textContent =
      "暂时无法读取当前 Mod 的可选内容，请点击「刷新可选内容」重试。";
    $("#coverage").title = "";
  }
  project = new ModIndex();
  $("#module").hidden = true;
  index = sheetBook.candidates(sheetSnapshot);
}
function links(r, key, owner) {
  if (r.control !== "reference" || key === null || key === "") return "";
  if ((r.zeroUnset && key === 0) || key === r.unset) return "";
  const ref = sheetBook.target(r, owner);
  if (
    !ref ||
    (ref.resource && ![0, ref.resource].includes(owner.ReferenceType))
  )
    return "";
  const files = [...new Set(projectRows(ref.kind, key).map((row) => row.file))];
  const hits = index
    .matches(ref.kind, key)
    .filter((hit) => hit.source !== "Mod");
  const info = hits
    .map(
      (hit) =>
        '<small class="origin">' +
        esc(sheetArt.choice(hit.key, hit.title, hit.label)) +
        "</small>",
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
  if (!files.length)
    return (
      info || '<small class="origin">暂未找到对应记录，可保留当前值。</small>'
    );
  const localButton = files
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
    .join(" ");
  return info + localButton;
}
async function go(kind, key, path) {
  if (busy) return;
  setBusy(true);
  try {
    const fresh = new ModIndex();
    try {
      fresh.ingest(path, (await read(path)).data);
    } catch {
      // A renamed or deleted target needs a new lookup.
    }
    if (!projectRows(kind, key, fresh).length) {
      await refresh();
      render();
      notice(
        projectRows(kind, key).length
          ? "目标路径已变更，已刷新可选内容。请重新选择。"
          : project.unreadable.length
            ? "部分文件未能读取，请点击「刷新可选内容」后再试。"
            : "当前 Mod 没有对应记录，已刷新可选内容。",
      );
      return;
    }
    await request("openFile", { path });
  } catch (e) {
    if (e?.code !== "CANCELLED")
      notice(
        "未能打开当前 Mod 的" +
          sheetBook.types[kind].label +
          " · " +
          key +
          "。请点击「刷新可选内容」后再试。",
      );
  } finally {
    setBusy(false);
  }
}
