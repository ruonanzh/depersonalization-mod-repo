function extraUses(parent, value) {
  const list = document.createElement("details"), summary = document.createElement("summary");
  list.className = "extra-uses";
  const links = document.createElement("div");
  links.className = "clipbar";
  const types = { Room: "房间", SceneTemplate: "场景模板", Item: "物品", CommonBattleEffectShow: "通用战斗演出", Module: "模组总览" };
  for (const sheet of Object.values(profileSheets)) types[sheet.table] = sheet.title;
  let count = 0;
  for (const row of project?.rows || []) {
    if (!row.extraUses) continue;
    for (const use of row.extraUses) {
      if (use.name !== value.EffectName) continue;
      const button = document.createElement("button");
      const time = use.loop ? "循环播放" : use.duration > 0 ? use.duration + " 秒" : "";
      button.textContent = [types[row.table], row.name || row.key, use.title, use.clip && "动画段「" + use.clip + "」", time]
        .filter(Boolean).join(" · ") + " ↗";
      button.onclick = async () => {
        try {
          await request("openFile", { path: row.file });
        } catch (e) {
          if (e?.code !== "CANCELLED") notice("未能打开文件。请刷新可选内容后再试。");
        }
      };
      links.append(button);
      count++;
    }
  }
  summary.textContent = "当前模组使用位置 · " + count + " 处";
  if (!count) links.textContent = "在当前可读取的文件中没有找到引用。";
  list.append(summary, links);
  parent.append(list);
}
