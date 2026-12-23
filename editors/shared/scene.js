// Only the room bundle includes the scene viewer. Source editing still uses the shared host.
{
  const { form, mount } = sheetPanel;
  const explore = () =>
    gameTypeName(doc.Data.value?.__type) === "ExploreRoomConfig";
  let dispose;
  sheetPanel.form = () => (explore() ? '<div class="scene"></div>' : form());
  sheetPanel.mount = () => {
    dispose?.();
    if (!explore()) return mount();
    $("#mod-index").hidden = true;
    dispose = mountScene($(".scene"), doc.Data.value);
  };
}
function mountScene(el, room) {
  if (raw !== initial || !canApply) {
    el.textContent =
      raw !== initial
        ? "请先保存源码修改，再查看更新后的场景。"
        : "当前窗口无法读取场景，请在工作区内打开。";
    return;
  }
  const branches = room.ArtBranchConfig?.length
    ? room.ArtBranchConfig
    : [{ BranchId: 0 }];
  el.innerHTML = `<div class="bar"><strong>探索房 · ${esc(room.Localization_RoomName?.InputText || room.RoomKey || "未命名")}</strong>
 <select aria-label="场景分支">${branches.map((b) => `<option value="${esc(b.BranchId)}">分支 ${esc(b.BranchId)}${b.BranchSceneKey ? " · " + esc(b.BranchSceneKey) : ""}</option>`).join("")}</select>
 <div class="tools"><button aria-label="缩小">−</button><output></output><button aria-label="放大">＋</button><button>适应窗口</button></div></div>
 <div class="body"><div class="side"><input type="search" placeholder="搜索场景中的对象" aria-label="搜索场景中的对象"><div class="tree"></div></div>
 <div class="stage"><canvas aria-label="探索房场景预览"></canvas><div class="info"></div></div></div>
 <div class="foot"><span class="message" role="status"></span></div>`;
  const q = (s) => el.querySelector(s),
    canvas = q("canvas"),
    ctx = canvas.getContext("2d"),
    tree = q(".tree"),
    info = q(".info"),
    select = q("select"),
    search = q("input");
  const images = new Map(),
    hidden = new Set();
  // A frame or transparent foreground must not block selection of a character underneath.
  const pixel = document.createElement("canvas");
  pixel.width = pixel.height = 1;
  const sample = pixel.getContext("2d", { willReadFrequently: true });
  let layers = [],
    selected,
    scale = 1,
    base = 1,
    tx = 0,
    ty = 0,
    w = 0,
    h = 0,
    version = 0,
    frame,
    drag,
    status = "";
  const alive = (v) => el.isConnected && version === v;
  const visible = (l) => !hidden.has(l.group);
  const hint = "只读预览 · 滚轮缩放，拖动画面，点击查看对象";
  function fit() {
    const points = layers
      .filter(visible)
      .flatMap((l) => l.corners || [[l.x, l.y]]);
    let left = Infinity,
      right = -Infinity,
      top = -Infinity,
      bottom = Infinity;
    for (const [x, y] of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
    }
    base = scale = points.length
      ? Math.min(
          (w - 54) / Math.max(0.5, right - left),
          (h - 76) / Math.max(0.5, top - bottom),
        )
      : 1;
    tx = w / 2 - (points.length ? ((left + right) * scale) / 2 : 0);
    ty = h / 2 - 10 + (points.length ? ((bottom + top) * scale) / 2 : 0);
    redraw();
  }
  function zoom(f, x = w / 2, y = h / 2) {
    const next = Math.min(base * 32, Math.max(base / 5, scale * f));
    tx = x + ((tx - x) * next) / scale;
    ty = y + ((ty - y) * next) / scale;
    scale = next;
    redraw();
  }
  const buttons = el.querySelectorAll(".tools button");
  buttons[0].onclick = () => zoom(0.8);
  buttons[1].onclick = () => zoom(1.25);
  buttons[2].onclick = fit;
  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    if (!el.isConnected) return;
    const r = devicePixelRatio || 1;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const shown = layers.filter(visible);
    for (const l of shown) {
      if (!l.bitmap) continue;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(scale, -scale);
      ctx.transform(...l.matrix);
      ctx.globalAlpha = l.alpha;
      ctx.imageSmoothingEnabled =
        scale * Math.hypot(...l.matrix.slice(0, 2)) < 2;
      ctx.drawImage(l.bitmap, 0, 0, l.width, l.height);
      ctx.restore();
    }
    for (const l of shown) {
      if (l.bitmap && selected?.id !== l.id) continue;
      const x = tx + l.x * scale,
        y = ty - l.y * scale;
      ctx.beginPath();
      if (l.bitmap) {
        for (const i of [0, 1, 3, 2]) {
          const [a, b] = l.corners[i];
          ctx.lineTo(tx + a * scale, ty - b * scale);
        }
        ctx.closePath();
      } else {
        ctx.rect(x - 8, y - 8, 16, 16);
        ctx.fillStyle = l.group === "交互点" ? "#13727a" : "#774525";
        ctx.fill();
      }
      ctx.strokeStyle = l.id === selected?.id ? "#ffdc67" : "#fff";
      ctx.lineWidth = l.id === selected?.id ? 3 : 1.5;
      ctx.stroke();
    }
    q("output").textContent = Math.round((scale / base) * 100) + "%";
    info.textContent = selected
      ? selected.group +
        " · " +
        selected.name +
        "　水平 " +
        selected.x.toFixed(2) +
        "　垂直 " +
        selected.y.toFixed(2)
      : status || hint;
    canvas.dataset.loaded = String(layers.filter((l) => l.bitmap).length);
  }
  function choose(l, center = false) {
    selected = l;
    for (const b of tree.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(+b.dataset.id === l?.id));
    if (l) {
      const b = tree.querySelector('[data-id="' + l.id + '"]');
      if (b) {
        b.parentElement.open = true;
        b.scrollIntoView({ block: "nearest" });
      }
      if (center) {
        const mid = l.corners
          ? [
              (l.corners[0][0] + l.corners[3][0]) / 2,
              (l.corners[0][1] + l.corners[3][1]) / 2,
            ]
          : [l.x, l.y];
        tx = w / 2 - mid[0] * scale;
        ty = h / 2 + mid[1] * scale;
      }
    }
    redraw();
  }
  function list() {
    tree.innerHTML = "";
    for (const group of new Set(layers.map((l) => l.group))) {
      const items = [
        ...new Map(
          layers
            .filter(
              (l) =>
                visible(l) &&
                l.group === group &&
                l.name
                  .toLowerCase()
                  .includes(search.value.trim().toLowerCase()),
            )
            .map((l) => [l.id, l]),
        ).values(),
      ];
      if (!items.length) continue;
      const d = document.createElement("details");
      d.open = true;
      d.innerHTML =
        "<summary>" + esc(group) + " · " + items.length + "</summary>";
      for (const l of items) {
        const b = document.createElement("button");
        b.textContent = l.name;
        b.dataset.id = l.id;
        if (l.bitmap) {
          const thumb = document.createElement("canvas");
          thumb.width = thumb.height = 36;
          const s = 34 / Math.max(l.width, l.height);
          thumb
            .getContext("2d")
            .drawImage(
              l.bitmap,
              (36 - s * l.width) / 2,
              (36 - s * l.height) / 2,
              l.width * s,
              l.height * s,
            );
          b.prepend(thumb);
        }
        b.setAttribute("aria-pressed", String(selected?.id === l.id));
        b.onclick = () => choose(l, true);
        d.append(b);
      }
      tree.append(d);
    }
  }
  search.oninput = list;
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, tx, ty };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    tx = drag.tx + e.clientX - drag.x;
    ty = drag.ty + e.clientY - drag.y;
    redraw();
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const click = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4;
    drag = null;
    if (!click) return;
    const x = (e.offsetX - tx) / scale,
      y = (ty - e.offsetY) / scale;
    const hit =
      layers.findLast(
        (l) =>
          visible(l) &&
          !l.bitmap &&
          Math.max(Math.abs(l.x - x), Math.abs(l.y - y)) * scale <= 9,
      ) ||
      layers.findLast((l) => {
        if (!visible(l) || !l.bitmap) return false;
        const p = new DOMMatrix(l.matrix).inverse().transformPoint({ x, y });
        if (!(p.x >= 0 && p.x < l.width && p.y >= 0 && p.y < l.height))
          return false;
        sample.clearRect(0, 0, 1, 1);
        sample.drawImage(
          l.bitmap,
          Math.floor(p.x),
          Math.floor(p.y),
          1,
          1,
          0,
          0,
          1,
          1,
        );
        return sample.getImageData(0, 0, 1, 1).data[3] > 0;
      });
    search.value = "";
    list();
    choose(hit);
  };
  async function decode(key, data, v) {
    if (!data) return;
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    if (!alive(v)) return;
    images.set(key, img);
  }
  function paint(l) {
    const img = images.get(l.image);
    if (!img) return;
    l.bitmap = img;
    if (l.tint.every((t) => t === 1)) return;
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const pixels = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < pixels.data.length; i += 4)
      for (let j = 0; j < 3; j++) pixels.data[i + j] *= l.tint[j];
    g.putImageData(pixels, 0, 0);
    l.bitmap = c;
  }
  async function loadBranch() {
    const v = ++version;
    layers = [];
    selected = null;
    search.value = "";
    hidden.clear();

    list();
    q(".foot").innerHTML = '<span class="message" role="status"></span>';
    status = "正在读取布景与人物…";
    redraw();
    try {
      const result = await query("room_scene", Number(select.value));
      if (!alive(v)) return;
      layers = result.layers;
      for (const id of result.branches) {
        if (!Array.from(select.options).some((o) => Number(o.value) === id))
          select.add(new Option("分支 " + id, String(id)));
      }
      if (layers.some((l) => l.group !== "交互点")) hidden.add("交互点");
      status = layers.length ? "" : "这个分支没有可显示的对象";
      for (const group of new Set(layers.map((l) => l.group))) {
        const label = document.createElement("label");
        label.innerHTML = '<input checked type="checkbox">' + esc(group);
        label.firstChild.checked = !hidden.has(group);
        label.firstChild.onchange = (e) => {
          if (e.target.checked) hidden.delete(group);
          else hidden.add(group);
          if (selected?.group === group) selected = null;
          list();
          redraw();
        };
        q(".foot").insertBefore(label, q(".message"));
      }
      list();
      fit();
      const message = result.missingScene
        ? "找不到布景 " + result.scene
        : result.scene
          ? result.origin + " · " + result.scene
          : "当前房间";
      const note =
        (result.offline ? " · 仅使用本地素材" : "") +
        (result.disabledRoots ? " · 正在预览文件中停用的图层" : "");
      q(".message").textContent = message + note + " · 正在载入图片…";
      const keys = [
        ...new Set(
          layers.map((l) => l.image).filter((k) => k && !images.has(k)),
        ),
      ];
      for (let i = 0; i < keys.length; i += 8) {
        const batch = keys.slice(i, i + 8);
        const cached = batch.filter((k) => !k.includes("/"));
        const files = cached.length
          ? await query("scene_images", cached).catch(() => ({}))
          : {};
        if (!alive(v)) return;
        await Promise.allSettled(
          batch.map(async (k) =>
            decode(
              k,
              k.includes("/")
                ? (await request("readFile", { path: k })).data
                : files[k],
              v,
            ),
          ),
        );
        if (!alive(v)) return;
        for (const l of layers) if (!l.bitmap && images.has(l.image)) paint(l);
        redraw();
      }
      for (const l of layers) if (!l.bitmap && images.has(l.image)) paint(l);
      const missing = layers.filter(
        (l) => !l.bitmap && l.group !== "交互点",
      ).length;
      list();
      q(".message").textContent =
        message + note + (missing ? " · " + missing + " 个对象用方框代替" : "");
      redraw();
    } catch {
      if (alive(v)) {
        status = "无法读取场景，请重新读取文件。";
        redraw();
      }
    }
  }
  const resize = new ResizeObserver(() => {
    if (!el.isConnected) {
      resize.disconnect();
      images.clear();
      layers = [];
      return;
    }
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * devicePixelRatio;
    canvas.height = h * devicePixelRatio;
    fit();
  });
  resize.observe(canvas);
  select.onchange = loadBranch;
  loadBranch();
  return () => {
    version++;
    resize.disconnect();
    cancelAnimationFrame(frame);
    images.clear();
  };
}
