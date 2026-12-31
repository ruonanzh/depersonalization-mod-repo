function extraStudio(profile, v, selected, choose) {
  $("#extraStudio")?.remove();
  $("nav.jump")?.setAttribute("hidden", "");
  $("#group-1")?.setAttribute("hidden", "");
  const studio = document.createElement("section");
  studio.id = "extraStudio";
  profile.after(studio);
  const clips = v.AnimationList || [];
  const current = clips[selected];
  const menu = document.createElement("aside");
  studio.append(menu);
  menu.innerHTML = `
    <h3>动画段</h3>
    <div class="extra-list"></div>
    <label>默认动画段<select id="extraDefault"></select></label>
    <small>只有一段时，留空也会播放。有多段时，选好默认播放哪一段。</small>
    <div class="extra-actions"><button>添加动画段</button><button>改名</button><button>删除</button></div>
    <div class="extra-change" hidden></div>`;
  const list = menu.querySelector(".extra-list");
  const start = menu.querySelector("select");
  start.add(new Option("未指定", ""));
  for (const [i, clip] of clips.entries()) {
    const button = document.createElement("button");
    const name = clip.AnimName || "未命名动画段 " + (i + 1);
    button.textContent = name + " · " + (clip.ExtraAnims?.length || 0) + " 帧";
    button.setAttribute("aria-pressed", i === selected);
    button.onclick = () => choose(i);
    list.append(button);
    if (clip.AnimName) start.add(new Option(name, name));
  }
  if (v.DefaultPlayAnim && !clips.some(c => c.AnimName === v.DefaultPlayAnim))
    start.add(new Option(v.DefaultPlayAnim + "（未找到）", v.DefaultPlayAnim));
  start.value = v.DefaultPlayAnim || "";
  start.disabled = !writable || !current;
  start.onchange = () => choose(selected, () => v.DefaultPlayAnim = start.value);
  const [add, rename, remove] = menu.querySelectorAll(".extra-actions button");
  add.disabled = !writable;
  rename.disabled = remove.disabled = !writable || !current;
  const panel = menu.querySelector(".extra-change");
  function edit(what) {
    const deleting = what === remove;
    panel.hidden = false;
    panel.innerHTML = `
      ${deleting ? "<p>删除这段动画和它的全部帧？保留原图片。</p>" : '<label>动画段名称<input></label>'}
      ${what === add ? "" : "<small>如果其他文件指定了这段动画，请在使用处同步修改。</small>"}
      <div class="extra-actions"><button>确认${what === add ? "添加" : what.textContent}</button><button>取消</button></div>
      <small role="status"></small>`;
    const input = panel.querySelector("input");
    if (what === rename) input.value = current.AnimName || "";
    input?.focus();
    const [ok, cancel] = panel.querySelectorAll("button");
    cancel.onclick = () => panel.hidden = true;
    ok.onclick = () => {
      const name = input?.value.trim();
      if (!deleting && (!name || clips.some(c => c.AnimName === name && (what === add || c !== current)))) {
        panel.lastElementChild.textContent = name ? "已有同名动画段，请换一个名称。" : "请填写动画段名称。";
        return;
      }
      if (what === add) return choose(clips.length, () => {
        (v.AnimationList ??= []).push(sheetBook.newEntry("AnimationList", name, { character: v }));
      });
      choose(deleting ? Math.max(0, selected - 1) : selected, () => {
        if (v.DefaultPlayAnim && v.DefaultPlayAnim === current.AnimName)
          v.DefaultPlayAnim = deleting ? "" : name;
        if (deleting) clips.splice(selected, 1);
        else current.AnimName = name;
      });
    };
  }
  for (const button of [add, rename, remove]) button.onclick = () => edit(button);
  extraUses(menu, v);
  if (!current) studio.insertAdjacentHTML("beforeend", "<p>先添加一段动画，再选择图片或批量导入 PNG。</p>");
  return studio;
}
