"use strict";
const config = "Project_Depersonal/Assets/Resources/Config/";
const local = {},
  locations = new Map();
let index;
function resetLocal() {
  locations.clear();
  for (const kind of Object.keys(characterBook.types)) local[kind] = [];
  index = characterBook.candidates(characterCandidates, local);
}
function register(kind, key, name, path) {
  const id = kind + ":" + key;
  if (!locations.has(id)) local[kind].push([key, name]);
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
  const ref = characterBook.types[kind];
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
    ref = characterBook.types[kind];
  if (ref.resource) {
    const registry =
      parseCompatibleEs3(data)?.ResourceReferenceConfigure?.value;
    for (const name of ["portrait", "prefab"]) {
      const type = characterBook.types[name].resource;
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
    const r = characterBook.field(path);
    if (!v || r?.control !== "reference") return;
    const ref = characterBook.target(r, owner);
    if (!ref || ref.resource || ref.kind === "clue") return;
    const pathToRead =
      locations.get(ref.kind + ":" + v) ?? pathFor(ref.kind, v);
    if (pathToRead) jobs.set(pathToRead, [ref.kind, v, pathToRead]);
  }
  walk(value, "");
  jobs.set("registry", ["portrait", null, pathFor("portrait")]);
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
  index = characterBook.candidates(characterCandidates, local);
}
function links(r, key, owner) {
  if (r.control !== "reference" || key === null || key === "") return "";
  const ref = characterBook.target(r, owner);
  if (
    !ref ||
    (ref.resource && ![0, ref.resource].includes(owner.ReferenceType))
  )
    return "";
  const id = ref.kind + ":" + key;
  const label = locations.has(id) ? "打开当前 Mod" : "查找当前 Mod";
  const localButton =
    '<button data-link="' +
    ref.kind +
    '" data-key="' +
    esc(JSON.stringify(key)) +
    '">' +
    label +
    " ↗</button>";
  return (
    localButton +
    index
      .matches(ref.kind, key)
      .filter((h) => h.source !== "Mod")
      .map(
        (h) =>
          '<details class="origin"><summary>' +
          esc(h.label + " · " + h.title) +
          "</summary><code>" +
          esc(characterCandidates[h.source].files[ref.kind]?.[key] ?? key) +
          "</code></details>",
      )
      .join("")
  );
}
async function go(kind, key, filename) {
  if (busy) return;
  const box = $("#resolve");
  const path =
    (!filename && locations.get(kind + ":" + key)) ||
    pathFor(kind, key, filename);
  setBusy(true);
  try {
    if (!(await probe(kind, key, path))) throw Error();
    index = characterBook.candidates(characterCandidates, local);
    // The host owns the unsaved-changes dialog and may cancel navigation.
    await request("openFile", { path });
  } catch (e) {
    if (e?.code === "CANCELLED") return;
    const clue = kind === "clue";
    box.hidden = false;
    box.innerHTML =
      "<p>未能打开当前 Mod 的" +
      esc(characterBook.types[kind].label) +
      " · " +
      esc(key) +
      "。请核对文件和记录键。</p>" +
      (characterBook.types[kind].resource
        ? ""
        : '<input aria-label="目标文件" placeholder="' +
          (clue ? "模块目录名" : "文件名，不含 .txt") +
          '"><button id="retry">核对并打开</button>') +
      '<button id="dismiss">关闭</button>';
    if ($("#retry"))
      $("#retry").onclick = () =>
        go(kind, key, box.querySelector("input").value);
    $("#dismiss").onclick = () => (box.hidden = true);
    box.scrollIntoView({ block: "center" });
  } finally {
    setBusy(false);
  }
}
resetLocal();
for (const [kind, ref] of Object.entries(characterBook.types)) {
  if (!ref.resource)
    $("#table").add(new Option(ref.label + " · " + ref.page, kind));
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
        : value?.[
            { model: "ModelName", person: "CharacterId", item: "ItemId" }[
              kind
            ] ?? "Id"
          ];
    if (kind === "item" && value?.UniqueKey)
      return notice("此物品使用 UniqueKey，当前无法离线核实有效编号。");
    if (kind === "person" && String(key) !== stem)
      return notice("人物编号与文件名不一致。");
    if (
      (["model", "clue"].includes(kind)
        ? typeof key !== "string" || !key
        : !int32(key)) ||
      !(await probe(kind, key, path, file))
    )
      return notice("无法核实该记录的编号或键名。");
    index = characterBook.candidates(characterCandidates, local);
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
