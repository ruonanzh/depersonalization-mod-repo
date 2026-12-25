"use strict";
const sheetArt = (() => {
  /* picture sizes */
  const demo = typeof sheetDefinition === "undefined";
  const states = new Map();
  const cache = new WeakMap();
  function choice(value, title, source, i) {
    const name = String(title || value || "").trim() || "选项 " + (i + 1);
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
  function picture(usage, options = {}) {
    return { usage, detail: (path) => "，字段 Data.value." + path, ...options };
  }
  const battleIcons = {
    "BattleSkillIconReference.Key": picture("战技图标", { size: "battle" }),
    "CustomSkillElementIconReference.Key": picture("行动图标", {
      size: "action-icon",
    }),
  };
  const named = (v) => v.Name?.InputText;
  const byId = (v) => v.Id;
  const roomPicture = (usage, size = "story-bg") =>
    picture(usage, { size, detail: (path) => "，字段 Room.value." + path });
  const pictures = {
    relation_skill: {
      kind: "关系技能",
      id: byId,
      name: named,
      fields: {
        "RelationSprite.Key": picture("关系技能图标", {
          size: "relation-skill",
          fallback: true,
        }),
      },
    },
    achievement: {
      kind: "成就",
      id: (v) => v.AchievementId,
      name: (v) => v.Config?.AchievementName?.InputText,
      fields: {},
    },
    buff: {
      kind: "状态",
      id: byId,
      name: named,
      fields: {
        "IconPathReference.Key": picture("状态图标", {
          size: "buff",
          fallback: true,
        }),
      },
    },
    mythical_item: {
      kind: "神话条目",
      id: (v) => v.Index,
      name: (v) => v.Localization_Name?.InputText,
      fields: {
        "IconReference.Key": picture("条目图标", {
          size: "myth-entry",
          fallback: true,
        }),
        "ProjectionIconReference.Key": picture("投影图标", {
          size: "myth-projection",
        }),
      },
    },
    explore_skill: {
      kind: "探索主动技能",
      id: byId,
      name: named,
      fields: {
        "Sprite.Key": picture("探索技能图标", {
          size: "explore-skill",
          fallback: true,
        }),
      },
    },
    battle_skill: {
      kind: "我方战技",
      id: byId,
      name: named,
      fields: battleIcons,
    },
    monster_battle_skill: {
      kind: "敌方战技",
      id: byId,
      name: named,
      fields: {
        ...battleIcons,
        "MonsterSkillIconReference.Key": picture("敌方图标", {
          size: "battle",
        }),
      },
    },
    common_shop: {
      kind: "通用商店",
      id: (v) => v.ShopKey,
      name: (v) => v.ShopKey,
      fields: {
        "RoleImgReference.Key": picture("店主立绘", {
          size: "shop",
          fallback: true,
        }),
      },
    },
    role_model: {
      kind: "人物外观",
      id: (v) => v.ModelName,
      name: (v) => v.Speaker || v.ModelName,
      fields: {
        "HeadIcons[].IconResference.Key": picture("表情头像", {
          size: "npc-icon",
          rowKey: "Type",
        }),
      },
    },
    room: {
      kind: "房间",
      id: (v) => v.RoomKey,
      name: (v) => v.Localization_RoomName?.InputText || v.RoomKey,
      fields: {
        "ResTrigger.DefaultRoomCover.Key": roomPicture("房间背景"),
        "ResTrigger.DefaultIcon.Key": roomPicture("地点图标", "location-icon"),
        "ResTrigger.TriggerDatas[].RoomCoverRes.Key": roomPicture("条件背景"),
        "MapBgTrigger.DefaultMapBg.Key": roomPicture("地图背景", "map"),
        "Nodes[].NodeReference.Key": picture("地点图标", {
          size: "location-icon",
          rowKey: "location",
          detail: (_, location) => "，字段 " + location + ".NodeReference.Key",
        }),
      },
    },
    text_module: {
      kind: "文字幕间",
      id: (v) => v.ModuleKey,
      name: (v) => v.Localization_ModuleName?.InputText || v.ModuleKey,
      fields: {
        InterludeCoverPath: picture("幕间封面", {
          size: "interlude-cover",
          previewOnly: true,
        }),
        "Config.All[].Segments[].SpriteReference.Key": picture("幕间特写", {
          size: "close-up",
        }),
      },
    },
    character: {
      kind: "人物",
      fields: {
        "CharacterIconReference.Key": {
          usage: "人物头像",
          size: "npc-icon",
          fallback: true,
        },
      },
      id: (v) => v.CharacterId,
      name: (v) => v.CharacterName?.InputText,
    },
    item: {
      kind: "物品",
      fields: {
        "IconPathReference.Key": {
          usage: "物品图标",
          size: "item",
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
        "HeadCoverIcon.Key": {
          usage: "伙伴头像",
          size: "npc-icon",
          fallback: true,
        },
        "CharacterIconReference.Key": {
          usage: "人物资料头像",
          size: "npc-icon",
          detail: (path) => "，字段 Data.value." + path,
        },
      },
      id: (v) => v.PartnerId,
      name: (v) => v.CharacterName?.InputText,
    },
    investigator: {
      kind: "调查员",
      fields: {
        "HeadIconReferenece.Key": {
          usage: "调查员头像",
          size: "npc-icon",
          fallback: true,
        },
      },
      id: (v) => v.Index,
      name: (v) => v.Name,
    },
    magic: {
      kind: "法术",
      fields: {
        "SpritePathReference.Key": {
          usage: "法术图标",
          size: "magic",
          fallback: true,
        },
      },
      id: (v) => v.Id,
      name: (v) => v.Name?.InputText,
    },
    module: {
      kind: "模组",
      fields: {
        "IntroduceConfig.ModuleCoverReference.Key": {
          usage: "模组封面",
          size: "cover",
          fallback: true,
        },
        "TransferMap.List[].NodeList[].NodeReference.Key": picture("地点图标", {
          size: "location-icon",
          detail: (path) => "，字段 Module.value." + path,
        }),
        "Shop[].RoleImgReference.Key": {
          usage: "店主立绘",
          size: "shop",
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
  function pictureSpec(path) {
    if (!demo && sheetDefinition.id === "text_module") {
      if (path.endsWith(".Localization_Dialog.SpriteReference.Key"))
        return picture("对白特写", { size: "close-up" });
      if (path.endsWith(".SpritePath"))
        return picture(
          path.endsWith(".Localization_Dialog.SpritePath") ||
            path.endsWith(".Segments[].SpritePath")
            ? "幕间特写"
            : "幕间背景",
          {
            size: /(?:Localization_Dialog|Segments\[\])\.SpritePath$/.test(path)
              ? "close-up"
              : "story-bg",
            previewOnly: true,
          },
        );
    }
    if (path === "@achievement")
      return { usage: "成就图标", size: "achievement", previewOnly: true };
    if (path === "@npc")
      return { usage: "人物立绘", size: "npc", previewOnly: true };
    return Object.hasOwn(fields, path) ? fields[path] : undefined;
  }
  // Resolve indices by owner identity, including nested choices with identical images.
  function addressOf(v, path, owner) {
    const at = path.indexOf("[].");
    if (at < 0) {
      const last = path.lastIndexOf(".");
      return (last < 0 ? v : read(v, path.slice(0, last))) === owner
        ? path
        : "";
    }
    const list = path.slice(0, at),
      rows = read(v, list);
    if (Array.isArray(rows))
      for (const [i, row] of rows.entries()) {
        const tail = addressOf(row, path.slice(at + 3), owner);
        if (tail) return list + "[" + i + "]." + tail;
      }
    return "";
  }
  function slot(path, rules, owner, value, explicit) {
    // A new dialogue can have a null reference until the first picture is chosen.
    const emptyRef =
      value == null && !path.endsWith(".Key") && pictureSpec(path + ".Key");
    const spec = emptyRef || pictureSpec(path);
    let own = !!spec;
    if (
      own &&
      !demo &&
      sheetDefinition.id === "room" &&
      !["TextRoomConfig", "MapRoomConfig", "TransferMapConfig"].includes(
        gameTypeName(doc.Data.value.__type),
      )
    )
      own = false;
    if (
      own &&
      path.endsWith(".SpritePath") &&
      !value &&
      Object.hasOwn(owner, "SpriteReference")
    )
      own = false;
    let address = own
      ? path.includes("[]")
        ? addressOf(doc.Data.value, path, owner)
        : path
      : "";
    if (address && emptyRef) address += ".Key";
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
    } else if (
      own &&
      !demo &&
      sheetDefinition.id === "text_module" &&
      !path.endsWith(".Key")
    ) {
      if (!emptyRef && value) image = { interlude: value };
    } else if (!demo && project && !emptyRef) {
      if (
        own ||
        [
          1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011,
          1012, 1013, 1014, 1018, 1019, 1020, 1021, 1023,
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
      (image?.key || image?.source || image?.action || image?.interlude) &&
      !row
        ? JSON.stringify(image)
        : "";
    if (!own && !file && !reference && !sample) return "";
    const alt = own
      ? spec.usage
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
      if (file.geometry) img.geometry = file.geometry;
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
  function preload(el) {
    if (!el.dataset.image && !el.dataset.preview) return;
    queue.push(el);
    drain();
  }
  let observer;
  function observe(el) {
    if (el && (el.dataset.image || el.dataset.preview)) observer?.observe(el);
  }
  function updateManual(box, rules, owner, value) {
    const field = box.closest("[data-path]");
    if (!field) return;
    const rule = rules.field(field.dataset.path);
    const key =
      (rule ? (rules.target(rule, owner)?.kind ?? "") : "") + ":" + value;
    if (field.dataset.artValue === key) return;
    field.dataset.artValue = key;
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
    mountFields(field);
  }
  function mountFields(root, scene) {
    for (const el of root.querySelectorAll(".thumbnail[data-image]"))
      observe(el);
    for (const toggle of root.querySelectorAll("[data-art-toggle]"))
      bind(toggle, toggle.pictureTarget ?? scene);
  }
  function mount(main, scene) {
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting && entry.target.isConnected) {
            observer.unobserve(entry.target);
            preload(entry.target);
          }
      },
      { rootMargin: "160px" },
    );
    mountFields(main, scene);
    for (const [key, state] of states)
      if (!main.contains(state.panel)) states.delete(key);
  }
  function imageData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  function pngKey() {
    return (
      "PNG_" +
      Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("")
    );
  }
  async function readPng(file, img) {
    if (file.type && file.type !== "image/png")
      throw Error("请先把图片另存为 PNG，再选择文件。");
    if (file.size > 64 * 1024 * 1024)
      throw Error("请选择不超过 64 MB 的 PNG 图片。");
    try {
      img.src = await imageData(file);
      await img.decode();
    } catch {
      throw Error("无法读取图片，请重新选择 PNG 文件。");
    }
  }
  function pngPicker(box, label, confirm, recommended, accept) {
    box.classList.add("png-picker");
    box.innerHTML =
      '<input hidden type="file" accept=".png,image/png" aria-label="本地 PNG"><button></button><div role="status"></div>';
    const input = box.querySelector("input"),
      pick = box.querySelector("button"),
      status = box.lastElementChild;
    pick.textContent = label;
    pick.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      input.value = "";
      box.querySelector(".png-edit")?.remove();
      status.textContent = "";
      const source = new Image();
      pick.disabled = true;
      try {
        await readPng(file, source);
      } catch (e) {
        status.textContent = e.message;
        return;
      } finally {
        pick.disabled = false;
      }
      const original = {
        width: source.naturalWidth,
        height: source.naturalHeight,
      };
      const size = ({ width, height }) => width + " × " + height;
      const edit = document.createElement("div");
      edit.className = "png-edit";
      edit.innerHTML =
        '<div class="png-pair"><figure><figcaption>原图 · ' +
        size(original) +
        "</figcaption></figure><figure><figcaption>等待预览</figcaption></figure></div>" +
        (recommended
          ? '<label><input type="checkbox" checked>使用推荐尺寸 ' +
            size(recommended) +
            "</label>"
          : "") +
        '<div class="png-size"><label>宽 <input type="number" min="1" aria-label="图片宽度"></label> × <label>高 <input type="number" min="1" aria-label="图片高度"></label> 像素</div>' +
        '<div class="png-warning"></div><small>保持比例，居中补透明边。小图不会放大。</small>' +
        '<label><input type="checkbox" name="pixelate">像素化处理</label><small>让色块和轮廓更明显。原图已经是像素画时，可以关闭。</small><div class="png-actions"><button>恢复原图</button><button>预览效果</button><button class="primary" disabled>' +
        confirm +
        "</button><button>取消</button></div>";
      box.insertBefore(edit, status);
      const [left, right] = edit.querySelectorAll("figure");
      source.alt = "原图";
      left.prepend(source);
      const use = recommended && edit.querySelector("input");
      const [w, h] = edit.querySelectorAll("input[type=number]");
      const pixel = edit.querySelector("[name=pixelate]");
      const [reset, preview, apply, cancel] = edit.querySelectorAll("button");
      const warning = edit.querySelector(".png-warning");
      let version = 0,
        result;
      function setSize(target) {
        w.value = target.width;
        h.value = target.height;
        w.disabled = h.disabled = !!use?.checked;
      }
      function changedSize() {
        version++;
        apply.disabled = true;
        preview.disabled = false;
        warning.textContent =
          recommended &&
          (+w.value !== recommended.width || +h.value !== recommended.height)
            ? "当前尺寸与推荐尺寸 " + size(recommended) + " 不一致，仍可使用。"
            : "";
        if (result) right.lastElementChild.textContent = "上次预览";
        status.textContent = "设置已修改，请重新预览。";
      }
      function show(img) {
        result = img;
        img.alt = "处理后";
        right.querySelector("img")?.remove();
        right.prepend(img);
        right.lastElementChild.textContent =
          "处理后 · " +
          size({ width: img.naturalWidth, height: img.naturalHeight });
        apply.disabled = false;
        status.textContent =
          confirm === "确认换图并保存" && changed
            ? "确认后会先保存当前修改。"
            : "";
      }
      async function refresh() {
        const id = ++version;
        const width = w.valueAsNumber,
          height = h.valueAsNumber;
        apply.disabled = true;
        if (!w.checkValidity() || !h.checkValidity() || !width || !height) {
          status.textContent = "宽度和高度请填写正整数。";
          return;
        }
        preview.disabled = true;
        status.textContent = "正在生成预览…";
        try {
          const img = new Image();
          img.src =
            !pixel.checked &&
            width === original.width &&
            height === original.height
              ? source.src
              : "data:image/png;base64," +
                (await query("preview_picture", {
                  width,
                  height,
                  pixelate: pixel.checked,
                  image: source.src.split(",")[1],
                }));
          await img.decode();
          if (id === version) show(img);
        } catch {
          if (id === version)
            status.textContent =
              "无法生成预览。请减小尺寸、关闭像素化或恢复原图。";
        } finally {
          if (id === version) preview.disabled = false;
        }
      }
      if (use)
        use.onchange = () => {
          setSize(use.checked ? recommended : original);
          changedSize();
        };
      w.oninput = h.oninput = pixel.onchange = changedSize;
      reset.onclick = () => {
        if (use) use.checked = false;
        pixel.checked = false;
        setSize(original);
        changedSize();
        refresh();
      };
      cancel.onclick = () => {
        version++;
        edit.remove();
        status.textContent = "";
      };
      preview.onclick = refresh;
      apply.onclick = async () => {
        if (!busy && !apply.disabled) await accept(result, file, status);
      };
      setSize(recommended ?? original);
      pixel.checked =
        !!recommended &&
        (original.width > recommended.width ||
          original.height > recommended.height);
      refresh();
    };
  }

  function local(panel, address, patch) {
    const ref = address.slice(0, -4);
    const field = address.replace(/\[\d+\]/g, "[]");
    const rule = sheetBook.field(field);
    const type =
      rule && sheetBook.target(rule, read(doc.Data.value, ref) ?? {})?.resource;
    if (!type) return;
    const box = document.createElement("div");
    box.dataset.localPng = "";
    if (!patch) {
      const size = pictureSizes[pictureSpec(field)?.size];
      panel.prepend(box);
      pngPicker(box, "选择本地 PNG", "确认换图并保存", size, savePng);
      const hint = document.createElement("small");
      hint.textContent =
        sheetDefinition.id === "text_module"
          ? "这里可以保存图片引用。游戏播放幕间时会读取内置路径，可能不会显示新图。"
          : "只换这里的图片，不影响其他地方。";
      box.append(hint);
      return;
    }
    box.className = "art-row";
    box.style.width = "100%";
    box.innerHTML =
      '<input hidden type="file" accept=".png,image/png" aria-label="本地 PNG"><button>选择本地 PNG</button><small style="flex:0 1 auto">只换这里的图片，不影响其他地方。</small><img hidden width="80" height="80" style="object-fit:contain" alt="新图片预览"><button hidden>确认换图并保存</button><small role="status"></small>';
    const input = box.querySelector("input"),
      img = box.querySelector("img"),
      [pick, apply] = box.querySelectorAll("button"),
      status = box.lastElementChild;
    panel.prepend(box);
    pick.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      apply.hidden = img.hidden = true;
      status.textContent = "";
      if (!file) return;
      pick.disabled = true;
      try {
        await readPng(file, img);
        apply.hidden = img.hidden = false;
        if (changed) status.textContent = "确认后会先保存当前修改。";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        pick.disabled = false;
      }
    };
    apply.onclick = () => savePng(img, null, status);
    async function savePng(img, _file, status) {
      if (busy || !writable || showInvalidRow()) return;
      if (changed && !(await save())) return;
      setBusy(true);
      try {
        const copy = sheetDefinition.open(raw);
        const split = ref.lastIndexOf(".");
        const owner =
          split < 0
            ? copy.data.Data.value
            : read(copy.data.Data.value, ref.slice(0, split));
        const prop = ref.slice(split + 1);
        const key = pngKey();
        const image = img.src.split(",")[1];
        const next = { ReferenceType: type, Key: key };
        if (patch) patch(owner, next);
        else Object.assign((owner[prop] ??= {}), next);
        const data = copy.encode();
        const saved = await request("apply", {
          action: "import_picture",
          data,
          baseRevision: revision,
          params: { type, key, image },
        });
        if (!saved.revision || saved.data !== data) throw Error();
        initial = raw = data;
        revision = saved.revision;
        parse();
        dirty();
        await loadReferences();
        render();
        notice("已换图并保存，其他引用未改变。");
      } catch (e) {
        const message =
          e.code === "CONFLICT"
            ? "文件已被修改，请重新读取后再换图。"
            : e.code === "MOD_DIRECTORY_REQUIRED"
              ? "请从绑定这个 Mod 的聊天打开文件后再换图。"
              : "换图失败，请检查 PNG 文件和当前图片字段。";
        notice(message);
        status.textContent = message;
      } finally {
        setBusy(false);
      }
    }
  }
  // Examples are hints only. Only text entered by the player is sent.
  function artExample(usage, v, scene) {
    const examples = {
      物品图标: `${v.ItemName?.InputText || "旧怀表"}，居中摆放，轮廓清晰，背景透明`,
      人物头像: `${v.CharacterName?.InputText || "短发侦探"}的头像，微微侧脸，神情警惕`,
      伙伴头像: `${v.CharacterName?.InputText || "伙伴"}戴着圆眼镜，头发微卷，面带微笑`,
      人物资料头像: `${v.CharacterName?.InputText || "伙伴"}的正面头像，穿深蓝色外套，眼神坚定`,
      调查员头像: `${(typeof v.Name === "string" && v.Name) || "调查员"}戴着灰色礼帽，帽檐遮住一只眼睛`,
      表情头像: "保留原来的发型和五官，眉头紧锁，露出惊讶的表情",
      物件: `${scene?.name || "木箱"}，边角磨损，光从左上方照来，背景透明`,
      状态图标: "绿色毒液滴，轮廓清晰，缩小后仍能看清",
      战技图标: "一把向右挥出的短剑，带一道白色弧光",
      行动图标: "两枚向前的箭头，表示快速移动",
      敌方图标: "三道暗红色爪痕，像猛兽扑击留下的抓痕",
      探索技能图标: "放大镜照亮地上的脚印",
      法术图标: "紫色火焰环绕一只金色眼睛，深蓝背景",
      条目图标: "一块刻有螺旋符文的古老石板",
      投影图标: "雾中浮现半透明的石像，边缘泛着蓝光",
      店主立绘: "白发店主站在木柜台后，身旁堆着旧书",
      模组封面: "月光下的海边灯塔，远处有一艘黑船",
      房间背景: "雨夜的旧书房，桌上亮着一盏煤油灯",
      条件背景: "保留房间原来的摆设，熄灭灯光，窗外飘雪",
      地图背景: "俯瞰沿海小镇，用石板路连接码头和广场",
      地点图标: "一座红屋顶的小车站，门口挂着圆钟",
      幕间封面: "昏黄的车站，旅人提着行李走进雾中",
      幕间背景: "傍晚的空荡街道，远处亮起几盏路灯",
      幕间特写: "一只手握着断裂的钥匙，指尖沾着灰尘",
      对白特写: "一封刚拆开的信，红色蜡封裂成两半",
    };
    return "例如：" + (examples[usage] || "保留主体轮廓，改用暖色调");
  }
  function artReferences(mode, player, current) {
    const original = "原引用：" + (current || "无") + "。";
    if (mode === "edit") return original + "修改当前图片，图 2 使用当前图片。";
    if (mode === "player")
      return original + "图 2 使用玩家参考图：" + player + "。";
    return original + "仅使用游戏风格图。";
  }
  function bind(toggle, scene) {
    const address = scene
      ? "scene:" + scene._ES3Ref + (scene.field || "")
      : toggle.dataset.artToggle;
    const field = address.replace(/\[\d+\]/g, "[]");
    const refPath = address.replace(/\.Key$/, "");
    const rowPath = address.match(/^(.+\[\d+\])/)?.[1];
    const spec = scene
      ? {
          size: scene.field ? "option-tip" : "room-object",
          usage: scene.field ? "选项提示图标" : "场景图片",
        }
      : pictureSpec(field);
    const row = rowPath ? read(doc.Data.value, rowPath) : undefined;
    const rowKey = (v) =>
      rowPath ? read(v, rowPath)?.[spec.rowKey] : undefined;
    // A delete or reorder can put a different row at the same address.
    const previous = states.get(address);
    if (
      !previous ||
      (row &&
        (previous.root === doc
          ? previous.row !== row
          : previous.row?.[spec.rowKey] !== row[spec.rowKey]))
    )
      states.set(address, {
        draft: "",
        open: false,
        pending: false,
        message: "",
      });
    const state = states.get(address);
    state.row = row;
    if (row) state.root = doc;
    const panel = document.createElement("div");
    panel.className = "art-panel";
    panel.innerHTML =
      (scene ? "" : "<strong>AI 生成图片</strong>") +
      "<small>描述你想要的图片。AI 会先生成预览图，等你满意后再替换。</small>" +
      '<textarea aria-label="生成提示词"></textarea><button data-art-send="generate">生成图片</button>' +
      '<output role="status"></output>';
    toggle.closest(".art").append(panel);
    state.panel = panel;
    toggle.setAttribute("aria-expanded", state.open);
    panel.hidden = !state.open;
    toggle.onclick = () => {
      state.open = !state.open;
      panel.hidden = !state.open;
      toggle.setAttribute("aria-expanded", state.open);
    };
    const text = panel.querySelector("textarea");
    if (spec.previewOnly)
      panel.querySelector("small").textContent =
        "这里只生成预览图，不会修改模组。";
    if (!demo && !scene && writable && !address.startsWith("@")) {
      if (address.endsWith(".Key")) local(panel, address);
      else
        panel
          .querySelector("small")
          .prepend("这里使用游戏内置图片，不能直接导入本地图片。");
    }
    if (address === "@npc") text.setAttribute("aria-label", "立绘要求");
    const originalImage = () =>
      scene ? scene.texture : read(doc.Data.value, refPath);
    const reference = () => {
      const ref = originalImage();
      if (!ref?.Key) return typeof ref === "string" ? ref : "";
      const rule = !scene && sheetBook.field(field);
      const type =
        ref.ReferenceType ||
        (scene
          ? scene.field
            ? 1016
            : 1021
          : rule && sheetBook.target(rule, ref)?.resource);
      return type ? type + ":" + ref.Key : ref.Key;
    };
    const mode = document.createElement("select");
    mode.dataset.artMode = "";
    mode.setAttribute("aria-label", "绘图方式");
    mode.add(new Option("生成新图", "new"));
    mode.add(new Option("加玩家参考图", "player"));
    if (reference()) mode.add(new Option("修改当前图片", "edit"));
    mode.value = state.mode || "new";
    if (!mode.value) mode.value = "new";
    const input = document.createElement("input");
    input.placeholder = "粘贴玩家参考图的本地路径";
    input.setAttribute("aria-label", "玩家参考图路径");
    input.value = state.reference || "";
    input.oninput = () => (state.reference = input.value);
    text.before(mode, input);
    const hint = () => {
      input.hidden = mode.value !== "player";
      if (mode.value === "edit") {
        text.placeholder = "例如：只把颜色调暖，保留其他细节";
        return;
      }
      text.placeholder = artExample(
        scene && !scene.field ? "物件" : spec.usage,
        doc.Data?.value ?? {},
        scene,
      );
    };
    hint();
    mode.onchange = () => {
      state.mode = mode.value;
      hint();
    };
    text.onfocus = hint;
    text.value = state.draft;
    function update(status) {
      state.message = status;
      const current = state.panel;
      if (!current) return;
      current.querySelector("output").textContent = state.message;
      for (const b of current.querySelectorAll("[data-art-send]"))
        b.disabled = state.pending;
    }
    update(state.message);
    text.oninput = () => {
      state.draft = text.value;
      update("");
    };
    const b = panel.querySelector("[data-art-send]");
    b.onclick = async () => {
      if (state.pending) return;
      if (mode.value === "player" && !input.value.trim())
        return update("请填写玩家参考图的本地路径。");
      if (mode.value === "edit" && !reference())
        return update("当前图片已变，请重新选择。");
      if (!state.draft.trim() && mode.value !== "player")
        return update("请先描述你想要的图片。");
      if (demo) return update("这是示例，内容未发送。");
      if (!writable) return update("当前文件只读，无法发送。");
      if (changed) {
        let same = false;
        try {
          const before = sheetDefinition.open(initial);
          if (scene?.field) return update("请先保存当前修改，再发送绘图要求。");
          if (scene) {
            const original = sceneObjects(before.scene, scene.branch).find(
              (o) => o.trail === scene.trail,
            );
            const part = original?.parts.find(
              (c) => c._ES3Ref === scene._ES3Ref,
            );
            same =
              !!part &&
              original.node.name === scene.nameInFile &&
              JSON.stringify(part.Config?.SpriteTexture) ===
                JSON.stringify(scene.texture);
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
              state.panel.querySelector("[data-art-send]")?.click();
          };
          return;
        }
      }
      const v = doc.Data.value,
        kind = scene ? (scene.field ? "事件选项" : "场景物件") : record.kind,
        usage = spec.usage,
        id = scene ? scene._ES3Ref : record.id(v);
      if (id == null || id === "") return update("请先确认编号。");
      const name = (scene ? scene.name : record.name(v)) || "未命名" + kind;
      const fieldDetail = scene
        ? "，字段 " +
          (scene.field || "Config.SpriteTexture.Key") +
          "，分支 " +
          scene.branch
        : address.startsWith("@")
          ? ""
          : (spec.detail?.(address, rowKey(v)) ??
            "，字段 " +
              (sheetDefinition.id === "module" ? "Module" : "Data") +
              ".value." +
              address);
      const target =
        "当前 Mod 的" +
        ($("#filename").dataset.modPath || $("#filename").textContent) +
        "中「" +
        name +
        "」（" +
        kind +
        "，编号 " +
        id +
        (spec.rowKey === "Type" ? "，表情 " + rowKey(v) : "") +
        fieldDetail +
        "）";
      const prompt =
        "使用 " +
        artRoutes[spec.size] +
        "（type=" +
        spec.size +
        "）。请为" +
        target +
        "生成" +
        usage +
        "候选图。" +
        artReferences(mode.value, input.value.trim(), reference()) +
        "要求：" +
        state.draft.trim() +
        (spec.previewOnly
          ? "。只展示预览，不写入模组。"
          : "。请先展示预览，等我确认后再应用。只更新指定图片引用，保留原图和其他字段。");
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
      const standalone =
        writable &&
        (sheetDefinition.id === "achievement"
          ? ["achievement", "预览成就图标"]
          : sheetDefinition.id === "character"
            ? ["npc", "预览人物立绘"]
            : null);
      const extra = standalone
        ? '<div class="art"><button data-art-toggle="@' +
          standalone[0] +
          '" aria-expanded="false">' +
          standalone[1] +
          "</button></div>"
        : "";
      return (
        extra +
        Object.keys(fields)
          .filter(
            (path) =>
              fields[path].fallback &&
              read(v, path.replace(/\.Key$/, "")) !== null &&
              !Object.hasOwn(read(v, path.replace(/\.Key$/, "")) ?? {}, "Key"),
          )
          .map((path) => slot(path, rules, {}, null))
          .join("")
      );
    }
    if (!["Item", "Charator"].includes(table)) return "";
    const field =
      table === "Item" ? "IconPathReference" : "CharacterIconReference";
    if (v[field] && Object.hasOwn(v[field], "Key")) return "";
    return slot(field + ".Key", rules, {}, null);
  }
  return {
    slot,
    mount,
    choice,
    missing,
    updateManual,
    mountFields,
    preload,
    local,
    pngPicker,
    pngKey,
    imageData,
  };
})();
