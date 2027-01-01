// Use current, unsaved steps for outgoing links and the candidate index for
// other rooms. Opening a link is the only way to edit the destination.
function mountAreaLinks(host, item) {
  host.replaceChildren();
  const room = doc.Data.value;
  function show(row, key, note, hint = false) {
    const name = row?.name || key;
    const text = hint ? note + " · " + name : name + " · " + note;
    const link = document.createElement(row ? "button" : "small");
    link.textContent = row ? text + " ↗" : text + "（当前模组中未找到）";
    host.append(link);
    if (!row) return;
    link.onclick = () => go("room", key, row.file);
    if (!canApply || !item || hint) return;
    const preview = document.createElement("details"), title = document.createElement("summary");
    const branch = row.scenes?.[0]?.branch ?? 0;
    title.textContent = "预览房间 · 分支 " + branch;
    preview.append(title);
    host.append(preview);
    preview.ontoggle = async () => {
      if (!preview.open) return;
      preview.ontoggle = null;
      const picture = document.createElement("div");
      picture.textContent = "正在读取房间画面…";
      preview.append(picture);
      const result = await query("get_story_picture", { file: row.file, branch }).catch(() => null);
      if (!result?.data) {
        picture.textContent = "没有可用的房间画面。可以打开房间查看。";
        return;
      }
      const image = new Image();
      image.alt = row.name || key;
      image.style.width = "100%";
      image.src = "data:image/png;base64," + result.data;
      picture.replaceChildren(image);
    };
  }
  if (!item) {
    const heading = document.createElement("h3");
    heading.textContent = "哪些房间能进入这里";
    host.append(heading);
    let found = false;
    for (const row of project?.rows ?? []) {
      if (row.table !== "Room" || row.module !== room.ModuleKey) continue;
      for (const link of row.travel ?? []) if (link.key === room.RoomKey) {
        show(row, row.key, link.title || "房间事件");
        found = true;
      }
    }
    if (!found) host.append("当前模组的其他房间中没有找到进入这里的事件。");
    return;
  }
  const component = item.c;
  function target(key, note, hint) {
    const rows = projectRows("room", key);
    if (!rows.length) show(null, key, note, hint);
    for (const row of rows) show(row, key, note, hint);
  }
  for (const { key, spawn } of mapTravel({ components: [component] }))
    target(key, spawn ? "落脚点 " + spawn : "默认入口");
  if (component.NodeType === 3 && component.NextMapKey)
    target(component.NextMapKey, "仅用于地点提示", true);
}
