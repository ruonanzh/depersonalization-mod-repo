function materialShelf(el, canvas, inspector, place, open, mapUsage) {
  const shelf = document.createElement("section");
  shelf.className = "library";
  el.append(shelf);
  shelf.innerHTML = `<div class="splitGrip" role="separator" tabindex="0" aria-label="调整素材库高度" aria-orientation="horizontal" title="上下拖动调整高度，双击恢复默认"><i></i></div><div class="libbar"><b>素材库</b><nav><button data-src="recent">最近使用</button><button data-src="Mod">我的素材</button><button data-src="base">游戏本体</button><button data-src="MDJX">MDJX</button></nav><input type="search" placeholder="搜名称或资源键" aria-label="搜索素材"><span class="pager"><button title="上一页">‹</button><output></output><button title="下一页">›</button></span><button class="bring">＋ 批量导入 PNG</button><input hidden multiple type="file" accept="image/png,.png"><button class="fold">收起</button></div>
 <div class="libgrid"><div class="cards"></div><aside><button class="large" title="放大查看"></button><div class="detail"><b></b><small></small><div><button class="put">放到画布</button><button class="swap">替换选中物件</button></div></div></aside></div>
 <div class="libhelp"><label hidden><input type="checkbox">替换原有场景</label><span role="status"></span><span class="where"></span></div>
 <dialog><div class="pop"><strong></strong><button>关闭</button></div><div class="check"></div><p></p></dialog>`;
  if (!mapUsage && model.scene?.SceneTemplate?.value) {
    const button = document.createElement("button");
    button.dataset.src = "sets";
    button.textContent = "整套场景";
    shelf.querySelector("nav").append(button);
  }
  const q = (s) => shelf.querySelector(s),
    cards = q(".cards"),
    hint = q(".libhelp span"),
    replaceScene = q(".libhelp input"),
    name = q(".detail b"),
    meta = q(".detail small"),
    swap = q(".swap"),
    put = q(".put"),
    file = q("[type=file]"),
    tabbuttons = [...shelf.querySelectorAll("[data-src]")],
    prev = q(".pager button"),
    next = q(".pager button:last-child"),
    search = q("[type=search]"),
    dialog = q("dialog");
  const category = document.createElement("select"),
    group = document.createElement("select");
  category.setAttribute("aria-label", "素材分类");
  group.setAttribute("aria-label", "章节或图集");
  category.hidden = group.hidden = true;
  search.after(category, group);
  const purpose = document.createElement("select");
  purpose.setAttribute("aria-label", "素材用途");
  purpose.add(new Option("地图背景", "1020"));
  purpose.add(new Option("场景图片", "1021"));
  const area = el.classList.contains("area-map");
  if (mapUsage && !area) {
    q("nav").before(purpose);
    purpose.onchange = () => sync();
  }
  let textureType = mapUsage ? 0 : 1021;
  const materialId = key => textureType === 1021 ? key : textureType + ":" + key;
  let recent = [],
    sourceIndex;
  const prefs = (params) => query("scene_library", params).catch(() => null);
  inspector.usedAsset = (key, type = textureType) => {
    if (type !== 1021) key = type + ":" + key;
    recent = [key, ...recent.filter((k) => k !== key)].slice(0, 48);
    prefs({ key });
    if (tab === "recent") catalog();
  };
  let tab = "recent",
    page = 0,
    chosen,
    all = [],
    sets = [],
    matches = [],
    generation = 0,
    loading = false,
    pending = false;
  const labels = { Mod: "当前 Mod", base: "游戏本体", MDJX: "MDJX", sets: "整套场景" };
  const grip = q(".splitGrip"),
    body = el.querySelector(".body");
  let wished = 204,
    dragHeight,
    rows = 2;
  const pageSize = () =>
    Math.max(2, Math.floor((cards.clientWidth + 8) / 104)) * rows;
  function sizeShelf(save = false) {
    if (shelf.classList.contains("folded")) return;
    const space = body.clientHeight + cards.clientHeight;
    const max = Math.max(98, Math.floor(space - Math.max(172, space * 0.33)));
    const h = Math.max(98, Math.min(max, wished));
    rows = Math.max(1, Math.round((h + 8) / 106));
    shelf.style.setProperty("--libH", h + "px");
    shelf.style.setProperty("--rows", rows);
    shelf.classList.toggle("compact", h < 173);
    grip.setAttribute("aria-valuemin", 98);
    grip.setAttribute("aria-valuemax", max);
    grip.setAttribute("aria-valuenow", h);
    if (save) {
      wished = h;
      prefs({ height: h });
    }
  }
  grip.onpointerdown = (e) => {
    if (e.button !== 0) return;
    grip.setPointerCapture(e.pointerId);
    dragHeight = { y: e.clientY, h: cards.clientHeight };
    grip.classList.add("held");
  };
  grip.onpointermove = (e) => {
    if (!dragHeight) return;
    wished = Math.round(dragHeight.h + dragHeight.y - e.clientY);
    sizeShelf();
  };
  grip.onlostpointercapture = () => {
    dragHeight = null;
    grip.classList.remove("held");
    sizeShelf(true);
  };
  grip.ondblclick = () => {
    wished = 204;
    sizeShelf(true);
  };
  grip.onkeydown = (e) => {
    if (["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      wished = {
        Home: 98,
        End: 9999,
        ArrowUp: cards.clientHeight + 30,
        ArrowDown: cards.clientHeight - 30,
      }[e.key];
      sizeShelf(true);
    }
  };
  sizeShelf();
  const hint0 = () => textureType === 1012
    ? "先选地点，再选择图片替换图标。双击缩略图放大。"
    : area ? "拖到画布可替换当前预览的底图。双击缩略图放大。"
    : "拖到画布即可摆放，同一张图能用多次。双击缩略图放大。";
  function addFilters() {
    const { tags, paths } = sheetSnapshot.base.materials;
    const categories = new Set(), chapters = new Set(), atlases = new Set();
    const collator = new Intl.Collator("zh-CN", { numeric: true });
    for (const [resourcePath, sprite] of [...paths].sort(([a], [b]) => collator.compare(a, b)))
      all.push({ key: "path:" + resourcePath, source: "base", resourcePath, name: sprite });
    for (const row of all) {
      if (row.source !== "base") continue;
      const { categories: labels, chapter, atlas } = sceneMaterialLabels(row.name, row.resourcePath || "", tags[row.key]);
      row.categories = labels;
      row.chapter = chapter;
      row.atlas = atlas;
      if (atlas) {
        atlases.add(atlas);
        const suffix = row.name.match(/_(\d+)$/)?.[1];
        if (suffix && atlas !== "基础图片") row.name = atlas + " · " + suffix;
      }
      if (chapter) chapters.add(chapter);
      for (const label of labels) categories.add(label);
    }
    const sorted = items => [...items].sort(collator.compare);
    category.replaceChildren(new Option("全部分类", ""));
    for (const c of sorted(categories)) category.add(new Option(c, c));
    group.replaceChildren(new Option("全部章节和图集", ""));
    for (const [label, items] of [["章节", chapters], ["图集", atlases]]) {
      const section = document.createElement("optgroup");
      section.label = label;
      for (const k of sorted(items)) section.append(new Option(k,k));
      group.append(section);
    }
  }
  function catalog() {
    if (!textureType) return;
    if (sourceIndex !== index) {
      sourceIndex = index;
      cache.clear();
      const kind = textureType === 1012 ? "marker" : textureType === 1020 ? "mapBg" : "sceneImage";
      all = index
        .options(kind, doc.Data.value, { ReferenceType: textureType })
        .map(([key, title]) => {
          const source = index.matches(kind, key)[0].source;
          return {
            key,
            textureType,
            source,
            name:
              source === "Mod" ? title.replace(/_[a-f0-9]{16}$/, "") : title,
          };
        });
      if (textureType === 1021) addFilters();
    }
    category.hidden = group.hidden = tab !== "base" || textureType !== 1021;
    const byKey = new Map(all.map((t) => [materialId(t.key), t]));
    const quick = recent.map((k) => byKey.get(k)).filter(Boolean);
    const terms = search.value.toLowerCase().match(/\S+/g) || [];
    matches = (
      tab === "sets" ? sets : tab === "recent" ? quick : all.filter((t) => t.source === tab)
    ).filter(t => (tab !== "base" ||
      ((!category.value || t.categories.includes(category.value)) &&
       (!group.value || t.chapter === group.value || t.atlas === group.value))) &&
      terms.every(term => [t.key, t.name, t.chapter, t.atlas, t.categories].join(" ").toLowerCase().includes(term)));
    if (tab === "Mod") matches.reverse();
    tabbuttons.forEach((b) => {
      b.classList.toggle("on", tab === b.dataset.src);
      b.title =
        b.dataset.src === "sets" ? "按原图摆放整套素材" : (b.dataset.src === "recent"
          ? quick.length
          : all.filter((t) => t.source === b.dataset.src).length) + " 张";
    });
    draw();
  }
  const cache = new Map();
  function remember(key, value) {
    if (cache.size >= 96) cache.delete(cache.keys().next().value);
    cache.set(key, value);
  }
  async function loadPage(rows, g) {
    const pending = new Map();
    for (const row of rows) {
      if (row.source !== "base") continue;
      if (cache.has(row.key)) Object.assign(row, cache.get(row.key));
      else pending.set(materialId(row.key), row);
    }
    const keys = [...pending.keys()];
    if (!keys.length) return;
    const alive = () => generation === g && el.isConnected;
    const previews = await prefs({ previews: keys });
    if (!alive() || !previews) return;
    const images = new Map();
    await fetchScenePictures(Object.values(previews).map(p => ({ image: p.previewFile })), images, alive);
    if (!alive()) return;
    for (const [key, p] of Object.entries(previews)) {
      const image = images.get(p.previewFile);
      if (!image) continue;
      const entry = { image, geometry: p.geometry };
      const row = pending.get(key);
      Object.assign(row, entry);
      if (image.naturalWidth * image.naturalHeight <= 512 * 512) remember(row.key, entry);
    }
  }
  async function load(row) {
    if (row.source === "base") {
      if (!row.image) throw Error("不可用");
      return row.image;
    }
    if (!cache.has(row.key))
      remember(
        row.key,
        (async () => {
          const v = await query(
            "get_image",
            JSON.stringify({ type: textureType, key: row.key }),
          );
          if (!v?.data) throw Error("不可用");
          const image = new Image();
          image.src = "data:" + v.mime + ";base64," + v.data;
          await image.decode();
          return image;
        })(),
      );
    return cache.get(row.key);
  }
  async function composite(layers, g) {
    const surface = document.createElement("canvas");
    surface.width = layers[0].width;
    surface.height = layers[0].height;
    const ctx = surface.getContext("2d");
    for (const layer of layers) {
      if (g !== generation) return;
      ctx.drawImage(await load(layer), layer.x, layer.y, layer.width, layer.height);
    }
    const image = new Image();
    image.src = surface.toDataURL();
    await image.decode();
    return image;
  }
  function sync() {
    if (mapUsage) {
      const use = mapUsage();
      shelf.hidden = !use;
      const type = use === 1020 ? Number(purpose.value) : use;
      if (textureType !== type) {
        textureType = type;
        generation++;
        chosen = sourceIndex = null;
        if (!type) return;
        purpose.hidden = type === 1012;
        q("b").textContent = type === 1012 ? "地点图标素材库" : "底图素材库";
        change(tab);
      }
    }
    const target = inspector.useAsset;
    const icon = textureType === 1012;
    put.hidden = icon || area;
    put.textContent = tab === "sets" ? "按原图摆放" : mapUsage ? "添加为图层" : "放到画布";
    swap.textContent = icon ? "替换图标" : area ? "替换底图" : mapUsage ? "替换图层" : "替换选中物件";
    swap.hidden = tab === "sets";
    q(".where").textContent = tab === "sets" ? "" : target
      ? (icon ? "当前地点" : area ? "当前底图" : mapUsage ? "当前图层" : "选中物件") + " · " + target.label
      : icon ? "请先选择地点" : mapUsage ? "选中图层后可以单独替换图片" : "选中可换图的装饰物后，可以单独替换它的图片";
    replaceScene.parentElement.hidden = tab !== "sets";
    replaceScene.disabled = pending || !writable;
    put.disabled =
      el.querySelector(".add").disabled || !chosen?.image || pending;
    swap.disabled =
      !writable ||
      !target ||
      !chosen?.image ||
      (chosen.resourcePath && !target.allowPath) ||
      (target.key === chosen.key && (target.type ?? textureType) === textureType) ||
      pending;
    swap.title = target
      ? "只替换「" + target.label + "」的图片"
      : q(".where").textContent;
  }
  function pick(row) {
    chosen = row;
    for (const b of cards.children)
      b.classList.toggle("chosen", b.dataset.key === row?.key);
    name.textContent = row?.name || "";
    name.title = row?.key || "";
    const img = row?.image;
    q(".large").replaceChildren(...(img ? [img.cloneNode()] : []));
    meta.textContent = row
      ? labels[row.source] +
        (row.chapter ? " · " + row.chapter : "") +
        " · " +
        (img
          ? img.naturalWidth + " × " + img.naturalHeight
          : row.error
            ? "无法读取"
            : "读取中…")
      : "";
    sync();
  }
  function enlarge() {
    if (!chosen?.image) return;
    q("dialog strong").textContent = chosen.name + "　" + meta.textContent;
    q("dialog p").textContent = chosen.layers?.map(l => l.name).join("、") || chosen.key;
    const img = chosen.image.cloneNode();
    img.style.width = Math.min(760, img.naturalWidth * 4) + "px";
    q(".check").replaceChildren(img);
    dialog.showModal();
  }
  q("dialog button").onclick = () => dialog.close();
  q(".large").onclick = enlarge;
  let drawTimer;
  function draw() {
    clearTimeout(drawTimer);
    if (shelf.classList.contains("folded")) return;
    const n = pageSize(),
      pages = Math.ceil(matches.length / n),
      g = ++generation;
    page = Math.max(0, Math.min(page, pages - 1));
    prev.disabled = page === 0;
    next.disabled = page + 1 >= pages;
    q("output").textContent = (pages ? page + 1 : 0) + " / " + pages;
    q("output").title = matches.length + " 张";
    cards.style.setProperty(
      "--cols",
      Math.max(2, Math.floor((cards.clientWidth + 8) / 104)),
    );
    const rows = matches
      .slice(page * n, page * n + n)
      .map((row) => ({ ...row }));
    cards.replaceChildren();
    if (!rows.length)
      cards.textContent =
        search.value || category.value || group.value ? "没有匹配的素材。试试其他关键词或分类。" :
        tab === "sets" ? "拆分整张场景后，底图和物件会成套显示在这里。" : tab === "recent" && !recent.length
          ? "摆放或替换过的图片会显示在这里。可以先从其他分类选择，或导入 PNG。"
          : "这里还没有素材。可以批量导入 PNG，或切换来源。";
    const jobs = [];
    for (const row of rows) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tile";
      b.dataset.key = row.key;
      b.title = labels[row.source] + " · " + row.key;
      b.innerHTML = "<span>···</span><div></div>";
      b.lastChild.textContent = row.name;
      b.onclick = () => pick(row);
      b.ondblclick = enlarge;
      b.ondragstart = (e) => {
        if (!row.image) {
          e.preventDefault();
          return;
        }
        pick(row);
        e.dataTransfer.setData("application/x-scene-png", row.key);
        e.dataTransfer.effectAllowed = "copy";
        canvas.classList.add("landing");
      };
      b.ondragend = () => canvas.classList.remove("landing");
      cards.append(b);
      jobs.push(async () => {
        try {
          const image = row.layers ? await composite(row.layers, g) : await load(row);
          if (g !== generation) return;
          row.image = image;
          const img = row.image.cloneNode();
          img.draggable = false;
          b.firstChild.replaceChildren(img);
          b.draggable = textureType !== 1012;
        } catch {
          row.error = true;
          b.firstChild.textContent = "暂无预览";
        }
        if (row === chosen && g === generation) pick(row);
      });
    }
    pick(rows.find((r) => r.key === chosen?.key) || rows[0]);
    async function showPage() {
      await loadPage(rows, g);
      for (let j = 0; j < 3; j++)
        (async () => {
          while (g === generation && jobs.length) await jobs.shift()();
        })();
    }
    if (rows.some(r => r.source === "base" && !cache.has(r.key)))
      drawTimer = setTimeout(showPage, 90);
    else showPage();
  }
  async function insert(x, y) {
    if (!chosen?.image || pending || busy || textureType === 1012) return;
    if (area) return swap.click();
    const row = chosen;
    pending = true;
    sync();
    try {
      const ok = await place(row.layers && replaceScene.checked ? {...row, replaceScene:true} : row, x, y);
      if (ok && !row.layers) inspector.usedAsset(row.key);
      hint.textContent = ok
        ? "已摆放「" + row.name + "」。可以继续拖入，完成后点上方保存。"
        : "暂时无法放置，请等场景加载完成。";
    } finally {
      pending = false;
      sync();
    }
  }
  replaceScene.onchange = () => {
    hint.textContent = replaceScene.checked
      ? "隐藏旧布景，保留灯光和禁行区域。调高旧物件的不透明度即可恢复。"
      : "按原图摆放或拖到画布上。原有物件会保留。";
  };
  put.onclick = () => insert();
  swap.onclick = () => {
    if (!inspector.useAsset || !chosen?.image || busy) return;
    const target = inspector.useAsset;
    if (target.replace(chosen.key, chosen) === false) return;
    hint.textContent = area ? "已替换「" + target.label + "」。其他底图保持不变，记得保存。" :
      "已为「" + target.label + "」换图，其他物件保持不变。记得保存。";
    sync();
  };
  canvas.ondragover = (e) => {
    if (e.dataTransfer.types.includes("application/x-scene-png")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  canvas.ondrop = (e) => {
    e.preventDefault();
    canvas.classList.remove("landing");
    if (e.dataTransfer.getData("application/x-scene-png") === chosen?.key)
      insert(e.clientX, e.clientY);
  };
  async function change(source) {
    tab = source;
    page = 0;
    category.value = group.value = "";
    search.value = "";
    hint.textContent = hint0();
    if (source === "sets") {
      replaceScene.checked = false;
      replaceScene.onchange();
      pick(null);
      cards.replaceChildren();
      generation++;
      const layouts = await prefs({layouts:true});
      if (tab !== source) return;
      sets = (layouts || []).map((layers, i) => ({
        key: layers[0].key, source, layers,
        name: "场景 " + (i + 1) + " · " + (layers.length - 1) + " 件物件",
      })).reverse();
    }
    catalog();
  }
  tabbuttons.forEach((b) => (b.onclick = () => change(b.dataset.src)));
  prev.onclick = () => {
    page--;
    draw();
  };
  next.onclick = () => {
    page++;
    draw();
  };
  search.oninput = () => {
    page = 0;
    catalog();
  };
  category.onchange = group.onchange = search.oninput;
  search.onkeydown = (e) => e.stopPropagation();
  q(".fold").onclick = () => {
    const collapsed = shelf.classList.toggle("folded");
    clearTimeout(drawTimer);
    generation++;
    q(".fold").textContent = collapsed ? "展开素材库" : "收起";
    if (!collapsed) {
      sizeShelf();
      draw();
    }
  };
  // Start with enough space for the scene hierarchy and canvas.
  if (!open) q(".fold").click();
  q(".bring").onclick = () => file.click();
  file.onchange = () => {
    addFiles([...file.files]);
    file.value = "";
  };
  shelf.ondragover = (e) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      shelf.classList.add("incoming");
    }
  };
  shelf.ondragleave = (e) => {
    if (!shelf.contains(e.relatedTarget)) shelf.classList.remove("incoming");
  };
  shelf.ondrop = (e) => {
    e.preventDefault();
    shelf.classList.remove("incoming");
    if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]);
  };
  async function addFiles(files) {
    if (loading || busy || !writable || !files.length) return;
    const type = textureType;
    setBusy(true);
    loading = true;
    q(".bring").disabled = true;
    let errors = [],
      added = [];
    try {
      for (const [i, f] of files.entries()) {
        hint.textContent =
          "正在导入 " + (i + 1) + " / " + files.length + " · " + f.name;
        try {
          if (!/\.png$/i.test(f.name)) throw Error();
          const data = await sheetArt.imageData(f);
          const img = new Image();
          img.src = data;
          await img.decode();
          const stem =
            f.name
              .slice(0, -4)
              .replace(/[^\p{L}\p{N}_-]+/gu, "_")
              .slice(0, 64) || "PNG";
          added.push({
            type,
            key: stem + "_" + sheetArt.pngKey().slice(4),
            image: data.split(",")[1],
          });
        } catch {
          errors.push(f.name);
        }
      }
      if (added.length) {
        await request("apply", {
          action: "import_picture",
          data: initial,
          baseRevision: revision,
          params: { pictures: added, library: true },
        });
        try {
          await refresh();
        } catch {
          hint.textContent = "已导入，请点击上方「刷新可选内容」。";
          return;
        }
        chosen = { key: added.at(-1).key };
        change("Mod");
      }
      hint.textContent =
        "已导入 " +
        added.length +
        " 张到当前 Mod，尚未摆放。" +
        (errors.length ? "未导入：" + errors.join("、") : "");
    } catch (e) {
      hint.textContent =
        e.code === "CONFLICT"
          ? "场景文件已更新，请重新读取后导入。"
          : "导入失败，请检查 PNG 和当前 Mod 的写入权限。";
    } finally {
      setBusy(false);
      loading = false;
      q(".bring").disabled = false;
    }
  }
  let oldSize = pageSize();
  const ob = new ResizeObserver(() => {
    if (!el.isConnected) return ob.disconnect();
    if (!cards.clientWidth) return;
    sizeShelf();
    if (pageSize() !== oldSize) {
      const first = page * oldSize;
      oldSize = pageSize();
      page = Math.floor(first / oldSize);
      draw();
    }
  });
  ob.observe(cards);
  ob.observe(el);
  hint.textContent = hint0();
  q(".bring").disabled = !writable;
  prefs({}).then((state) => {
    if (!el.isConnected) return;
    if (state && !recent.length) recent = state.recent;
    if (state && !dragHeight) {
      wished = state.height;
      sizeShelf();
    }
    if (mapUsage && !textureType) sync();
    else catalog();
  });
  return {
    sync,
    get open() { return !shelf.classList.contains("folded"); },
    dispose() {
      clearTimeout(drawTimer);
      generation++;
      ob.disconnect();
    },
  };
}
