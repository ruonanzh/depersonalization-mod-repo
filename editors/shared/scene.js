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
  let probe, probeImage;
  const probeButton = document.createElement("button");
  if (gameTypeName(room.__type) !== "BattleRoomConfig") {
    probeButton.textContent = "人物遮挡预览";
    probeButton.title = "拖动预览人物或脚下的圆环，检查前后遮挡。预览人物不会保存。";
    probeButton.setAttribute("aria-pressed","false");
    q(".redo").after(probeButton);
    probeButton.onclick = async () => {
      probe = probe ? null : {x:(w/2-tx)/scale,y:(ty-h/2)/scale,
        depth:{group:"Chara",order:0,z:0}};
      probeButton.setAttribute("aria-pressed", String(!!probe));
      redraw();
      if (!probe || probeImage) return;
      try {
        const ref = JSON.stringify({source:"base",table:"RoleModel",id:"Model_Custom_000"});
        const v = await query("get_image", ref);
        const image = new Image();
        image.src = "data:" + v.mime + ";base64," + v.data;
        await image.decode();
        probeImage = image;
        redraw();
      } catch { /* Offline preview keeps the silhouette. */ }
    };
  }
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
    !l.internal &&
    !(l.actor && unit(l.actor)?.IsHideCreate) &&
    (!hidden.has(mainLayer(l).group) ||
      selected === l ||
      ((l.station || l.group === "互动范围") &&
        selected?.group === "交互点" &&
        selected.object &&
        (l.owner ?? l.object) === selected.object)) &&
    (!l.side || counts[l.side] === l.count);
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
  // Use the same root transform as the preview. Apply its change to already decoded sprites.
  function basis(o) {
    const p = (x, y) => positionInRoot({ x, y, z: 0 }, o.ancestors),
      a = p(0, 0),
      b = p(1, 0),
      c = p(0, 1);
    return new DOMMatrix([
      b.x - a.x,
      b.y - a.y,
      c.x - a.x,
      c.y - a.y,
      a.x,
      a.y,
    ]);
  }
  function geometry(before, flip = false) {
    const root = selected.object;
    const delta = basis(root);
    if (flip) delta.scaleSelf(-1, 1);
    delta.multiplySelf(before.inverse());
    if (!Number.isFinite(delta.a)) return loadBranch(true);
    for (const o of objects)
      if (o.position && o.ancestors.includes(root.transform))
        Object.assign(
          o.position,
          positionInRoot({ x: 0, y: 0, z: 0 }, o.ancestors),
        );
    for (const l of layers) {
      if (flip && l.actor !== selected) continue;
      if (!(
        l.object?.ancestors.includes(root.transform) ||
        l.trail?.startsWith(root.trail + "/")
      ))
        continue;
      const { x, y } = delta.transformPoint(l);
      l.x = x;
      l.y = y;
      if (l.matrix) {
        const m = delta.multiply(new DOMMatrix(l.matrix));
        l.matrix = [m.a, m.b, m.c, m.d, m.e, m.f];
        l.corners = l.corners.map(([x, y]) => {
          const p = delta.transformPoint({ x, y });
          return [p.x, p.y];
        });
      }
    }
    guides();
  }
  function guides() {
    const prev = layers.filter((l) => l.overlay);
    const updated = sceneOverlays(objects, scene.walkMask).filter(
      (l) => l.group !== "辅助框",
    );
    if (
      prev.length !== updated.length ||
      updated.some((l, i) => prev[i].group !== l.group)
    )
      return loadBranch(true);
    updated.forEach((l, i) => Object.assign(prev[i], l));
    redraw();
  }
  function refreshPanel() {
    const scroll = inspector.scrollTop,
      open = [...inspector.querySelectorAll("details")].map((d) => d.open);
    inspect();
    inspector.querySelectorAll("details").forEach((d, i) => {
      if (i < open.length) d.open = open[i];
    });
    inspector.scrollTop = scroll;
  }
  function edit(change, next, update = "data", newRef) {
    if (!writable || !el.isConnected) return;
    const previous = raw;
    try {
      const before =
        (update === "geometry" || update === "flip") && basis(selected.object);
      if (change) change();
      const text = next ?? model.encode();
      pendingEncoding = false;
      if (text === previous) {
        dirty();
        return;
      }
      raw = text;
      if (next) parse();
      dirty();
      undo.push(previous);
      while (
        undo.length > 1 &&
        (undo.length > 32 || undo.reduce((s, t) => s + t.length, 0) > 24000000)
      )
        undo.shift();
      redo.length = 0;
      history();
      if (before) return geometry(before, update === "flip");
      if (update === "guides") return guides();
      if (update === "panel") {
        refreshPanel();
        return;
      }
      if (update === "tree") {
        list();
        refreshPanel();
        redraw();
        return;
      }
      if (update === "label") {
        const h = inspector.querySelector("h3");
        h.textContent = labelOf(selected);
        preview();
        list();
        redraw();
        return;
      }
      if (update === "data") {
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
      loadBranch(true, update === "asset");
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
        edit(null, res.source, "structure", res.nodeRef);
        return true;
      }
    } catch (e) {
      notice("没有改动。请确认名称未重复、所选对象可操作且属于当前分支。");
    } finally {
      setBusy(false);
    }
  }
  const shelf = gameTypeName(room.__type) === "BattleRoomConfig"
    ? null : materialShelf(el, canvas, inspector, placeAsset);
  async function placeAsset(asset, x, y) {
    if (busy || q(".add").disabled) return false;
    const rect = canvas.getBoundingClientRect();
    const pos = x == null ? null : {
      x: (x - rect.left - tx) / scale, y: (ty - y + rect.top) / scale, z: 0,
    };
    selected = null;
    const success = await inspect("图片装饰", pos, asset);
    if (!success) settings();
    return success;
  }
  function inspect(mode, placement, asset) {
    inspector.scrollTop = 0;
    const result = sceneInspector(inspector, {
      asset,
      inspect,
      labelOf,
      mode,
      selected,
      relations:
        selected && !selected.side && selected.group !== "灯光"
          ? sceneRelations(selected, layers).filter(
              (r) =>
                !r.layer.internal &&
                (!r.nearby ||
                  (r.layer.group === "交互点" && !unit(r.layer)?.IsBornNode)),
            )
          : [],
      navigate(layer) {
        if (search.value) {
          search.value = "";
          list();
        }
        choose(layer, true);
      },
      objects,
      scene,
      branch: Number(select.value),
      edit,
      operation,
      center: () => placement || ({
        x: (w / 2 - tx) / scale,
        y: (ty - h / 2) / scale,
        z: 0,
      }),
    });
    if (selected && !mode) preview();
    sheetArt.mount(inspector, inspector.scenePicture);
    shelf?.sync();
    return result;
  }
  function preview() {
    const h = inspector.querySelector("h3"),
      img = selected?.portrait?.bitmap || selected?.bitmap;
    if (!h) return;
    h.querySelector("canvas")?.remove();
    if (!img) return;
    h.prepend(thumb(img, 60));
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
      .filter((l) => visible(l) && !(exploration && l.name === "mask"))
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
  function sortedSprites(shown) {
    const sprites = shown.filter(l=>l.bitmap);
    if (probe) sprites.push(probe);
    const y = l => l.depth.center ? (l.corners[0][1]+l.corners[3][1])/2 : l.y;
    return sprites.sort((a,b)=>compareSceneDepth(a.depth,b.depth,y(a),y(b)));
  }
  function drawProbe() {
    ctx.save();
    ctx.translate(tx + probe.x*scale, ty - probe.y*scale);
    ctx.scale(scale/64,scale/64);
    ctx.imageSmoothingEnabled=false;
    if (probeImage) ctx.drawImage(probeImage,-probeImage.width/2,-probeImage.height);
    else {
      ctx.fillStyle="#ffc467";
      for (const rect of [[-7,-48,14,14],[-9,-33,18,20],[-7,-13,5,13],[2,-13,5,13]])
        ctx.fillRect(...rect);
    }
    ctx.restore();
  }
  function draw() {
    frame = 0;
    if (!el.isConnected) return;
    const r = devicePixelRatio || 1;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const shown = layers.filter(visible);
    for (const l of sortedSprites(shown)) {
      if (l === probe) { drawProbe(); continue; }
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
      if (l.actor || (probe && l !== selected)) continue;
      if (l.portrait?.bitmap && !unit(l)?.IsHideCreate && selected !== l)
        continue;
      if (l.portrait?.bitmap && !unit(l)?.IsHideCreate) {
        ctx.strokeStyle = "#ffd46a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i of [0, 1, 3, 2]) {
          const [x, y] = l.portrait.corners[i];
          ctx.lineTo(tx + x * scale, ty - y * scale);
        }
        ctx.closePath();
        ctx.stroke();
        continue;
      }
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
    if (probe) {
      ctx.beginPath();
      ctx.arc(tx+probe.x*scale,ty-probe.y*scale,7,0,2*Math.PI);
      ctx.strokeStyle="#134044";ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle="#75ffef";ctx.lineWidth=2;ctx.stroke();
    }
    if (selected && inspector.pivot && !probe && writable) {
      const p = drag?.anchor || selected;
      ctx.beginPath();
      ctx.arc(tx+p.x*scale,ty-p.y*scale,6,0,2*Math.PI);
      ctx.fillStyle="#ffcc45"; ctx.fill();
      ctx.strokeStyle="#523911";ctx.lineWidth=2;ctx.stroke();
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
    info.textContent = probe ? "拖动人物或脚下圆环查看遮挡，单击可选中场景物件。再次点击「人物遮挡预览」退出。" : selected
      ? groupLabel(selected.group) +
        " · " +
        labelOf(selected) +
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
    for (const b of tree.querySelectorAll("[aria-pressed=true]"))
      b.setAttribute("aria-pressed", "false");
    for (const b of tree.querySelectorAll('[data-id="' + l?.id + '"]'))
      b.setAttribute("aria-pressed", "true");
    if (l) {
      const b = [...tree.querySelectorAll('[data-id="' + l.id + '"]')].at(-1);
      if (b) {
        for (let d = b.parentElement; d && d !== tree; d = d.parentElement)
          if (d.tagName === "DETAILS") d.open = true;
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
        if (
          Math.abs(tx + mid[0] * scale - w / 2) > w / 2 - 38 ||
          Math.abs(ty - mid[1] * scale - h / 2) > h / 2 - 38
        ) {
          tx = w / 2 - mid[0] * scale;
          ty = h / 2 + mid[1] * scale;
        }
      }
    }
    redraw();
  }
  const groupLabel = (group) => (group === "交互点" ? "互动与事件" : group);
  const exploration = gameTypeName(room.__type) === "ExploreRoomConfig";
  const folded = view?.folded ?? new Map();
  const mainLayer = (l) => l?.actor || l;
  function unit(l) {
    return l.object?.parts.find(
      (c) =>
        c.EventData ||
        /^MOD_Data_(Npc|Node|Door|MultipleAreaNode),/.test(c.__type),
    );
  }
  function labelOf(l) {
    const c = unit(l);
    if (l.group === "人物")
      return c?.Localization_OverrideName?.InputText || l.name;
    if (l.group === "交互点") return c?.NodeName?.InputText || l.name;
    return l.name;
  }
  function organize() {
    const people = layers.filter((l) => l.group === "人物");
    for (const l of layers) {
      const person = people.find(
        (p) =>
          p.trail &&
          l.trail?.startsWith(p.trail + "/") &&
          l.name.startsWith("Sprite_"),
      );
      if (person) {
        l.actor = person;
        if (l.name === "Sprite_Render") person.portrait = l;
      }
      if (
        l.group === "交互点" &&
        people.some((p) => p.object && p.object === l.object)
      )
        l.internal = true;
    }
  }
  function groupPath(l) {
    if (!exploration) return [groupLabel(l.group)];
    switch (l.group) {
      case "人物":
        return ["人物"];
      case "灯光":
      case "禁行区域":
        return ["场景环境", l.group];
      case "交互点": {
        const c = unit(l),
          e = c?.EventData,
          tags = e?.Tags?.Tags || [];
        if (c?.IsBornNode) return ["出入口与出生点", "出生点"];
        if (c?.__type?.startsWith("MOD_Data_Door,"))
          return ["出入口与出生点", "门"];
        if (
          tags.some((t) =>
            t.Config?.Opts?.some((o) => o.__type?.includes("EnterRoomOption")),
          )
        )
          return ["出入口与出生点", "房间出口"];
        return [
          "互动与事件",
          c?.__type?.includes("MultipleAreaNode")
            ? "多人区域事件"
            : tags.length
              ? "玩家主动互动"
              : e?.Triggers?.length
                ? "自动触发事件"
                : "其他事件",
        ];
      }
      default:
        return [
          "场景物件",
          l.group === "场景模板" ? "场景模板 · " + scene.scene : "当前房间",
        ];
    }
  }
  function thumb(img, size) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const s = (size - 4) / Math.max(img.width, img.height);
    c.getContext("2d").drawImage(
      img,
      (size - s * img.width) / 2,
      (size - s * img.height) / 2,
      img.width * s,
      img.height * s,
    );
    return c;
  }
  function list() {
    const scroll = tree.scrollTop,
      filter = search.value.trim().toLowerCase();
    tree.replaceChildren();
    const buckets = new Map();
    function folder(path, parent) {
      let key = "";
      for (const k of path) {
        key += "/" + k;
        if (!buckets.has(key)) {
          const d = document.createElement("details"),
            head = document.createElement("summary");
          head.textContent = k;
          d.append(head);
          parent.append(d);
          const id = key;
          d.open =
            !!filter ||
            (folded.get(id) ??
              (!exploration || !["场景物件", "场景环境"].includes(k)));
          d.ontoggle = () => {
            if (!filter && d.isConnected) folded.set(id, d.open);
          };
          buckets.set(key, d);
        }
        parent = buckets.get(key);
      }
      return parent;
    }
    function row(l, parent, link = false) {
      const b = document.createElement("button");
      b.dataset.id = l.id;
      b.dataset.group = l.group;
      const owner = l.object?.parent?.node.name;
      b.textContent = labelOf(l) + (owner && isGroundShadow(l.object.node) ? " · " + owner : "") + (link ? " ↗" : "");
      if (link) b.className = "linked";
      b.setAttribute("aria-pressed", String(selected === l));
      const img = l.portrait?.bitmap || l.bitmap;
      if (img) b.prepend(thumb(img, 36));
      if (
        !link &&
        exploration &&
        select.options.length > 1 &&
        l.object?.section === "Design"
      ) {
        let o = l.object;
        while (o.parent?.parent) o = o.parent;
        const badge = document.createElement("small");
        badge.setAttribute("aria-hidden", "true");
        badge.textContent =
          o.transform?._ES3Ref ===
            o.parent?.parts.find((c) => c.Common)?.Common?._ES3Ref &&
          o.transform?._ES3Ref
            ? "共用"
            : "当前分支";
        b.append(badge);
      }
      b.onclick = () => choose(l, true);
      parent.append(b);
    }
    const order = [
      "人物",
      "互动与事件",
      "出入口与出生点",
      "场景物件",
      "场景环境",
    ];
    const items = layers.filter(
      (l) =>
        !l.actor &&
        !l.internal &&
        (!l.side || counts[l.side] === l.count) &&
        (!exploration || (!l.station && l.group !== "互动范围")) &&
        (labelOf(l) + " " + l.name + " " + (l.object?.node.name || ""))
          .toLowerCase()
          .includes(filter),
    );
    if (exploration)
      items.sort(
        (a, b) =>
          order.indexOf(groupPath(a)[0]) - order.indexOf(groupPath(b)[0]),
      );
    for (const l of items) {
      const d = folder(groupPath(l), tree);
      row(l, d);
      if (exploration && l.group === "人物") {
        const links = sceneRelations(l, layers).filter(
          (r) => r.bound && r.layer.group === "交互点" && !r.layer.internal,
        );
        if (links.length) {
          const sub = document.createElement("details");
          sub.innerHTML = "<summary>已绑定的互动</summary>";
          d.append(sub);
          for (const r of links) row(r.layer, sub, true);
        }
      }
    }
    for (const [key, d] of buckets) {
      const n = document.createElement("small");
      n.textContent = d.querySelectorAll("button:not(.linked)").length;
      d.firstChild.append(n);
      if (key === "/场景环境" && !filter && scene.walkGrids?.length) {
        const b = document.createElement("button");
        b.textContent = "寻路设置";
        b.onclick = () => {
          settings();
          if (hidden.has("寻路网格"))
            q('.foot input[data-group="寻路网格"]')?.click();
          inspector.scrollTop = inspector.scrollHeight;
        };
        d.append(b);
      }
    }
    if (!items.length && filter) tree.textContent = "没有匹配的内容";
    for (const b of tree.querySelectorAll(
      "button[aria-pressed=true]:not(.linked)",
    ))
      for (let d = b.parentElement; d && d !== tree; d = d.parentElement)
        d.open = true;
    tree.scrollTop = scroll;
  }
  function refreshBranches() {
    select.hidden = select.options.length <= 1;
    if (!exploration) return;
    for (const opt of select.options) {
      const root = model.scene.Design?.value,
        child = root?.children?.find((c) =>
          c.name?.startsWith(opt.value + "-"),
        );
      if (child) opt.textContent = child.name.replace(/^\d+-/, "");
    }
  }
  if (exploration) {
    el.classList.add("exploration");
    q(".side").insertBefore(q(".settings"), tree);
    q(".bar").insertBefore(q(".battle"), q(".add"));
    q(".settings").textContent = "房间设置";
    const toggle = document.createElement("details");
    toggle.className = "switches";
    toggle.innerHTML = "<summary>图层</summary>";
    el.append(q(".message"));
    toggle.append(q(".foot"));
    q(".stage").append(toggle, q(".tools"));
    canvas.addEventListener("pointerdown", () => (toggle.open = false));
  }
  search.oninput = list;
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, tx, ty };
    if (probe) {
      const dx = e.offsetX-tx-probe.x*scale, dy = ty-probe.y*scale-e.offsetY;
      const width = (probeImage?.width ?? 18)*scale/64;
      const height = (probeImage?.height ?? 48)*scale/64;
      if (Math.hypot(dx,dy)<=9 || (Math.abs(dx)<=width/2 && dy>=0 && dy<=height))
        drag.probe = {x:probe.x,y:probe.y};
      return;
    }
    if (writable && selected && inspector.pivot &&
        Math.hypot(e.offsetX-tx-selected.x*scale, e.offsetY-ty+selected.y*scale)<=8) {
      drag.anchor = {x:selected.x,y:selected.y};
      return;
    }
    if (
      writable &&
      selected?.object?.parent &&
      (!selected.points ||
        selected.component?.offset ||
        selected.component?.center) &&
      mainLayer(pick(e))?.id === selected.id
    ) {
      drag.object = selected.object;
      if (selected.station || selected.points) drag.guide = selected;
      drag.layers = layers
        .filter((l) =>
          drag.guide
            ? l === drag.guide ||
              (drag.guide.points && l.component === drag.guide.component)
            : (l.object?.ancestors.includes(drag.object.transform) || l.actor?.object === drag.object) &&
              !l.station?.IsWorld,
        )
        .map((l) => [l, l.x, l.y, l.matrix, l.corners, l.points]);
    }
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    if (drag.probe) {
      if (!probe) return;
      probe.x = drag.probe.x + (e.clientX-drag.x)/scale;
      probe.y = drag.probe.y + (drag.y-e.clientY)/scale;
      return redraw();
    }
    if (drag.anchor) {
      drag.anchor.x = (e.offsetX-tx)/scale;
      drag.anchor.y = (ty-e.offsetY)/scale;
      return redraw();
    }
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
    if (drag?.probe && probe) Object.assign(probe,drag.probe);
    if (drag?.object) restoreDrag(drag);
    drag = null;
    redraw();
  };
  function restoreDrag(last) {
    for (const [l, x, y, m, c, p] of last.layers)
      Object.assign(l, { x, y, matrix: m, corners: c, points: p });
    redraw();
  }
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const click = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4;
    const last = drag;
    drag = null;
    if (last.probe && click && probe) {
      Object.assign(probe,last.probe);
      redraw();
    }
    if (last.anchor) {
      redraw();
      if (click) return;
      const p = new DOMMatrix(selected.matrix).inverse().transformPoint(last.anchor);
      const a = selected.anchor;
      const clamp = n=>Math.max(0, Math.min(1,n));
      return inspector.pivot(clamp((p.x+a.left)/a.width),clamp((selected.height-p.y+a.bottom)/a.height));
    }
    if (last.object) restoreDrag(last);
    if (last.object && !click) {
      if (last.guide) {
        edit(
          () =>
            moveSceneGuide(
              last.guide,
              (e.clientX - last.x) / scale,
              (last.y - e.clientY) / scale,
            ),
          undefined,
          "guides",
        );
        return refreshPanel();
      }
      const o = last.object;
      edit(
        () =>
          moveSceneObject(
            o,
            o.position.x + (e.clientX - last.x) / scale,
            o.position.y + (last.y - e.clientY) / scale,
          ),
        undefined,
        "geometry",
      );
      refreshPanel();
      return;
    }
    if (!click) return;
    if (search.value) {
      search.value = "";
      list();
    }
    choose(mainLayer(pick(e)));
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
    const image = sortedSprites(layers.filter(visible)).findLast((l) => {
      if (l === probe) return false;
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
  async function fetchImages(source, v) {
    for (const l of source)
      if (scenePictures.has(l.image))
        images.set(l.image, scenePictures.get(l.image));
    const keys = [
      ...new Set(source.map((l) => l.image).filter((k) => k && !images.has(k))),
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
    }
  }
  async function loadBranch(keep = false, asset = false) {
    const v = ++version;
    if (keep) pendingSelection = selection();
    if (!keep) {
      layers = [];
      selected = null;
      search.value = "";
      inspector.replaceChildren();
      hidden.clear();
      pendingSelection = null;
      list();
    }
    q(".add").disabled = true;
    if (!asset) inspector.useAsset = null;
    shelf?.sync();
    inspector.inert = keep && !asset;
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
      if (keep) await fetchImages(result.layers, v);
      if (!alive(v)) return;
      if (keep && selected) pendingSelection = selection();
      const previous = selected;
      q(".foot").replaceChildren();
      if (!exploration)
        q(".foot").innerHTML = '<span class="message" role="status"></span>';
      scene = result;
      if (!asset) objects = sceneObjects(model.scene, Number(select.value));
      inspector.inert = false;
      q(".add").disabled = !writable;
      const byTrail = new Map(objects.map((o) => [o.trail, o]));
      layers = result.layers;
      for (const l of layers) {
        l.object = byTrail.get(l.trail);
        if (images.has(l.image)) paint(l);
      }
      for (const l of sceneOverlays(objects, result.walkMask)) {
        if (l.group === "辅助框") continue;
        l.overlay = true;
        l.id = layers.length;
        layers.push(l);
      }
      organize();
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
      selected = next;
      if (!asset || !next || previous?.object !== next.object ||
          previous?.textureKey !== next.textureKey) {
        if (keep && previous && next) refreshPanel();
        else inspect();
      }
      shelf?.sync();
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
        q(".foot").insertBefore(label, q(".foot .message"));
      }
      list();
      refreshBranches();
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
      if (!keep) {
        await fetchImages(layers, v);
        if (!alive(v)) return;
        for (const l of layers) if (images.has(l.image)) paint(l);
      }
      const missing = layers.filter(
        (l) =>
          !l.portrait &&
          !l.component &&
          !l.points &&
          !l.side &&
          !l.bitmap &&
          l.group !== "交互点",
      ).length;
      if (!keep) list();
      if (selected) preview();
      q(".message").textContent =
        message + note + (missing ? " · " + missing + " 个对象用方框代替" : "");
      redraw();
    } catch {
      if (alive(v)) {
        inspector.inert = false;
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
    shelf?.dispose();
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
      folded,
      branch: select.value,
      search: search.value,
      pendingSelection: selection(),
    };
  };
}
