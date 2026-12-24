"use strict";
const sheetArt = (() => {
  const demo = typeof sheetDefinition === "undefined";
  const states = new Map();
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
  const pictures = {
    character: {
      kind: "人物",
      fields: {
        "CharacterIconReference.Key": { usage: "人物头像", fallback: true },
      },
      id: (v) => v.CharacterId,
      name: (v) => v.CharacterName?.InputText,
    },
    item: {
      kind: "物品",
      fields: {
        "IconPathReference.Key": {
          usage: "物品图标",
          fallback: true,
          legacy: (v) => v.IconPath,
        },
      },
      id: (v) => itemEffectiveId(v),
      name: (v) => v.ItemName?.InputText,
    },
    partner: {
      kind: "伙伴",
      fields: {
        "HeadCoverIcon.Key": { usage: "伙伴头像", fallback: true },
        "CharacterIconReference.Key": {
          usage: "人物资料头像",
          detail: (path) => "，字段 Data.value." + path,
        },
      },
      id: (v) => v.PartnerId,
      name: (v) => v.CharacterName?.InputText,
    },
    investigator: {
      kind: "调查员",
      fields: {
        "HeadIconReferenece.Key": { usage: "调查员头像", fallback: true },
      },
      id: (v) => v.Index,
      name: (v) => v.Name,
    },
    magic: {
      kind: "法术",
      fields: {
        "SpritePathReference.Key": { usage: "法术图标", fallback: true },
      },
      id: (v) => v.Id,
      name: (v) => v.Name?.InputText,
    },
    module: {
      kind: "模组",
      fields: {
        "IntroduceConfig.ModuleCoverReference.Key": {
          usage: "模组封面",
          fallback: true,
        },
        "Shop[].RoleImgReference.Key": {
          usage: "店主立绘",
          rowKey: "ShopKey",
          detail: (path, key) =>
            "，字段 Module.value." + path + "，商店 " + (key ?? ""),
        },
      },
      id: (v) => v.ModuleKey,
      name: (v) => v.IntroduceConfig?.Localization_Name?.InputText,
    },
  };
  const record = !demo && pictures[sheetDefinition.id];
  const fields = demo
    ? { ...pictures.character.fields, ...pictures.item.fields }
    : (record?.fields ?? {});
  const read = (v, path) =>
    path
      .replace(/\[(\d+)\]/g, ".$1")
      .split(".")
      .reduce((o, k) => o?.[k], v);
  function slot(path, rules, owner, value, explicit) {
    const own = Object.hasOwn(fields, path);
    let address = own ? path : "";
    if (address.includes("[]")) {
      // Compare the reference object itself. Several rows can share the same image.
      const [list, tail] = address.split("[].");
      const i = read(doc.Data.value, list)?.findIndex(
        (row) => read(row, tail.replace(/\.Key$/, "")) === owner,
      );
      address = i >= 0 ? address.replace("[]", "[" + i + "]") : "";
    }
    const r = explicit ?? rules.field(path);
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
      ? fields[path].usage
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
      (address && (demo || writable)
        ? '<button data-art-toggle="' +
          esc(address) +
          '" aria-expanded="false">生成或替换图片</button>'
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
    for (const toggle of main.querySelectorAll("[data-art-toggle]"))
      bind(toggle, scene);
    for (const [key, state] of states)
      if (!main.contains(state.panel)) states.delete(key);
  }
  function bind(toggle, scene) {
    const address = toggle.dataset.artToggle;
    const field = address.replace(/\[\d+\]/g, "[]");
    const refPath = address.replace(/\.Key$/, "");
    const rowPath = address.match(/^(.+?\[\d+\])/)?.[1];
    const spec = fields[field];
    const row = rowPath ? read(doc.Data.value, rowPath) : undefined;
    const rowKey = (v) =>
      rowPath ? read(v, rowPath)?.[spec.rowKey] : undefined;
    // Preserve drafts on re-render and save, but never transfer one to a different shop at this index.
    if (
      !states.has(address) ||
      (row && states.get(address).row?.[spec.rowKey] !== row[spec.rowKey])
    )
      states.set(address, {
        draft: "",
        source: "",
        open: false,
        pending: false,
        message: "",
      });
    const state = states.get(address);
    state.row = row;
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
    state.panel = panel;
    toggle.setAttribute("aria-expanded", state.open);
    panel.hidden = !state.open;
    toggle.onclick = () => {
      state.open = !state.open;
      panel.hidden = !state.open;
      toggle.setAttribute("aria-expanded", state.open);
    };
    const text = panel.querySelector("textarea"),
      url = panel.querySelector("input");
    text.value = state.draft;
    url.value = state.source;
    function update(status) {
      state.message = status;
      const current = state.panel;
      if (!current) return;
      current.querySelector("output").textContent = state.message;
      for (const b of current.querySelectorAll("button"))
        b.disabled = state.pending;
    }
    update(state.message);
    text.oninput = () => {
      state.draft = text.value;
      update("");
    };
    url.oninput = () => {
      state.source = url.value;
      update("");
    };
    panel.querySelector("[data-pick]").onclick = async () => {
      if (demo) {
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "image/*";
        picker.onchange = () => {
          if (picker.files.length) {
            state.source = url.value = picker.files[0].name;
            update("");
          }
        };
        picker.click();
        return;
      }
      try {
        const picked = await request("pickImage");
        if (picked.path) {
          state.source = url.value = picked.path;
          update("");
        }
      } catch (e) {
        if (e.code !== "CANCELLED") update("无法选择图片，请重试或粘贴链接。");
      }
    };
    for (const b of panel.querySelectorAll("[data-art-send]"))
      b.onclick = async () => {
        const generate = b.dataset.artSend === "generate";
        if (state.pending) return;
        if (!(generate ? state.draft : state.source).trim())
          return update(
            generate ? "请先描述你想要的图片。" : "请先选择图片或粘贴链接。",
          );
        if (demo) return update("这是示例，内容未发送。");
        if (!writable) return update("当前文件只读，无法发送。");
        if (changed) {
          let same = false;
          try {
            const before = sheetDefinition.open(initial);
            if (scene) {
              const original = sceneObjects(before.scene, scene.branch).find(
                (o) => sceneRef(o.node) === scene._ES3Ref,
              );
              same =
                !!original &&
                original.node.name === scene.nameInFile &&
                JSON.stringify(
                  original.parts.find((c) => c.Config?.SpriteTexture)?.Config
                    .SpriteTexture,
                ) === JSON.stringify(scene.texture);
            } else {
              const identity = (v) =>
                JSON.stringify([
                  record.id(v),
                  record.name(v),
                  read(v, refPath),
                  rowKey(v),
                  spec.legacy?.(v),
                ]);
              same =
                identity(doc.Data.value) === identity(before.data.Data.value);
            }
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
              if (scene) b.click();
              else if (state.panel.isConnected)
                state.panel
                  .querySelector('[data-art-send="' + b.dataset.artSend + '"]')
                  ?.click();
            };
            return;
          }
        }
        const v = doc.Data.value,
          kind = scene ? "场景物件" : record.kind,
          usage = scene ? "场景图片" : spec.usage,
          id = scene ? scene._ES3Ref : record.id(v);
        if (id == null || id === "") return update("请先确认编号。");
        const name = (scene ? scene.name : record.name(v)) || "未命名" + kind;
        const target =
          "当前 Mod 的" +
          $("#filename").textContent +
          "中「" +
          name +
          "」（" +
          kind +
          "，编号 " +
          id +
          (spec?.detail?.(address, rowKey(v)) ?? "") +
          "）";
        const prompt =
          (generate
            ? "请为" +
              target +
              "生成" +
              usage +
              "候选图。要求：" +
              state.draft.trim()
            : "请用我提供的图片替换" +
              target +
              "的" +
              usage +
              "。图片来源：" +
              state.source.trim()) +
          "。请先展示预览，等我确认后再应用，不要改动其他记录。";
        state.pending = true;
        update("正在发送…");
        try {
          await request("sendPrompt", { text: prompt });
          state.pending = false;
          update("已发送，请在聊天中查看预览。");
        } catch {
          state.pending = false;
          update("发送失败，内容已保留，请重试。");
        }
      };
  }
  function missing(table, v, rules) {
    if (!demo) {
      return Object.keys(fields)
        .filter(
          (path) =>
            fields[path].fallback &&
            !Object.hasOwn(read(v, path.replace(/\.Key$/, "")) ?? {}, "Key"),
        )
        .map((path) => slot(path, rules, {}, null))
        .join("");
    }
    if (!["Item", "Charator"].includes(table)) return "";
    const field =
      table === "Item" ? "IconPathReference" : "CharacterIconReference";
    if (v[field] && Object.hasOwn(v[field], "Key")) return "";
    return slot(field + ".Key", rules, {}, null);
  }
  return { slot, mount, choice, missing, updateManual };
})();
