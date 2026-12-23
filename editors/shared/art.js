"use strict";
const sheetArt = (() => {
  const demo = typeof sheetDefinition === "undefined";
  let draft = "",
    source = "",
    open = false,
    pending = false,
    message = "";
  const cache = new WeakMap();
  function choice(value, title, source, i) {
    const text = String(title || value || "")
      .split(/[\\/]/)
      .at(-1);
    const name = text.replace(/_+/g, " ").trim() || "选项 " + (i + 1);
    return [
      source === "Mod" ? "当前 Mod" : source,
      name,
      typeof value === "number" && String(value) !== name ? value : "",
    ]
      .filter((x) => x !== "")
      .join(" · ");
  }
  function slot(path, rules, owner, value) {
    const own =
      path === "CharacterIconReference.Key" || path === "IconPathReference.Key";
    const r = rules.field(path);
    const kind =
      r?.control === "reference" ? rules.target(r, owner)?.kind : null;
    if (!own && (!kind || !value)) return "";
    let image;
    if (!demo && project) {
      if (own)
        image = {
          type: owner.ReferenceType || rules.types[kind]?.resource,
          key: value,
        };
      else {
        const rows = projectRows(kind, value);
        const source = index.matches(kind, value)[0]?.source;
        if (source === "Mod")
          image = rows.length === 1 ? rows[0].icon : undefined;
        else if (source && ["item", "person", "buff"].includes(kind))
          image = { source, table: rules.types[kind].page, id: value };
      }
    }
    const sample =
      demo && typeof sampleArt === "function" ? sampleArt(kind, value) : "";
    if (!own && !image && !sample) return "";
    const row =
      image?.key && project.matches("resource:" + image.type, image.key).at(-1);
    let file = "";
    if (row && /^\.png$/i.test(row.extension)) {
      const parts = row.path.split(/[\\/]/);
      if (
        parts.every(
          (p) => p && p !== "." && p !== ".." && !/[:\x00-\x1f]/.test(p),
        )
      )
        file = "Project_Depersonal/Assets/" + parts.join("/") + row.extension;
    }
    const reference =
      !demo && canPreview && (image?.key || image?.source) && !row
        ? JSON.stringify(image)
        : "";
    const alt = own
      ? path.startsWith("Character")
        ? "人物头像"
        : "物品图标"
      : index.matches(kind, value)[0]?.title || "关联图片";
    return (
      '<div class="art"><div class="art-row"><div class="art-figure"><span class="thumbnail" data-image="' +
      esc(file) +
      '" data-preview="' +
      esc(reference) +
      '" aria-label="' +
      esc(alt) +
      '">' +
      (sample || "暂无预览") +
      "</span>" +
      (sample ? "<small>示例图</small>" : "") +
      "</div>" +
      (own && (demo || writable)
        ? '<button data-art-toggle aria-expanded="' +
          open +
          '">生成或替换图片</button>'
        : "") +
      "</div></div>"
    );
  }
  async function show(el) {
    const { image: path, preview: reference } = el.dataset;
    if (!cache.has(project)) cache.set(project, new Map());
    const files = cache.get(project);
    const key = path || reference;
    if (!files.has(key))
      files.set(
        key,
        path
          ? request("readFile", { path })
          : request("previewImage", { reference }),
      );
    try {
      const file = await files.get(key);
      if (!file.data || file.encoding !== "base64" || file.mime !== "image/png")
        return;
      const img = new Image();
      img.alt = el.getAttribute("aria-label");
      img.src = "data:image/png;base64," + file.data;
      await img.decode();
      if (el.isConnected) el.replaceChildren(img);
    } catch {
      files.delete(key);
      /* A missing or unreadable preview never changes the selection. */
    }
  }
  let observer;
  function mount(main) {
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting && entry.target.isConnected) {
            observer.unobserve(entry.target);
            show(entry.target);
          }
      },
      { rootMargin: "160px" },
    );
    for (const el of main.querySelectorAll(".thumbnail[data-image]")) {
      if (el.dataset.image) show(el);
      else if (el.dataset.preview) observer.observe(el);
    }
    const toggle = main.querySelector("[data-art-toggle]");
    if (!toggle) return;
    const panel = document.createElement("div");
    panel.className = "art-panel";
    panel.innerHTML =
      "<small>" +
      (demo
        ? "这是示例，可以试填，内容不会发送。"
        : "发送到当前 Mod 的聊天。先看预览，确认后再换图。") +
      "</small>" +
      '<textarea aria-label="生成提示词" placeholder="描述你想要的图片，例如银色顶针，透明背景"></textarea><button data-art-send="generate">生成候选图</button>' +
      '<input aria-label="图片来源" placeholder="选择图片或粘贴图片链接"><button data-pick>选择图片</button> <button data-art-send="replace">替换图片</button><output role="status"></output>';
    toggle.closest(".art").append(panel);
    panel.hidden = !open;
    toggle.onclick = () => {
      open = !open;
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", open);
    };
    const text = panel.querySelector("textarea"),
      url = panel.querySelector("input");
    text.value = draft;
    url.value = source;
    function update(status) {
      message = status;
      const current = main.querySelector(".art-panel");
      if (!current) return;
      current.querySelector("output").textContent = message;
      for (const b of current.querySelectorAll("button")) b.disabled = pending;
    }
    update(message);
    text.oninput = () => {
      draft = text.value;
      update("");
    };
    url.oninput = () => {
      source = url.value;
      update("");
    };
    panel.querySelector("[data-pick]").onclick = async () => {
      if (demo) {
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "image/*";
        picker.onchange = () => {
          if (picker.files.length) {
            source = url.value = picker.files[0].name;
            update("");
          }
        };
        picker.click();
        return;
      }
      try {
        const picked = await request("pickImage");
        if (picked.path) {
          source = url.value = picked.path;
          update("");
        }
      } catch (e) {
        if (e.code !== "CANCELLED") update("无法选择图片，请重试或粘贴链接。");
      }
    };
    for (const b of panel.querySelectorAll("[data-art-send]"))
      b.onclick = async () => {
        const generate = b.dataset.artSend === "generate";
        if (pending) return;
        if (!(generate ? draft : source).trim())
          return update(
            generate ? "请先描述你想要的图片。" : "请先选择图片或粘贴链接。",
          );
        if (demo) return update("这是示例，内容未发送。");
        if (!writable) return update("当前文件只读，无法发送。");
        const v = doc.Data.value,
          item = sheetDefinition.id === "item",
          kind = item ? "物品" : "人物",
          usage = item ? "物品图标" : "人物头像",
          id = item ? itemEffectiveId(v) : v.CharacterId;
        if (id == null) return update("请先确认编号。");
        const name =
          (item ? v.ItemName : v.CharacterName)?.InputText || "未命名" + kind;
        const target =
          "当前 Mod 的" +
          $("#filename").textContent +
          "中「" +
          name +
          "」（" +
          kind +
          "，编号 " +
          id +
          "）";
        const prompt =
          (generate
            ? "请为" + target + "生成" + usage + "候选图。要求：" + draft.trim()
            : "请用我提供的图片替换" +
              target +
              "的" +
              usage +
              "。图片来源：" +
              source.trim()) +
          "。请先展示预览，等我确认后再应用，不要改动其他记录。";
        pending = true;
        update("正在发送…");
        try {
          await request("sendPrompt", { text: prompt });
          pending = false;
          update("已发送，请在聊天中查看预览。");
        } catch {
          pending = false;
          update("发送失败，内容已保留，请重试。");
        }
      };
  }
  function missing(table, v, rules) {
    const field =
      table === "Item" ? "IconPathReference" : "CharacterIconReference";
    if (v[field] && Object.hasOwn(v[field], "Key")) return "";
    return slot(field + ".Key", rules, {}, null);
  }
  return { slot, mount, choice, missing };
})();
