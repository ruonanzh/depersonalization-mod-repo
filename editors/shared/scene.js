const scenePictures = new Map();
sheetPanel.clearPictures = () => scenePictures.clear();
sheetPanel.pendingPictures = () =>
  [...scenePictures]
    .filter(([key]) => raw.includes('"' + key + '"'))
    .map(([key, img]) => ({ key, image: img.src.split(",")[1] }));
// Only the room bundle includes the scene viewer. Source editing still uses the shared host.
{
  const { form, mount } = sheetPanel;
  const explore = () =>
    !!model.scene?.SceneTemplate?.value ||
    ["ExploreRoomConfig", "BattleRoomConfig"].includes(
      gameTypeName(doc.Data.value?.__type),
    );
  let dispose, view;
  sheetPanel.form = () => (explore() ? '<div class="scene"></div>' : form());
  sheetPanel.mount = () => {
    view = dispose?.() ?? view;
    if (!explore()) return mount();
    dispose = mountScene($(".scene"), doc.Data.value, view);
  };
}
function mountScene(el, room, view) {
  if (!canApply) {
    el.textContent = "当前窗口无法读取场景，请在工作区内打开。";
    return;
  }
  const branches = room.ArtBranchConfig?.length
    ? room.ArtBranchConfig
    : [{ BranchId: 0 }];
  el.innerHTML = `<div class="bar"><strong>${roomTitles[gameTypeName(room.__type)] || "场景模板"} · ${esc(room.Localization_RoomName?.InputText || room.RoomKey || room.TemplateName || "未命名")}</strong>
 <button class="settings">场景设置</button><button class="add">添加</button><button class="undo">撤销</button><button class="redo">重做</button>
 <select aria-label="场景分支">${branches.map((b) => `<option value="${esc(b.BranchId)}">分支 ${esc(b.BranchId)}${b.BranchSceneKey ? " · " + esc(b.BranchSceneKey) : ""}</option>`).join("")}</select>
 <div class="tools"><button aria-label="缩小">−</button><output></output><button aria-label="放大">＋</button><button>适应窗口</button></div></div>
 <div class="battle"></div><div class="body"><div class="side"><input type="search" placeholder="搜索场景中的对象" aria-label="搜索场景中的对象"><div class="tree"></div></div>
 <div class="stage"><canvas aria-label="探索房场景预览"></canvas><div class="info"></div></div><div class="inspector"></div></div>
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
  const undo = [],
    redo = [];
  let objects = [],
    scene = {},
    camera = false,
    counts = {},
    pendingSelection;
  const inspector = q(".inspector");
  const selection = () =>
    selected
      ? {
          trail: selected.object?.trail,
          group: selected.group,
          name: selected.name,
          polygon: selected.polygon,
          componentIndex: selected.componentIndex,
        }
      : pendingSelection;
  if (view) {
    if (!Array.from(select.options).some((o) => o.value === view.branch))
      select.add(new Option("分支 " + view.branch, view.branch));
    select.value = view.branch;
    search.value = view.search;
    for (const group of view.hidden) hidden.add(group);
    ({ scale, base, tx, ty, camera, counts, pendingSelection } = view);
  }
  const visible = (l) =>
    !hidden.has(l.group) && (!l.side || counts[l.side] === l.count);
  const settings = () => {
    selected = null;
    inspect();
    redraw();
  };
  function history() {
    q(".undo").disabled = !undo.length;
    q(".redo").disabled = !redo.length;
    q(".add").disabled = !writable;
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(raw);
    raw = from.pop();
    parse();
    dirty();
    history();
    loadBranch(true);
  }
  q(".undo").onclick = () => restore(undo, redo);
  q(".redo").onclick = () => restore(redo, undo);
  q(".settings").onclick = settings;
  q(".add").onclick = () => {
    selected = null;
    inspect("add");
    inspector.scrollTop = 0;
    redraw();
  };
  history();
  function edit(change, next, local = false, newRef) {
    if (!writable || !el.isConnected) return;
    const previous = raw;
    try {
      if (change) change();
      const text = next ?? model.encode();
      pendingEncoding = false;
      if (text === previous) {
        dirty();
        return;
      }
      raw = text;
      if (!local) parse();
      dirty();
      undo.push(previous);
      while (
        undo.length > 1 &&
        (undo.length > 32 || undo.reduce((s, t) => s + t.length, 0) > 24000000)
      )
        undo.shift();
      redo.length = 0;
      history();
      if (local) {
        if (!selected)
          q(".bar strong").textContent =
            (roomTitles[gameTypeName(room.__type)] || "场景模板") +
            " · " +
            (doc.Data.value.Localization_RoomName?.InputText ||
              room.RoomKey ||
              room.TemplateName ||
              "未命名");
        redraw();
        return;
      }
      if (next) selected = null;
      pendingSelection = newRef ? { newRef } : selection();
      loadBranch(true);
    } catch (e) {
      raw = previous;
      parse();
      notice(e.message);
      loadBranch(true);
    }
  }
  async function operation(op) {
    if (!writable || busy) return;
    setBusy(true);
    try {
      const res = await query("draft_scene", {
        operation: op,
        source: raw,
        branch: Number(select.value),
      });
      if (res.blocked) {
        if (res.references?.length)
          notice("未删除。仍有事件或其他对象引用它，请先处理关联内容。");
        else {
          const keep = document.createElement("button");
          keep.textContent = "保留同位置的交互点，仅删除物件";
          keep.onclick = () =>
            operation({
              ...op,
              keepInteractionRefs: res.interactions.map((i) => i.ref),
            });
          inspector.append(keep);
        }
      } else {
        search.value = "";
        edit(null, res.source, false, res.nodeRef);
        return true;
      }
    } catch (e) {
      notice("没有改动。请确认名称未重复、所选对象可操作且属于当前分支。");
    } finally {
      setBusy(false);
    }
  }
  function inspect(mode) {
    inspector.scrollTop = 0;
    sceneInspector(inspector, {
      inspect,
      mode,
      selected,
      relations:
        selected && !selected.side && selected.group !== "灯光"
          ? sceneRelations(selected, layers)
          : [],
      navigate(layer) {
        hidden.delete(layer.group);
        for (const input of el.querySelectorAll(".foot input"))
          if (input.dataset.group === layer.group) input.checked = true;
        search.value = "";
        list();
        choose(layer, true);
      },
      objects,
      scene,
      branch: Number(select.value),
      edit,
      operation,
      center: () => ({
        x: (w / 2 - tx) / scale,
        y: (ty - h / 2) / scale,
        z: 0,
      }),
    });
    sheetArt.mount(inspector, inspector.scenePicture);
  }
  function battle() {
    const bar = q(".battle");
    bar.replaceChildren();
    for (const side of ["我方", "敌方", "观察者"]) {
      const sizes = [
        ...new Set(layers.filter((l) => l.side === side).map((l) => l.count)),
      ].sort((a, b) => a - b);
      if (!sizes.length) continue;
      if (!sizes.includes(counts[side])) counts[side] = sizes[0];
      if (side === "观察者") continue;
      const box = document.createElement("select");
      box.setAttribute("aria-label", side + "人数");
      for (const n of sizes) box.add(new Option(side + " " + n + " 人", n));
      box.value = counts[side];
      box.onchange = () => {
        counts[side] = Number(box.value);
        settings();
        list();
      };
      bar.append(box);
    }
    const cfg = model.scene.Room?.value;
    if (cfg?.CameraSize || cfg?.BattleConfig?.CameraSize) {
      const button = document.createElement("button");
      button.textContent = "镜头范围示意";
      button.setAttribute("aria-pressed", camera);
      button.onclick = () => {
        camera = !camera;
        button.setAttribute("aria-pressed", camera);
        redraw();
      };
      bar.append(button);
    }
  }
  const hint = "滚轮缩放 · 拖动空白处平移 · 选中后拖动物件";
  function fit() {
    const points = layers
      .filter(visible)
      .flatMap((l) => l.points || l.corners || [[l.x, l.y]]);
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
    if (!hidden.has("寻路网格"))
      for (const g of scene.walkGrids ?? []) {
        if (!g.aligned) continue;
        const left = tx + (g.x - g.width / 2) * scale,
          top = ty - (g.y + g.height / 2) * scale;
        const width = g.width * scale,
          height = g.height * scale,
          step = g.step * scale;
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,.5)";
        ctx.strokeRect(left, top, width, height);
        if (
          step >= 4 &&
          Number.isFinite(left + top + width + height) &&
          Math.max(width, height) / step < 10000
        ) {
          ctx.beginPath();
          for (
            let x = left + step;
            x < left + width && x < w && x > left;
            x += step
          ) {
            if (x >= 0) {
              ctx.moveTo(x, top);
              ctx.lineTo(x, top + height);
            }
          }
          for (
            let y = top + step;
            y < top + height && y < h && y > top;
            y += step
          ) {
            if (y >= 0) {
              ctx.moveTo(left, y);
              ctx.lineTo(left + width, y);
            }
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    for (const l of shown) {
      if (l.component || l.points || l.side) {
        drawSceneGuide(ctx, l, scale, tx, ty, l === selected);
        continue;
      }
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
        ctx.fillStyle = l.group === "交互点" ? "#176baf" : "#774525";
        ctx.fill();
      }
      ctx.strokeStyle = l.id === selected?.id ? "#ffdc67" : "#fff";
      ctx.lineWidth = l.id === selected?.id ? 3 : 1.5;
      ctx.stroke();
    }
    if (camera) {
      const room = model.scene.Room.value,
        cfg = room.CameraSize ? room : room.BattleConfig,
        off = cfg.CameraOffset ?? { x: 0, y: 0 };
      const half = cfg.CameraSize * scale;
      ctx.save();
      ctx.strokeStyle = "#f7dc79";
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(
        tx + off.x * scale - (half * 16) / 9,
        ty - off.y * scale - half,
        (2 * half * 16) / 9,
        2 * half,
      );
      ctx.restore();
    }
    q("output").textContent = Math.round((scale / base) * 100) + "%";
    info.textContent = selected
      ? groupLabel(selected.group) +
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
    inspect();
    inspector.scrollTop = 0;
    for (const b of tree.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(+b.dataset.id === l?.id));
    if (l) {
      const b = tree.querySelector('[data-id="' + l.id + '"]');
      if (b) {
        b.parentElement.open = true;
        b.scrollIntoView({ block: "nearest" });
      }
      if (center) {
        const mid = l.points?.length
          ? [0, 1].map(
              (axis) =>
                l.points.reduce((sum, p) => sum + p[axis], 0) / l.points.length,
            )
          : l.corners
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
  const groupLabel = (group) => (group === "交互点" ? "互动与事件" : group);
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
        "<summary>" +
        esc(groupLabel(group)) +
        " · " +
        items.length +
        "</summary>";
      for (const l of items) {
        const b = document.createElement("button");
        b.textContent =
          l.name +
          (l.components?.length > 1 ? " × " + l.components.length : "");
        b.dataset.group = group;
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
    if (
      writable &&
      selected?.object?.parent &&
      (!selected.points ||
        selected.component?.offset ||
        selected.component?.center) &&
      pick(e)?.id === selected.id
    ) {
      drag.object = selected.object;
      if (selected.station || selected.points) drag.guide = selected;
      drag.layers = layers
        .filter((l) =>
          drag.guide
            ? l === drag.guide ||
              (drag.guide.points && l.component === drag.guide.component)
            : l.object === drag.object && !l.station?.IsWorld,
        )
        .map((l) => [l, l.x, l.y, l.matrix, l.corners, l.points]);
    }
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    if (drag.object) {
      const dx = (e.clientX - drag.x) / scale,
        dy = (drag.y - e.clientY) / scale;
      for (const [l, x, y, m, c, p] of drag.layers) {
        l.x = x + dx;
        l.y = y + dy;
        if (m) l.matrix = [...m.slice(0, 4), m[4] + dx, m[5] + dy];
        if (c) l.corners = c.map(([a, b]) => [a + dx, b + dy]);
        if (p) l.points = p.map(([a, b]) => [a + dx, b + dy]);
      }
      redraw();
      return;
    }
    tx = drag.tx + e.clientX - drag.x;
    ty = drag.ty + e.clientY - drag.y;
    redraw();
  };
  canvas.onpointercancel = () => {
    if (drag?.object) loadBranch(true);
    drag = null;
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const click = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4;
    const last = drag;
    drag = null;
    if (last.object && !click) {
      if (last.guide)
        return edit(() =>
          moveSceneGuide(
            last.guide,
            (e.clientX - last.x) / scale,
            (last.y - e.clientY) / scale,
          ),
        );
      const o = last.object;
      edit(() =>
        moveSceneObject(
          o,
          o.position.x + (e.clientX - last.x) / scale,
          o.position.y + (last.y - e.clientY) / scale,
        ),
      );
      return;
    }
    if (!click) return;
    if (last.object)
      for (const [l, x, y, m, c, p] of last.layers)
        Object.assign(l, { x, y, matrix: m, corners: c, points: p });
    search.value = "";
    list();
    choose(pick(e));
  };
  function pick(e) {
    const x = (e.offsetX - tx) / scale,
      y = (ty - e.offsetY) / scale;
    const marker = layers.findLast(
      (l) =>
        visible(l) &&
        !l.bitmap &&
        !l.points &&
        Math.max(Math.abs(l.x - x), Math.abs(l.y - y)) * scale <= 9,
    );
    if (marker) return marker;
    const image = layers.findLast((l) => {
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
    // A visible outline can be clicked even over an opaque background.
    // Inside the outline, keep the sprite selectable.
    let best = image,
      priority = image ? 2 : Infinity,
      area = Infinity;
    ctx.save();
    ctx.resetTransform();
    ctx.lineWidth = 8 / scale;
    for (const l of layers) {
      if (!visible(l) || !l.points?.length) continue;
      const shape = new Path2D();
      for (const [px, py] of l.points) shape.lineTo(px, py);
      shape.closePath();
      const edge = ctx.isPointInStroke(shape, x, y);
      if (!edge && !ctx.isPointInPath(shape, x, y)) continue;
      const rank = (edge ? 0 : 3) + (l.group === "禁行区域" ? 1 : 0);
      if (rank > priority) continue;
      const size = l.points.reduce((sum, [px, py], i) => {
        const [u, v] = l.points[(i + 1) % l.points.length];
        return sum + px * v - py * u;
      }, 0);
      if (rank < priority || Math.abs(size) < area) {
        best = l;
        priority = rank;
        area = Math.abs(size);
      }
    }
    ctx.restore();
    return best;
  }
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
  async function loadBranch(keep = false) {
    const v = ++version;
    if (keep) pendingSelection = selection();
    layers = [];
    selected = null;
    if (!keep) search.value = "";
    inspector.replaceChildren();
    if (!keep) {
      hidden.clear();
      pendingSelection = null;
    }

    list();
    q(".foot").innerHTML = '<span class="message" role="status"></span>';
    q(".add").disabled = true;
    status = "正在读取布景与人物…";
    redraw();
    try {
      const result = await query("room_scene", {
        branch: Number(select.value),
        source: raw,
        drafts: [...scenePictures].map(([key, img]) => ({
          key,
          width: img.naturalWidth,
          height: img.naturalHeight,
        })),
      });
      if (!alive(v)) return;
      scene = result;
      objects = sceneObjects(model.scene, Number(select.value));
      q(".add").disabled = !writable;
      const byTrail = new Map(objects.map((o) => [o.trail, o]));
      layers = result.layers;
      for (const l of layers) {
        l.object = byTrail.get(l.trail);
        if (scenePictures.has(l.image))
          images.set(l.image, scenePictures.get(l.image));
      }
      for (const l of sceneOverlays(objects, result.walkMask)) {
        if (l.group === "辅助框") continue;
        l.id = layers.length;
        layers.push(l);
      }
      if (!keep)
        for (const group of [
          "灯光",
          "禁行区域",
          "互动范围",
          "互动时的玩家站立位置",
          "寻路网格",
        ])
          hidden.add(group);
      battle();
      const next =
        pendingSelection &&
        layers.find((l) =>
          pendingSelection.newRef
            ? l.object && sceneRef(l.object.node) === pendingSelection.newRef
            : l.object?.trail === pendingSelection.trail &&
              l.group === pendingSelection.group &&
              (l.name === pendingSelection.name ||
                (l.textureKey && l.object)) &&
              l.polygon === pendingSelection.polygon &&
              l.componentIndex === pendingSelection.componentIndex,
        );
      pendingSelection = null;
      if (next) {
        selected = next;
        hidden.delete(next.group);
      }
      inspect();
      for (const id of result.branches) {
        if (!Array.from(select.options).some((o) => Number(o.value) === id))
          select.add(new Option("分支 " + id, String(id)));
      }
      if (!keep && layers.some((l) => visible(l) && l.group !== "交互点"))
        hidden.add("交互点");
      status = layers.length ? "" : "这个分支没有可显示的对象";
      for (const group of new Set([
        ...layers.map((l) => l.group),
        ...(result.walkGrids?.some((g) => g.aligned) ? ["寻路网格"] : []),
      ])) {
        const label = document.createElement("label");
        label.innerHTML =
          '<input checked type="checkbox">' + esc(groupLabel(group));
        label.firstChild.checked = !hidden.has(group);
        label.firstChild.dataset.group = group;
        label.dataset.group = group;
        label.firstChild.onchange = (e) => {
          if (e.target.checked) hidden.delete(group);
          else hidden.add(group);
          if (selected?.group === group && !e.target.checked) settings();
          list();
          redraw();
        };
        q(".foot").insertBefore(label, q(".message"));
      }
      list();
      if (!keep) fit();
      else redraw();
      const message = result.missingScene
        ? "找不到场景模板 " + result.scene
        : result.scene
          ? result.origin + " · " + result.scene
          : model.scene.SceneTemplate
            ? "当前场景模板"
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
        (l) =>
          !l.component &&
          !l.points &&
          !l.side &&
          !l.bitmap &&
          l.group !== "交互点",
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
    if (view) redraw();
    else fit();
  });
  resize.observe(canvas);
  select.onchange = () => {
    view = null;
    loadBranch();
  };
  loadBranch(!!view);
  return () => {
    version++;
    resize.disconnect();
    cancelAnimationFrame(frame);
    images.clear();
    return {
      scale,
      base,
      tx,
      ty,
      counts,
      camera,
      hidden,
      branch: select.value,
      search: search.value,
      pendingSelection: selection(),
    };
  };
}
