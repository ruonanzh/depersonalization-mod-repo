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
  // GlobalRoleAttrs IDs in MOD_GlobalData for the displayed character stats.
  const attributes = {
    Strength: 1,
    Dexterity: 2,
    Intelligence: 3,
    WillPower: 4,
    Constitution: 6,
    HP_Extra: 101,
    SV_Extra: 102,
    MP_Extra: 103,
    Gold: 106,
    Bullets: 107,
    Luck: 108,
    Armor: 112,
    Components: 117,
    Dodge_Extra: 118,
    Speed_Extra: 119,
    MoonLightStone: 120,
  };
  function slot(path, rules, owner, value) {
    const own =
      (demo || ["character", "item"].includes(sheetDefinition.id)) &&
      (path === "CharacterIconReference.Key" ||
        path === "IconPathReference.Key");
    const r = rules.field(path);
    if (
      !demo &&
      sheetDefinition.id === "registry" &&
      path.endsWith("[].Key") &&
      typeof owner.Path === "string" &&
      /^\.(png|webp|jpe?g)$/i.test(owner.Ext)
    ) {
      const parts = owner.Path.split(/[\\/]/);
      if (parts.every((p) => p && p !== ".." && p !== "." && !p.includes(":")))
        return (
          '<div class="art"><span class="thumbnail" aria-label="资源图片" data-image="' +
          esc("Project_Depersonal/Assets/" + parts.join("/") + owner.Ext) +
          '"></span></div>'
        );
    }
    const attr =
      (demo
        ? typeof itemCandidates === "undefined"
        : ["character", "partner"].includes(sheetDefinition.id)) &&
      Object.hasOwn(attributes, path)
        ? attributes[path]
        : null;
    const kind = attr
      ? "attribute"
      : r?.lookup === "explore"
        ? "explore"
        : r?.control === "reference"
          ? rules.target(r, owner)?.kind
          : null;
    if (!own && (!kind || (!attr && !value))) return "";
    let image;
    if (attr || kind === "explore") {
      image = {
        source: "base",
        table: attr ? "GlobalRoleAttrs" : "GlobalSkills",
        id: attr || value,
      };
    } else if (!demo && project) {
      if (
        own ||
        [
          1001, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013,
          1014, 1018, 1019, 1020, 1021, 1023,
        ].includes(rules.types[kind]?.resource)
      )
        image = {
          type: owner.ReferenceType || rules.types[kind]?.resource,
          key: value,
        };
      else {
        const rows = projectRows(kind, value);
        const source = index.matches(kind, value)[0]?.source;
        if (kind === "prefab" && source === "base")
          image = { source, table: "Prefab", id: value };
        else if (source === "Mod")
          image =
            rows.length === 1
              ? (rows[0].icon ??
                (rows[0].actionIcon
                  ? { action: rows[0].actionIcon }
                  : undefined))
              : undefined;
        else if (
          source &&
          [
            "item",
            "person",
            "buff",
            "myth",
            "active",
            "battle",
            "skill",
            "magic",
            "model",
          ].includes(kind)
        )
          image = { source, table: rules.types[kind].page, id: value };
      }
    }
    const sample =
      demo && typeof sampleArt === "function"
        ? sampleArt(kind, attr || value)
        : "";
    if (!own && (demo ? !sample : !image)) return "";
    const row =
      !demo &&
      image?.key &&
      project.matches("resource:" + image.type, image.key).at(-1);
    let file = "";
    if (row && /^\.(png|jpe?g|webp)$/i.test(row.extension)) {
      const parts = row.path.split(/[\\/]/);
      if (
        parts.every(
          (p) => p && p !== "." && p !== ".." && !/[:\x00-\x1f]/.test(p),
        )
      )
        file = "Project_Depersonal/Assets/" + parts.join("/") + row.extension;
    }
    const reference =
      !demo &&
      canApply &&
      (image?.key || image?.source || image?.action) &&
      !row
        ? JSON.stringify(image)
        : "";
    if (!own && !file && !reference && !sample) return "";
    const alt = own
      ? path.startsWith("Character")
        ? "人物头像"
        : "物品图标"
      : index.matches(kind, value)[0]?.title || r?.name || "关联图片";
    if (attr)
      return reference || sample
        ? '<span class="thumbnail stat-icon" data-image="" data-preview="' +
            esc(reference) +
            '" aria-hidden="true">' +
            sample +
            "</span>"
        : "";
    return (
      '<div class="art"><div class="art-row"><div class="art-figure"><span class="thumbnail" data-image="' +
      esc(file) +
      '" data-preview="' +
      esc(reference) +
      '" aria-label="' +
      esc(alt + "预览") +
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
        path ? request("readFile", { path }) : query("get_image", reference),
      );
    try {
      const file = await files.get(key);
      if (
        !file?.data ||
        file.encoding !== "base64" ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.mime)
      )
        return;
      const img = new Image();
      img.alt = el.getAttribute("aria-label") || "";
      img.src = "data:" + file.mime + ";base64," + file.data;
      await img.decode();
      if (el.isConnected) el.replaceChildren(img);
    } catch {
      files.delete(key);
      /* A missing or unreadable preview never changes the selection. */
    } finally {
      if (
        el.isConnected &&
        !el.querySelector("img") &&
        !el.closest(".art")?.querySelector("[data-art-toggle]")
      ) {
        if (el.classList.contains("stat-icon")) el.remove();
        else el.closest(".art")?.remove();
      }
    }
  }
  // Bound simultaneous reads when expanding a long list of skills or stats.
  const queue = [];
  let active = 0;
  function drain() {
    while (active < 3 && queue.length) {
      const el = queue.shift();
      if (!el.isConnected) continue;
      active++;
      show(el).finally(() => {
        active--;
        drain();
      });
    }
  }
  let observer;
  function observe(el) {
    if (el && (el.dataset.image || el.dataset.preview)) observer?.observe(el);
  }
  function updateManual(box, rules, owner, value) {
    const field = box.closest("[data-path]");
    if (!field || field.dataset.artValue === String(value)) return;
    field.dataset.artValue = String(value);
    const old = field.querySelector(":scope > .art");
    if (old) {
      const img = old.querySelector(".thumbnail");
      if (img) observer?.unobserve(img);
      old.remove();
    }
    if (value == null) return;
    field.insertAdjacentHTML(
      "beforeend",
      slot(field.dataset.path, rules, owner, value),
    );
    observe(field.querySelector(":scope > .art .thumbnail"));
  }
  function mount(main, scene) {
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting && entry.target.isConnected) {
            observer.unobserve(entry.target);
            queue.push(entry.target);
            drain();
          }
      },
      { rootMargin: "160px" },
    );
    for (const el of main.querySelectorAll(".thumbnail[data-image]"))
      observe(el);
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
        if (changed) {
          const item = sheetDefinition.id === "item";
          const identity = (v) =>
            JSON.stringify(
              item
                ? [
                    itemEffectiveId(v),
                    v.ItemName?.InputText,
                    v.IconPathReference,
                    v.IconPath,
                  ]
                : [
                    v.CharacterId,
                    v.CharacterName?.InputText,
                    v.CharacterIconReference,
                  ],
            );
          let same = false;
          try {
            same =
              !scene &&
              identity(doc.Data.value) ===
                identity(sheetDefinition.open(initial).data.Data.value);
          } catch {}
          if (!same) {
            const previous = panel.querySelector(".save-art");
            previous?.remove();
            const confirm = document.createElement("div");
            confirm.className = "save-art";
            confirm.innerHTML =
              "名称、编号或图片已修改。先保存本页修改，再发送图片请求。<button>保存并发送</button><button>取消</button>";
            panel.append(confirm);
            confirm.lastElementChild.onclick = () => confirm.remove();
            confirm.firstElementChild.onclick = async () => {
              confirm.remove();
              if (!(await save())) return;
              main
                .querySelector('[data-art-send="' + b.dataset.artSend + '"]')
                ?.click();
            };
            return;
          }
        }
        const v = doc.Data.value,
          item = sheetDefinition.id === "item",
          kind = scene ? "场景物件" : item ? "物品" : "人物",
          usage = scene ? "场景图片" : item ? "物品图标" : "人物头像",
          id = scene
            ? scene._ES3Ref
            : item
              ? itemEffectiveId(v)
              : v.CharacterId;
        if (id == null) return update("请先确认编号。");
        const name =
          scene?.name ||
          (item ? v.ItemName : v.CharacterName)?.InputText ||
          "未命名" + kind;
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
    if (!["Item", "Charator"].includes(table)) return "";
    const field =
      table === "Item" ? "IconPathReference" : "CharacterIconReference";
    if (v[field] && Object.hasOwn(v[field], "Key")) return "";
    return slot(field + ".Key", rules, {}, null);
  }
  return { slot, mount, choice, missing, updateManual };
})();
