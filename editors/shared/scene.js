function rememberRoomEdit(stack, entry) {
  stack.push(entry);
  while (stack.length > 1 &&
    (stack.length > 32 || stack.reduce((s, t) => s + t.raw.length, 0) > 24000000))
    stack.shift();
}
const scenePictures = new Map();
sheetPanel.clearPictures = () => scenePictures.clear();
sheetPanel.pendingPictures = () =>
  [...scenePictures]
    .filter(([key]) => raw.includes('"' + key + '"'))
    .map(([key, img]) => ({ key, type: img.textureType, image: img.src.split(",")[1] }));
// Only the room bundle includes the scene viewer. Source editing still uses the shared host.
{
  const { form, mount } = sheetPanel;
  const explore = () =>
    !!model.scene?.SceneTemplate?.value ||
    ["ExploreRoomConfig", "BattleRoomConfig"].includes(
      gameTypeName(doc.Data.value?.__type),
    );
  const special = () => ["VisualRoomConfig", "MeshRoomConfig"].includes(gameTypeName(doc.Data.value?.__type));
  const mapRoom = () => ["TransferMapConfig","MapRoomConfig"].includes(gameTypeName(doc.Data.value?.__type));
  let dispose, view;
  const canvas = () => explore() || (mapRoom() && canApply && !sheetPanel.fieldsOpen);
  sheetPanel.form = () => special() ? '<div class="special-room"></div>'
    : canvas() ? '<div class="scene"></div>' : roomStoryForm(form);
  sheetPanel.mount = () => {
    main.openStoryTarget = undefined;
    view = dispose?.() ?? view;
    if (special()) {
      dispose = mountSpecialRoom($(".special-room"), view);
      return;
    }
    if (!canvas()) {
      dispose = undefined;
      mount();
      mountRoomStory();
      return;
    }
    dispose = mountScene($(".scene"), doc.Data.value, view, { form, mount });
  };
}
// A referenced group can have a transform but no picture or marker.
function addLinkedGroups(objects, layers) {
  const shown = new Set(layers.filter(l => !l.points && !l.station).map(l => l.object));
  for (const o of objects)
    if (o.referencedBy && o.position && !shown.has(o))
      layers.push({id:layers.length, object:o, trail:o.trail, name:o.node.name,
        group:"场景物件", treeOnly:true, x:o.position.x, y:o.position.y});
}
function sceneNodeActions(c) {
  const options = [], triggers = c?.EventData?.Triggers ?? [];
  let area = c?.__type?.split(",")[0] === "MOD_Data_MultipleAreaNode";
  let automatic = triggers.length + Number(area), calls = 0;
  const inspect = c?.EventData?.Tags?.BaseContent;
  if (inspect?.ConfigOpts) options.push({ Config: inspect });
  for (const tag of c?.EventData?.Tags?.Tags ?? []) {
    const cfg = tag?.Config;
    if (!cfg) continue;
    const kind = cfg.__type?.split(",")[0].split(".").at(-1);
    // OnlyTriggerConfig.GetOption always returns null. MultipleAreaTagConfig
    // also uses collision, but can supply an option for eligible players.
    if (["OnlyTriggerConfig", "MultipleAreaTagConfig", "NetworkTagConfig"].includes(kind))
      area = true;
    if (kind === "OnlyTriggerConfig") automatic++;
    else if (cfg.IsCloseEnter) calls++;
    else options.push(tag);
  }
  return { options, automatic, calls, area, leave: triggers.some(t => t?.Type === 11) };
}
function sceneGuideUsed(l) {
  if (!l.station && l.group !== "互动范围") return l.group !== "辅助框";
  const c = (l.owner ?? l.object)?.parts.find(p => p.EventData || p.__type?.startsWith("MOD_Data_MultipleAreaNode,"));
  const { options, area, leave } = sceneNodeActions(c);
  return !!options.length || (!l.station && (area || leave));
}
function sceneNodeType(node, c, refs) {
  if (c?.IsBornNode) return "出生点";
  if (c?.__type?.split(",")[0] === "MOD_Data_Door") return "门";
  const { options, automatic, calls } = sceneNodeActions(c);
  if (options.length) return "互动";
  if (automatic) return "事件";
  if (calls || c?.Opts?.length) return "剧情";
  const children = (node?.children ?? []).filter(o =>
    o.name !== "交互提示" || o.children?.length || o.components?.some(p => p.__type?.split(",")[0] !== "Transform"));
  const has = (o, type) => o.components?.some(p => type.test(p.__type?.split(",")[0]));
  if (children.length) {
    if (children.every(o => has(o, /\.Light2D$/))) return "灯组";
    if (children.every(o => has(o, /SpriteRenderer$|CustomSpriteRenderEditor$/))) return "物件";
    return "分组";
  }
  return refs.some(r => r.destination) ? "定位点" : "节点";
}
function sceneComponentPath(trail, index) {
  return trail.replace(/^[^/]+/, "$&.value").replace(/\/(\d+)/g, ".children[$1]") + ".components[" + index + "]";
}
// Events in another branch can target common objects. Keep the actual branch ID
// and the step path, since object names and child order are not branch IDs.
function sceneEventUses(root) {
  const result = new Map();
  function scan(o, path, source, action, at) {
    if (!o || typeof o !== "object") return;
    if (o.Localization_ButtonName?.InputText)
      source = { ...source, title: o.Localization_ButtonName.InputText };
    if (o.__type?.startsWith("GamePlayEvent.")) {
      action = o;
      at = path;
    }
    if (action && o.TargetNodeKey && !o.IsHero && !o.IsUseTriggerElement && !o.TargetNpcKey) {
      const kind = action.__type.split(",")[0].split(".").pop();
      const destination = kind === "RoleMoveRoleNearby" && action.Target_TarRole === o;
      const who = action.Target_SelfRole, actor = who?.IsHero ? "主角" : who?.TargetNpcKey;
      const text = destination ? (actor || "人物") + "走到这里"
        : kind === "ActiveTagRunOption" ? "调用这里的剧情"
        : kind === "CameraFollowToNodeOption" ? "镜头移向这里"
        : kind === "ActiveNodeOption" ? (action.IsActive ? "显示这个物件" : "隐藏这个物件")
        : "引用这个物件";
      const rows = result.get(o.TargetNodeKey) ?? [];
      if (!rows.some(r => r.path === at))
        rows.push({ ...source, path: at, actor, destination, text });
      result.set(o.TargetNodeKey, rows);
    }
    const hidden = o.ConfigResultFuncs && hiddenStoryFields(o, path);
    for (const [key, v] of Object.entries(o)) {
      if ((o.NOptions && key === "Options") || hidden?.includes(key)) continue;
      if (v && typeof v === "object")
        scan(v, path + (Array.isArray(o) ? "[" + key + "]" : "." + key), source, action, at);
    }
  }
  function walk(node, trail, scopes, branch) {
    const parts = node.components ?? [];
    const id = parts.find(c => c.__type?.split(",")[0] === "Transform")?._ES3Ref;
    branch = scopes.get(id)?.index ?? branch;
    for (const [i, c] of parts.entries()) {
      if (c.__type?.split(",")[0] === "MapRoomDesignRoot")
        scopes = designBranches(c, -1, scopes);
      if (!c.EventData && !/^MOD_Data_(Door|MultipleAreaNode)(,|$)/.test(c.__type)) continue;
      const source = { trail, branch, name: c.NodeName?.InputText || node.name || c.Key };
      const path = sceneComponentPath(trail, i);
      for (const key of ["EventData", "ConfigChecks", "ConfigFailOpts", "ConfigBeforeOpts", "ConfigAfterOpts", "Checks", "Check", "Opts"])
        scan(c[key], path + "." + key, source);
    }
    for (const [i, child] of (node.children ?? []).entries())
      if (child) walk(child, trail + "/" + i, scopes, branch);
  }
  if (root) walk(root, "Design", new Map());
  return result;
}

// Follow the file's Transform references, including non-consecutive branch IDs.
function sceneTaskTarget(root, path) {
  if (!root || !path?.startsWith("Design.value.")) return;
  let node = root, trail = "Design", scopes = new Map(), branch;
  for (const part of path.split(".").slice(2)) {
    const design = node.components?.find(c => c.__type?.split(",")[0] === "MapRoomDesignRoot");
    if (design) scopes = designBranches(design, -1, scopes);
    const id = node.components?.find(c => c.__type?.split(",")[0] === "Transform")?._ES3Ref;
    branch = scopes.get(id)?.index ?? branch;
    if (part.startsWith("components[")) {
      const i = path.match(/\.BranchDatas\[(\d+)\]/)?.[1];
      if (i != null && design) return { settings: true, branch: design.BranchDatas?.[i]?.Index, path };
      return { trail, branch, path };
    }
    const index = part.match(/^children\[(\d+)\]$/)?.[1];
    node = node.children?.[index];
    if (!node) return;
    trail += "/" + index;
  }
}

async function fetchScenePictures(source, images, alive) {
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
    if (!alive()) return;
    await Promise.allSettled(batch.map(async key => {
      const data = key.includes("/")
        ? (await request("readFile", { path: key })).data
        : files[key];
      if (!data) return;
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      if (alive()) images.set(key, img);
    }));
    if (!alive()) return;
  }
}

function mountScene(el, room, view, sheet) {
  const area = gameTypeName(room.__type) === "MapRoomConfig";
  const transfer = area || gameTypeName(room.__type) === "TransferMapConfig";
  const mapTemplate = !!model.scene.SceneTemplate?.value && project?.rows?.some(r =>
    r.transferMap && r.scenes?.some(s => s.key === room.TemplateName));
  if (!canApply) {
    el.textContent = "当前窗口无法读取场景，请在工作区内打开。";
    return;
  }
  const branches = transfer ? transferBranches(model.scene) : room.ArtBranchConfig?.length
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
  const trial = new Map();
  const lighting = document.createElement("select");
  lighting.setAttribute("aria-label", "灯光预览");
  lighting.title = "只改变预览，不修改场景。光影效果以游戏为准。";
  for (const [value, name] of [["raw","原始素材"],["on","开启光影"],["off","关闭光影"],["compare","左关右开"],["original","左原图右开灯"]])
    lighting.add(new Option(name, value));
  const split = document.createElement("input");
  split.type = "range";
  split.setAttribute("aria-label","光影对比分界");
  split.style.width = "110px";
  lighting.value = view?.lighting ?? "raw";
  split.value = view?.split ?? 50;
  const comparing = () => ["compare","original"].includes(lighting.value);
  split.hidden = !comparing();
  if (!transfer) select.after(lighting, split);
  lighting.onchange = () => {
    split.hidden = !comparing();
    list();
    redraw();
  };
  split.oninput = redraw;
  let probe, probeImage;
  const probeButton = document.createElement("button");
  if (!transfer && gameTypeName(room.__type) !== "BattleRoomConfig") {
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
  const animations = sceneAnimations(el, redraw, paint);
  // A frame or transparent foreground must not block selection of a character underneath.
  const pixel = document.createElement("canvas");
  pixel.width = pixel.height = 1;
  const sample = pixel.getContext("2d", { willReadFrequently: true });
  let layers = [],
    selected,
    scale = 1,
    manualView = false,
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
  let map;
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
    !l.treeOnly && !l.internal && !l.inactive && l.alpha !== 0 && (!exploration || sceneGuideUsed(l)) &&
    !(l.postProcess && lighting.value === "off") &&
    !(l.actor && unit(l.actor)?.IsHideCreate) &&
    (!hidden.has(mainLayer(l).group) ||
      selected === l ||
      ((l.station || l.group === "互动范围") &&
        ["交互点", "人物"].includes(selected?.group) &&
        selected.object &&
        (l.owner ?? l.object) === selected.object)) &&
    (!l.side || counts[l.side] === l.count);
  let gridReturn;
  function closePathView() {
    const saved = gridReturn;
    gridReturn = null;
    if (selected || !saved) return;
    if (layers.includes(saved.layer)) choose(saved.layer);
    inspector.scrollTop = saved.scroll;
  }
  const settings = () => {
    // A pending refresh or save must not reopen the previous object.
    selected = pendingSelection = null;
    for (const b of tree.querySelectorAll("[aria-pressed=true]")) b.setAttribute("aria-pressed", "false");
    inspect();
    redraw();
  };
  function history() {
    q(".undo").disabled = !undo.length;
    q(".redo").disabled = !redo.length;
    q(".add").disabled = !writable;
  }
  function bindLayers() {
    const byTrail = new Map(objects.map(o => [o.trail, o]));
    for (const l of layers) l.object = byTrail.get(l.trail ?? l.object?.trail);
  }
  function restore(from, to) {
    if (!from.length) return;
    const entry = from.pop();
    to.push({ ...entry, raw, ...(area && {branch:select.value}) });
    const { update, trail, branch } = entry;
    const target = trail && layers.find(l => l.object?.trail === trail && !l.actor);
    const moves = update === "geometry" || update === "flip";
    const before = moves && target && basis(target.object);
    raw = entry.raw;
    parse();
    room = doc.Data.value;
    if (area) map.refreshBranches(branch);
    dirty();
    history();
    if (map && update === "places" && branch === select.value && !inspector.inert) {
      objects = sceneObjects(model.scene, Number(select.value));
      bindLayers();
      map.reset(objects, scene);
      refreshTitle();
      return inspect();
    }
    // Only reuse the current canvas for edits that didn't require new assets or nodes.
    if (branch !== select.value || update === "structure" || update === "asset" || update === "picture" || update === "pose" || update === "animation" ||
        (moves && !before) || inspector.inert) return loadBranch(true);

    objects = sceneObjects(model.scene, Number(select.value));
    bindLayers();
    map?.reset(objects, scene);
    indexEvents();
    if (before) geometry(before, update === "flip", target);
    else {
      if (update === "data" && target?.depth) {
        const sprite = target.object.parts.find(c => c.__type?.includes("SpriteRenderer"));
        if (sprite) {
          target.depth.group = sprite.sortingLayerName ?? "Default";
          target.depth.order = sprite.sortingOrder ?? 0;
          target.alpha = sprite.color?.a ?? 1;
        }
      }
      guides();
    }
    refreshTitle();
    list();
    refreshPanel();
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
  function geometry(before, flip = false, target = selected) {
    const root = target.object;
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
      if (flip && l.actor !== target) continue;
      if (!(
        l.object?.ancestors.includes(root.transform) ||
        l.trail?.startsWith(root.trail + "/")
      ))
        continue;
      const { x, y } = delta.transformPoint(l);
      l.x = x;
      l.y = y;
      for (const key of ["matrix", "basis"]) if (l[key]) {
        const m = delta.multiply(new DOMMatrix(l[key]));
        l[key] = [m.a, m.b, m.c, m.d, m.e, m.f];
      }
      if (l.corners) {
        l.corners = l.corners.map(([x, y]) => {
          const p = delta.transformPoint({ x, y });
          return [p.x, p.y];
        });
      }
    }
    guides();
  }
  function guides() {
    if (transfer) return redraw();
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
    const path = inspector.querySelector("[data-event-path]")?.dataset.eventPath;
    inspect(undefined, undefined, undefined, path && { focusPath: path });
    inspector.querySelectorAll("details").forEach((d, i) => {
      if (i < open.length) d.open = open[i];
    });
    inspector.scrollTop = scroll;
  }
  function refreshTitle() {
    q(".bar strong").textContent =
      (roomTitles[gameTypeName(room.__type)] || "场景模板") +
      " · " + (room.Localization_RoomName?.InputText || room.RoomKey || room.TemplateName || "未命名");
  }
  function edit(change, next, update = "data", newRef, newBranch) {
    if (!writable || !el.isConnected) return;
    const previous = raw;
    try {
      const before =
        (update === "geometry" || update === "flip") && basis(selected.object);
      const wasTransparent = selected?.alpha === 0;
      if (change) change();
      const text = next ?? model.encode();
      pendingEncoding = false;
      if (text === previous) {
        dirty();
        return;
      }
      raw = text;
      // Moving a place changes the paths of its siblings and their event cards.
      if (next || (area && update === "structure")) {
        parse();
        room = doc.Data.value;
      }
      dirty();
      rememberRoomEdit(undo, {raw: previous, update, trail: selected?.object?.trail, branch: select.value});
      if (area && update === "structure") map.refreshBranches(newBranch ?? select.value);
      redo.length = 0;
      history();
      if (before) return geometry(before, update === "flip");
      if (update === "picture") {
        // A local PNG is already decoded. Reuse the worker's placement math without reading the scene again.
        const { object, textureType } = selected;
        const cfg = object.parts.find(c => c.Config?.SpriteTexture).Config;
        const key = cfg.SpriteTexture.Key, img = scenePictures.get(key);
        const width = img.naturalWidth, height = img.naturalHeight;
        const { a,b,c,d,e,f } = basis(object);
        const renderer = object.parts.find(c => c.__type?.includes("SpriteRenderer"));
        const pose = { matrix:[a,b,c,d,e,f], flipX:renderer.flipX, flipY:renderer.flipY,
          pivot:cfg.IsCustomPivot ? cfg.SpritePivot : undefined };
        const sprite = localRoomSprite(textureType, {image:key}, width, height);
        Object.assign(selected, placement(pose, sprite), { textureKey:key,
          anchor:{x:0.5,y:0.5,width,height,left:0,bottom:0} });
        images.set(key, img);
        paint(selected, img);
        refreshPanel();
        list();
        redraw();
        return;
      }
      if (update === "guides") return guides();
      if (update === "animation") {
        animations.stop();
        selected.animation = selected.object.animation;
        const layer = selected;
        animations.load([layer]).then(() => {
          if (!el.isConnected || !layers.includes(layer)) return;
          if (selected === layer) preview();
          list();
          redraw();
        });
        refreshPanel();
        return;
      }
      if (update === "panel") {
        refreshPanel();
        return;
      }
      if (update === "tree" || update === "events") {
        indexEvents();
        list();
        if (update === "tree") refreshPanel();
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
        if (!selected) refreshTitle();
        else if (wasTransparent !== (selected.alpha === 0)) list();
        redraw();
        return;
      }
      if (next || newRef) selected = null;
      if (update === "pose") return switchScene("pose");
      pendingSelection = newRef ? { newRef } : selection();
      loadBranch(true, update);
    } catch (e) {
      raw = previous;
      parse();
      notice(e.message);
      loadBranch(true);
    }
  }
  async function operation(op, replaceScene = false) {
    if (!writable || busy) return;
    setBusy(true);
    try {
      let source = raw;
      if (replaceScene) {
        // Stage the old pictures and the new group in one undoable draft.
        const draft = sheetDefinition.open(raw);
        const art = new Set(layers.filter(l => l.depth && !l.npc && l.alpha > 0).map(l => l.trail));
        for (const o of sceneObjects(draft.scene, Number(select.value))) {
          if (!art.has(o.trail) || sceneGroupRoot(o)?.node.name !== "ArtRoot") continue;
          const sprite = o.parts.find(c => c.__type?.includes("SpriteRenderer"));
          if (!sprite?.color) continue;
          const cfg = o.parts.find(c => c.Config?.SpriteTexture)?.Config;
          setSceneOpacity(sprite, cfg, 0);
        }
        source = draft.encode();
      }
      const res = await query("draft_scene", {
        operation: op,
        source,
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
        typeFilter.value = search.value = "";
        edit(null, res.source, "structure", res.nodeRef);
        return true;
      }
    } catch (e) {
      notice("没有改动。请确认名称未重复、所选对象可操作且属于当前分支。");
    } finally {
      setBusy(false);
    }
  }
  // A referenced template owns its artwork. Never add layers to the dormant room Art root.
  function mapUsage() {
    if (area) return map?.backgroundOpen ? 1020 : 0;
    if (mapTemplate) return 1020;
    if (!map?.art) return 1012;
    return scene.scene || !model.scene.Art?.value ? 0 : 1020;
  }
  const isMap = transfer || mapTemplate;
  if (area) el.classList.add("area-map");
  const shelf = gameTypeName(room.__type) === "BattleRoomConfig"
    ? null : materialShelf(el, canvas, inspector, placeAsset, view?.shelfOpen, isMap && mapUsage);
  async function placeAsset(asset, x, y) {
    if (busy || q(".add").disabled) return false;
    const rect = canvas.getBoundingClientRect();
    const pos = x == null ? null : {
      x: (x - rect.left - tx) / scale, y: (ty - y + rect.top) / scale, z: 0,
    };
    selected = null;
    const success = await inspect(isMap ? "地图图层" : "图片装饰", pos, asset);
    if (!success) settings();
    return success;
  }
  async function jump(target, kind) {
    const origin = { trail: selected?.object?.trail, branch: Number(select.value) };
    if (target?.branch != null && target.branch !== origin.branch) {
      select.value = String(target.branch);
      if (!select.value) {
        select.value = String(origin.branch);
        return notice("找不到目标事件所在的分支。");
      }
      view = null;
      await switchScene();
      if (!el.isConnected || Number(select.value) !== target.branch) return;
    }
    const next = layers.find(l => {
      if (l.internal) return false;
      if (target?.trail) return l.object?.trail === target.trail;
      if (!["交互点", "人物"].includes(l.group)) return false;
      const c = unit(l);
      return (kind !== "npc" || l.group === "人物") && (c?.RoleKey === target || c?.Key === target);
    });
    if (!next) return notice("在当前分支找不到这个对象。");
    choose(next, true, target?.path && {
      focusPath: target.path,
      back: origin.trail ? () => jump(origin) : undefined,
    });
  }
  function inspect(mode, placement, asset, event) {
    animations.stop();
    inspector.scrollTop = 0;
    if (map && !map.art) return map.show(event?.focusPath);
    const result = sceneInspector(inspector, {
      mapTemplate,
      mapLayers: isMap ? layers.filter(l =>
        l.depth && l.textureKey && !l.animation && sceneGroupRoot(l.object) &&
        (l.object.section === "Art" || l.object.section === "SceneTemplate")).sort(compareSprites) : [],
      asset,
      inspect,
      labelOf,
      redraw,
      animations,
      mode,
      selected,
      nodeType,
      usesOf,
      jump,
      ...event,
      relations:
        selected && !selected.side
          ? sceneRelations(selected, layers).filter(
              (r) =>
                !r.layer.internal && (!exploration || sceneGuideUsed(r.layer)) &&
                (!r.nearby ||
                  (r.layer.group === "交互点" && sceneNodeActions(unit(r.layer)).options.length)),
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
      trial,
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
      img = selected?.portrait?.bitmap || selected?.bitmap ||
        (selected?.light?.cookie && images.get(scene.lightImages?.find(s => s.key === selected.light.cookie)?.image));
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
  const hint = transfer ? "拖动选中图层调整位置 · 拖动空白处平移 · 滚轮缩放" : "滚轮缩放 · 拖动空白处平移 · 选中后拖动物件";
  // Environment masks remain editable from the tree, without intercepting canvas clicks.
  const environmentMask = l => l.postProcess && l.name === "mask";
  function fit() {
    manualView = false;
    const points = layers
      .filter((l) => visible(l) && !environmentMask(l) && !(exploration && l.name === "mask"))
      // The full sprite can be much larger than its visible mask (museum shadow).
      .flatMap((l) => l.points || (!l.clip && l.corners) || [[l.x, l.y]]);
    if (map) points.push(...map.bounds());
    ({scale, tx, ty} = sceneViewport(points, w, h));
    base = scale;
    redraw();
  }
  function zoom(f, x = w / 2, y = h / 2) {
    manualView = true;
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
  function compareSprites(a,b) {
    const y = l => l.depth.center && l.corners ? (l.corners[0][1]+l.corners[3][1])/2 : l.y;
    return compareSceneDepth(a.depth,b.depth,y(a),y(b));
  }
  function sortedSprites(shown) {
    const sprites = shown.filter(l=>l.bitmap);
    if (probe) sprites.push(probe);
    return sprites.sort(compareSprites);
  }
  function drawProbe(ctx) {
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
  function drawSprite(ctx, l) {
      if (l === probe) return drawProbe(ctx);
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
  function draw() {
    frame = 0;
    if (!el.isConnected || !canvas.width || !canvas.height) return;
    const r = devicePixelRatio || 1;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (area) map?.drawBackground(ctx,tx,ty,scale);
    const shown = layers.filter(visible);
    // Replace the portrait for this draw only. Stopping playback restores the original layer.
    const portrait = selected?.portrait;
    const img = portrait?.basis && inspector.querySelector(".npc-playback > div:not([hidden]) img");
    const index = img ? shown.indexOf(portrait) : -1;
    if (index >= 0) {
      const pose = shown[index] = { ...portrait, ...sceneFramePosition(portrait, img) };
      paint(pose, img);
      if (img.closest(".default-pose")) {
        const i = shown.findIndex(l => l.actor === selected && l.name === "Sprite_Shadow" && l.basis);
        if (i >= 0) shown[i] = { ...shown[i], matrix: shown[i].basis };
      }
    }
    const sprites = sortedSprites(shown);
    const lights = layers.filter(l=>l.light).map(l=>({...l.light,x:l.x,y:l.y}));
    let lampStatus = "";
    if (lighting.value === "raw" || !lights.length) {
      for (const sprite of sprites) drawSprite(ctx,sprite);
    } else {
      const cookies = new Map((scene.lightImages ?? []).map(s=>[s.key,images.get(s.image)]));
      const compare = comparing(), cut = w * split.value / 100;
      for (const mode of compare ? ["off","on"] : [lighting.value]) {
        ctx.save();
        if (compare) {
          ctx.beginPath();
          ctx.rect(mode === "off" ? 0 : cut, 0, mode === "off" ? cut : w-cut, h);
          ctx.clip();
        }
        if (mode === "off" && lighting.value === "original") {
          for (const sprite of sprites) drawSprite(ctx,sprite);
        } else {
          const active = activeLights(lights,mode,trial).filter(l=>l.type!==2 || cookies.get(l.cookie));
          lampStatus = litCount(active) + " / " + lights.length + " 盏灯生效";
          if (compare) lampStatus = "右侧 " + lampStatus;
          drawLitScene(ctx,mode==="off" ? sprites.filter(l=>!l.postProcess) : sprites,
            drawSprite,active,cookies,{w,h,tx,ty,scale});
        }
        ctx.restore();
      }
      if (compare) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(cut-1,0,2,h);
      }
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
      const actor = l === selected && index >= 0 ? shown[index] : l.portrait;
      if (actor?.bitmap && !unit(l)?.IsHideCreate) {
        if (selected !== l) continue;
        ctx.strokeStyle = "#ffd46a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i of [0, 1, 3, 2]) {
          const [x, y] = actor.corners[i];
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
      ? (selected.group === "交互点" ? nodeType(selected) : groupLabel(selected.group)) +
        " · " +
        labelOf(selected) +
        "　水平 " +
        selected.x.toFixed(2) +
        "　垂直 " +
        selected.y.toFixed(2)
      : status || (lighting.value === "raw" ? hint :
        lighting.value === "off" ? "关闭光影只影响游戏指定的灯组和图片。其他灯仍可照亮场景。" :
        "左侧勾选框只用于试灯，不会保存。光影效果以游戏为准。");
    if (lampStatus) info.textContent = lampStatus + " · " + info.textContent;
    map?.position(tx, ty, scale);
    canvas.dataset.loaded = String(area ? Number(!!map?.image) : layers.filter((l) => l.bitmap).length);
  }
  function choose(l, center = false, event) {
    if (l && (typeFilter.value || search.value) && !tree.querySelector('[data-id="' + l.id + '"]')) {
      typeFilter.value = search.value = "";
      list();
    }
    selected = l;
    inspect(undefined, undefined, undefined, event);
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
  const groupLabel = (group) => group === "灯光" ? "灯光范围" : group === "交互点" ? "互动与事件" : group;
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
    if (l.animation && (!l.name || /^Custom_FrameAnim/.test(l.name))) return l.animation.ConfigName;
    const c = unit(l);
    if (l.group === "人物")
      return c?.Localization_OverrideName?.InputText || l.name;
    if (l.group === "交互点") return c?.NodeName?.InputText || l.name;
    return l.name;
  }
  let uses = new Map();
  function indexEvents() {
    if (exploration) uses = sceneEventUses(model.scene.Design?.value);
  }
  function usesOf(l) {
    const rows = uses.get(unit(l)?.Key);
    if (!rows) return [];
    const scope = sceneGroupRoot(l.object);
    if (scope?.parent?.parts.some(c => c.Common?._ES3Ref === scope.transform?._ES3Ref && c.Common?._ES3Ref))
      return rows;
    return rows.filter(r => r.branch == null || r.branch === Number(select.value));
  }
  function nodeType(l) {
    return sceneNodeType(l.object?.node, unit(l), usesOf(l));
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
  function typeOf(l) {
    if (l.treeOnly) return l.group;
    if (l.animation) return "贴图动画";
    if (["人物", "灯光", "禁行区域", "战斗站位"].includes(l.group)) return l.group;
    if (l.group !== "交互点") return "图片";
    const c = unit(l);
    const kind = nodeType(l);
    if (["定位点", "分组", "灯组"].includes(kind)) return kind;
    if (kind === "物件" || kind === "节点") return "场景物件";
    return c?.IsBornNode || c?.__type?.startsWith("MOD_Data_Door,") ||
      c?.EventData?.Tags?.Tags?.some(t=>t.Config?.Opts?.some(o=>o.__type?.includes("EnterRoomOption")))
      ? "出入口与出生点" : "互动与事件";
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
  const treeTools = document.createElement("div");
  treeTools.className = "treeTools";
  treeTools.innerHTML =
    '<select aria-label="按类型筛选"></select><button aria-label="展开所有层级">全部展开</button><button aria-label="收起所有层级">收起</button><button aria-label="新建分组" hidden>＋ 分组</button>';
  tree.before(treeTools);
  const [typeFilter, expand, collapse, addGroup] = treeTools.children;
  typeFilter.hidden = transfer;
  for (const kind of [
    "全部类型",
    ...(exploration ? ["人物", "互动与事件", "出入口与出生点", "定位点", "分组", "灯组", "场景物件"] : []),
    "图片",
    "贴图动画",
    "灯光",
    "禁行区域",
    ...(shelf ? [] : ["战斗站位"]),
  ])
    typeFilter.add(new Option(kind, kind === "全部类型" ? "" : kind));
  typeFilter.onchange = () => {
    tree.scrollTop = 0;
    list();
  };
  for (const button of [expand, collapse])
    button.onclick = () => {
      for (const d of tree.querySelectorAll("details"))
        d.open = button === expand;
      tree.scrollTop = 0;
    };
  const groupForm = document.createElement("div");
  groupForm.className = "newGroup";
  groupForm.hidden = true;
  groupForm.innerHTML =
    '<select aria-label="分组位置"></select><input aria-label="分组名称" placeholder="分组名称" required><button type="submit">创建分组</button><button type="button">取消</button>';
  tree.before(groupForm);
  const [dest, groupName, create, cancel] = groupForm.children;
  addGroup.onclick = () => {
    groupForm.hidden = !groupForm.hidden;
    if (!groupForm.hidden) groupName.focus();
  };
  cancel.onclick = () => (groupForm.hidden = true);
  groupName.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) create.click();
  };
  create.onclick = async () => {
    const name = groupName.value.trim(),
      parent = objects.find((o) => o.trail === dest.value);
    if (!name || !parent || busy) return;
    search.value = typeFilter.value = "";
    const ok = await operation({
      op: "add",
      parentRef: sceneRef(parent.node),
      node: {
        name,
        active: true,
        layer: 0,
        tag: "Untagged",
        children: [],
        components: [sceneTransform({ x: 0, y: 0, z: 0 })],
      },
    });
    if (ok) {
      groupForm.hidden = true;
      groupName.value = "";
    }
  };
  let dragging;
  function attach(row, o) {
    if (transfer || !o || !writable || !o.transform?._ES3Ref) return;
    const root = sceneGroupRoot(o);
    if (!root || (root.section === "Art" && scene.scene)) return;
    if (o !== root && !o.slots.length) {
      row.draggable = true;
      row.ondragstart = (e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        dragging = o;
        e.dataTransfer.setData("text/plain", o.node.name);
        e.dataTransfer.effectAllowed = "move";
      };
      row.ondragend = () => {
        dragging = null;
        tree
          .querySelectorAll(".dropHere")
          .forEach((r) => r.classList.remove("dropHere"));
      };
    }
    if (isGroundShadow(o.node)) return;
    const valid = () =>
      !busy &&
      dragging &&
      dragging.parent !== o &&
      sceneGroupRoot(dragging) === root &&
      !o.ancestors.includes(dragging.transform);
    row.ondragover = (e) => {
      if (valid()) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        row.classList.add("dropHere");
      }
    };
    row.ondragleave = () => row.classList.remove("dropHere");
    row.ondrop = (e) => {
      row.classList.remove("dropHere");
      if (!valid()) return;
      e.preventDefault();
      e.stopPropagation();
      const item = dragging;
      dragging = null;
      search.value = typeFilter.value = "";
      edit(
        () => reparentSceneObject(item, o),
        undefined,
        "structure",
        sceneRef(item.node),
      );
    };
  }
  function list(revealRef) {
    if (map && !map.art) return map.list();
    const scroll = tree.scrollTop,
      filter = search.value.trim().toLowerCase();
    tree.replaceChildren();
    const nodes = new Map(),
      roots = [];
    const make = (title, key, l = null) => ({ title, key, l, children: [] });
    const titles = {
      Art: transfer ? "地图底图" : "场景物件",
      Light: "环境灯光",
      BattleLight: "战斗灯光",
      PathFind: "寻路与禁行区域",
      BattleRoot: "战斗设置",
      Design: exploration || transfer ? "房间内容" : "战斗站位",
    };
    const sections = {
      ArtRoot: "场景物件",
      PathFindRoot: "寻路与禁行区域",
      LightRoot: "环境灯光",
      BattleRoot: "战斗设置",
    };
    const previous = dest.value;
    dest.replaceChildren();
    for (const o of objects) {
      if (!o.parent && o.section === "SceneTemplate") continue;
      const parent = nodes.get(o.parent);
      let title = o.node.name || "未命名";
      if (!parent) title = titles[o.section] || sections[title] || title;
      const scope = sceneGroupRoot(o);
      if (scope === o && o.section === "Design") {
        const common = o.parent.parts.some(
          (c) => c.Common?._ES3Ref && c.Common._ES3Ref === o.transform?._ES3Ref,
        );
        title = common
          ? "共用内容"
          : "分支 " +
            select.value +
            (title.includes("-") ? " · " + title.replace(/^\d+-/, "") : "");
      }
      if (
        scope === o &&
        o.transform?._ES3Ref &&
        !(o.section === "Art" && scene.scene)
      )
        dest.add(new Option(title, o.trail));
      const item = make(title, o.trail);
      item.o = o;
      nodes.set(o, item);
      // Hide the technical DesignRoot above the common and active story branches.
      if (parent && !(exploration && scope === o && o.section === "Design"))
        parent.children.push(item);
      else roots.push(item);
    }
    if ([...dest.options].some((opt) => opt.value === previous))
      dest.value = previous;
    dest.hidden = dest.options.length < 2;
    addGroup.hidden = transfer || !writable || !dest.options.length;
    if (addGroup.hidden) groupForm.hidden = true;
    const switches = new Map();
    if (lighting.value === "on" || comparing())
      for (const l of layers)
        for (const s of l.light?.switches ?? [])
          if (s.trail !== l.light.root || !s.active) switches.set(s.trail,s.active);
    const linked = make("引用的场景模板 · " + scene.scene, "linked");
    const extra = make("其他内容", "extra");
    for (const l of layers) {
      if (
        l.actor ||
        l.internal ||
        l.station ||
        l.group === "互动范围" ||
        (l.side && counts[l.side] !== l.count)
      )
        continue;
      const r = nodes.get(l.object);
      const title = (l.inactive ? "未启用 · " : l.alpha === 0 ? "透明 · " : "") + (labelOf(l) || "未命名");
      if (!r) {
        const group =
          scene.scene &&
          (l.group === "场景模板" ||
            l.templateBoundary ||
            l.node?.startsWith("SceneTemplate/"))
            ? linked
            : extra;
        let item = group;
        for (const parent of l.lineage ?? []) {
          let next = item.children.find(c => c.key === parent.trail);
          if (!next) {
            next = make(parent.name, parent.trail);
            item.children.push(next);
          }
          item = next;
        }
        if (item !== group && !item.l) Object.assign(item, { title, l });
        else item.children.push(make(title, "part" + l.id, l));
        continue;
      }
      if (!r.l) {
        r.l = l;
        r.title = title;
      } else r.children.push(make(title, "part" + l.id, l));
    }
    if (extra.children.length) roots.push(extra);
    if (exploration) {
      const own = make("当前房间 · " + (room.Localization_RoomName?.InputText || room.RoomKey || "未命名"), "own");
      own.children = roots.splice(0);
      roots.push(own);
      linked.title = "场景模板 · " + scene.scene;
    }
    if (linked.children.length) roots.push(linked);
    let reveal;
    const filterType = typeFilter.value,
      searching = !!(filter || filterType);
    function entry(r, depth, matchAncestor = false) {
      const l = r.l,
        kind = l ? typeOf(l) : "";
      const matches =
        !!filter &&
        [r.title, l?.name, l?.object?.node.name, l?.textureKey, l?.animation?.ConfigName, kind, l?.group === "交互点" && nodeType(l)].some(
          (x) =>
            String(x ?? "")
              .toLowerCase()
              .includes(filter),
        );
      const self =
        l &&
        (!filterType || kind === filterType) &&
        (!filter || matches || matchAncestor);
      // Show frontmost siblings first without changing ES3 hierarchy or field paths.
      if (isMap && r.children.length > 1 && r.children.every(c => c.l?.depth))
        r.children.sort((a,b) => compareSprites(a.l,b.l)).reverse();
      const displayed = r.children
        .map((c) => entry(c, depth + 1, matchAncestor || matches))
        .filter(Boolean);
      const emptyGroup =
        !transfer && !l &&
        r.o &&
        r.o.parent &&
        sceneGroupRoot(r.o) === r.o.parent &&
        r.o.parts.length === 1 &&
        !r.o.node.children?.length &&
        !filterType &&
        (!filter || matches || matchAncestor);
      if (!self && !displayed.length && !emptyGroup) return null;
      const total = displayed.reduce((n, v) => n + v.total, 0) + (self ? 1 : 0);
      const row = document.createElement("div");
      row.className = "treeLine";
      if (revealRef && r.o && sceneRef(r.o.node) === revealRef) reveal = row;
      attach(row, r.o);
      const branch = displayed.length > 0;
      let wrap = row;
      if (branch) {
        const d = document.createElement("details"),
          sum = document.createElement("summary"),
          id = select.value + ":" + (r.o?.transform?._ES3Ref || r.key);
        d.open = searching || (folded.get(id) ?? (r !== linked && (depth < (exploration ? 3 : 2) || r.children.some(c => isGroundShadow(c.o?.node)))));
        d.ontoggle = () => {
          if (!searching && d.isConnected) folded.set(id, d.open);
        };
        sum.append(row);
        d.append(sum);
        const children = document.createElement("div");
        children.className = "nested";
        children.append(...displayed.map((i) => i.wrap));
        d.append(children);
        wrap = d;
      }
      const el = document.createElement(l ? "button" : "span");
      el.className = l ? "obj" : "folder";
      el.title = [r.title, l?.object?.node.name].filter(Boolean).join(" · ");
      if (l) {
        el.dataset.id = l.id;
        el.dataset.group = l.group;
        el.setAttribute("aria-pressed", String(l === selected));
        const img = l.portrait?.bitmap || l.bitmap;
        if (img) el.append(thumb(img, 30));
        else {
          let icon = document.createElement("i");
          icon.setAttribute("aria-hidden", "true");
          icon.dataset.symbol =
            {
              灯光: "光",
              人物: "人",
              互动与事件: "事",
              出入口与出生点: "门",
              禁行区域: "禁",
            }[kind] || "图";
          if (l.group === "交互点") {
            const role = nodeType(l);
            icon.dataset.symbol = ["互动", "事件"].includes(role) ? "节点" : role;
            el.dataset.role = role;
            el.title = role + " · " + el.title;
          }
          icon.className = kind === "禁行区域" ? "warn" : "";
          el.append(icon);
        }
        el.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          choose(l, true);
        };
        if (!self) el.classList.add("ancestor");
      }
      const text = document.createElement("span");
      const kindName = !l?.backup && ({1:"多边形灯",2:"贴图灯",3:"点光源",4:"全局光"})[l?.light?.type];
      text.textContent = kindName ? kindName + " · " + r.title : r.title;
      el.append(text);
      if (kindName) el.title += " · " + kindName;
      if (switches.has(r.key)) {
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = trial.get(r.key) ?? switches.get(r.key);
        toggle.title = "仅试灯，不保存。关闭上级后，下级也会熄灭。";
        toggle.setAttribute("aria-label","试灯 · " + r.title);
        toggle.onclick = e => e.stopPropagation();
        toggle.onchange = () => {
          trial.set(r.key,toggle.checked);
          redraw();
        };
        row.append(toggle);
      }
      row.append(el);
      if (l?.object && ["人物", "交互点"].includes(l.group)) {
        const { options, automatic: triggers } = sceneNodeActions(unit(l));
        if (options.length || triggers) {
          const badge = document.createElement("span");
          badge.className = "eventBadge" + (triggers ? " auto" : "");
          badge.textContent = options.length && triggers ? "互动 · 事件" : triggers ? "自动事件" :
            options.some(t => t.Config.__type?.includes("StorageConfig")) ? "储藏箱" : "互动";
          badge.title = [options.length && options.length + " 条互动", triggers && triggers + " 条自动事件"].filter(Boolean).join("，");
          row.append(badge);
        }
      }
      if (branch) {
        const badge = document.createElement("small");
        badge.textContent = displayed.length;
        badge.title = "直接子项数量";
        row.append(badge);
      }
      return { wrap, total };
    }
    const items = roots.map((r) => entry(r, 0)).filter(Boolean);
    if ((exploration || transfer) && scene.templateFile) {
      const jump = document.createElement("button");
      jump.className = "refJump";
      jump.textContent = "场景模板 · " + scene.scene + " ↗";
      jump.title = "打开模板编辑美术物件";
      jump.onclick = () => go("sceneTemplate", scene.scene, scene.templateFile);
      tree.append(jump);
    }
    if (searching) {
      const line = document.createElement("div");
      line.className = "found";
      line.textContent = items.reduce((n, r) => n + r.total, 0) + " 项匹配";
      const clear = document.createElement("button");
      clear.textContent = "清除筛选";
      clear.onclick = () => {
        typeFilter.value = search.value = "";
        list();
      };
      line.append(clear);
      tree.append(line);
    }
    tree.append(...items.map((i) => i.wrap));
    if (!items.length) tree.append("没有匹配的内容");
    if (scene.walkGrids?.length && !searching) {
      const grid = document.createElement("button");
      grid.textContent = gridReturn ? "收起寻路设置" : "寻路设置";
      grid.setAttribute("aria-pressed", String(!!gridReturn));
      grid.onclick = () => {
        const toggle = q('.foot input[data-group="寻路网格"]');
        if (gridReturn) {
          if (toggle?.checked) toggle.click();
          else { closePathView(); list(); }
          return;
        }
        gridReturn = { layer: selected, scroll: inspector.scrollTop };
        settings();
        if (toggle && !toggle.checked) toggle.click();
        else list();
        inspector.scrollTop = inspector.scrollHeight;
      };
      tree.append(grid);
    }
    tree.scrollTop = scroll;
    if ((reveal || selected) && !searching) {
      const b = reveal || tree.querySelector('[data-id="' + selected.id + '"]');
      for (let d = b?.parentElement; d && d !== tree; d = d.parentElement)
        if (d.tagName === "DETAILS") d.open = true;
      reveal?.scrollIntoView({block:"nearest"});
    }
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
  search.oninput = () => {
    tree.scrollTop = 0;
    list();
  };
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
      writable && (!transfer || map.art) &&
      selected?.object?.parent &&
      selected.light?.type !== 4 &&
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
        .map((l) => [l, l.x, l.y, l.matrix, l.corners, l.points, l.basis]);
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
      for (const [l, x, y, m, c, p, b] of drag.layers) {
        l.x = x + dx;
        l.y = y + dy;
        if (m) l.matrix = [...m.slice(0, 4), m[4] + dx, m[5] + dy];
        if (b) l.basis = [...b.slice(0, 4), b[4] + dx, b[5] + dy];
        if (c) l.corners = c.map(([a, b]) => [a + dx, b + dy]);
        if (p) l.points = p.map(([a, b]) => [a + dx, b + dy]);
      }
      redraw();
      return;
    }
    manualView = true;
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
    for (const [l, x, y, m, c, p, b] of last.layers)
      Object.assign(l, { x, y, matrix: m, corners: c, points: p, basis: b });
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
    if (map && !map.art) {
      if (area) map.pickPosition((e.offsetX-tx)/scale,(ty-e.offsetY)/scale);
      return;
    }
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
        !environmentMask(l) &&
        !l.bitmap &&
        !l.points &&
        Math.max(Math.abs(l.x - x), Math.abs(l.y - y)) * scale <= 9,
    );
    if (marker) return marker;
    const image = sortedSprites(layers.filter(visible)).findLast((l) => {
      if (l === probe) return false;
      if (!visible(l) || !l.bitmap || environmentMask(l)) return false;
      if (l.postProcess && lighting.value === "compare" && e.offsetX < w * split.value / 100) return false;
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
  function paint(l, img = images.get(l.image)) {
    if (!img) return;
    l.bitmap = img;
    if (!l.clip && l.tint.every((t) => t === 1)) return;
    const c = document.createElement("canvas");
    // The PNG chooser can still be displaying this image at thumbnail size.
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const g = c.getContext("2d");
    if (l.clip) {
      // Project mask sprites into the image before tinting and lighting it.
      const inverse = new DOMMatrix(l.matrix).inverse();
      for (const mask of scene.masks ?? []) {
        if (!images.has(mask.image)) continue;
        g.setTransform(inverse.multiply(new DOMMatrix(mask.matrix)));
        g.drawImage(images.get(mask.image),0,0);
      }
      g.resetTransform();
      const clip = g.getImageData(0,0,c.width,c.height);
      for (let i=3; i<clip.data.length; i+=4) clip.data[i] = clip.data[i]>51 ? 255 : 0;
      g.putImageData(clip,0,0);
      g.globalCompositeOperation = "source-in";
    }
    g.drawImage(img, 0, 0);
    const pixels = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < pixels.data.length; i += 4)
      for (let j = 0; j < 3; j++) pixels.data[i + j] *= l.tint[j];
    g.putImageData(pixels, 0, 0);
    l.bitmap = c;
  }
  async function loadBranch(keep = false, update) {
    animations.stop();
    const asset = update === "asset" || update === "pose";
    const v = ++version;
    if (keep) pendingSelection = selection();
    if (!keep) {
      gridReturn = null;
      map?.clear();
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
      // A flat area map has only a texture. Its places are already in the open document.
      const result = area ? {layers:[],branches:[]} : await query("room_scene", {
        branch: Number(select.value),
        source: raw,
        drafts: [...scenePictures].map(([key, img]) => ({
          key,
          width: img.naturalWidth,
          height: img.naturalHeight,
        })),
      });
      if (!alive(v)) return;
      const pictures = [...result.layers, ...(result.lightImages ?? []), ...(result.masks ?? [])];
      if (keep) await fetchScenePictures(pictures, images, () => alive(v));
      if (!alive(v)) return;
      if (keep && selected) pendingSelection = selection();
      const previous = selected;
      q(".foot").replaceChildren();
      if (!exploration)
        q(".foot").innerHTML = '<span class="message" role="status"></span>';
      if (!keep || scene.scene !== result.scene) trial.clear();
      scene = result;
      if (!asset) {
        const nextObjects = sceneObjects(model.scene, Number(select.value));
        // A structural edit may put a different lamp at the same tree position.
        for (const trail of trial.keys()) {
          const id = rows => rows.find(o => o.trail === trail)?.node._ES3Ref;
          if (id(objects) !== id(nextObjects)) trial.delete(trail);
        }
        objects = nextObjects;
        indexEvents();
      }
      inspector.inert = false;
      q(".add").disabled = !writable;
      layers = result.layers;
      bindLayers();
      const firstFrames = animations.load(layers);
      for (const l of layers) if (images.has(l.image)) paint(l);
      for (const l of transfer ? [] : sceneOverlays(objects, result.walkMask)) {
        if (l.group === "辅助框") continue;
        l.overlay = true;
        l.id = layers.length;
        layers.push(l);
      }
      organize();
      if (!transfer) addLinkedGroups(objects, layers);
      lighting.hidden = !layers.some(l=>l.light);
      split.hidden = lighting.hidden || !comparing();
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
      const revealRef = pendingSelection?.newRef;
      map?.reset(objects, scene, revealRef);
      pendingSelection = null;
      selected = next;
      if (update === "pose" && previous?.object === next?.object) {
        // Keep the current controls, including focus and active playback.
        if (next) preview();
      } else if (next?.animation || !asset || !next || previous?.object !== next.object ||
          previous?.textureKey !== next.textureKey) {
        if (keep && previous && next) refreshPanel();
        else inspect();
      } else if (next.group === "人物") {
        // The selected pose or model can change even when the preview bitmap is unchanged.
        inspector.querySelector("[data-npc-refresh]")?.click();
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
        ...layers.filter(l => !l.treeOnly).map((l) => l.group),
        ...(result.walkGrids?.some((g) => g.aligned) ? ["寻路网格"] : []),
      ])) {
        const label = document.createElement("label");
        label.innerHTML =
          '<input checked type="checkbox">' + esc(groupLabel(group));
        label.firstChild.checked = !hidden.has(group);
        label.firstChild.dataset.group = group;
        label.dataset.group = group;
        label.firstChild.onchange = (e) => {
          if (group === "寻路网格" && !e.target.checked) closePathView();
          if (e.target.checked) hidden.delete(group);
          else hidden.add(group);
          if (selected?.group === group && !e.target.checked) settings();
          list();
          redraw();
        };
        q(".foot").insertBefore(label, q(".foot .message"));
      }
      list(revealRef);
      refreshBranches();
      if (!keep) fit();
      else redraw();
      if (area) return;
      const message = result.missingScene
        ? "找不到场景模板 " + result.scene
        : result.scene
          ? result.origin + " · " + result.scene
          : model.scene.SceneTemplate
            ? "当前场景模板"
            : "当前房间";
      const note =
        (result.offline ? " · 仅使用本地素材" : "") +
        (result.disabledRoots && !transfer ? " · 正在预览文件中停用的图层" : "");
      q(".message").textContent = message + note + " · 正在载入图片…";
      if (!keep) {
        await fetchScenePictures(pictures, images, () => alive(v));
        if (!alive(v)) return;
        for (const l of layers) if (images.has(l.image)) paint(l);
      }
      await firstFrames;
      if (!alive(v)) return;
      // Animated backdrops only have bounds once their first image has decoded.
      if (!keep && !manualView && layers.some(l => l.animation && l.bitmap)) fit();
      const missing = layers.filter(
        (l) =>
          !l.portrait &&
          !l.component &&
          !l.points &&
          !l.side &&
          !l.bitmap &&
          l.group !== "交互点",
      ).length;
      if (!keep || layers.some(l => l.animation)) list();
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
    if (view || manualView) redraw();
    else fit();
  });
  resize.observe(canvas);
  // The worker processes one room at a time. Drop superseded choices before queuing work.
  if (transfer) {
    map = mountTransferMap(el, sheet, view?.map, {
      area, redraw, edit,
      select, search, tree, treeTools, inspector, canvas, info, branches, operation, zoom, refreshTitle,
      syncShelf: shelf.sync,
      addLayer() { selected = null; inspect("地图图层"); redraw(); },
      showArt() { selected = pendingSelection = null; inspect(); list(); redraw(); },
      center() { return { x: (w / 2 - tx) / scale, y: (ty - h / 2) / scale }; },
      locate(p) {
        if (Math.abs(tx + p.x*scale - w/2) > w/2 - 38 || Math.abs(ty - p.y*scale - h/2) > h/2 - 46) {
          tx = w/2 - p.x*scale;
          ty = h/2 + p.y*scale;
          manualView = true;
          redraw();
        }
      },
      remember(previous) {
        rememberRoomEdit(undo, {raw:previous, branch:select.value, update:"places"});
        redo.length = 0;
        history();
      },
    });
  }
  const destination = project?.eventFocus?.path;
  const focus = destination?.startsWith("Room.value.")
    ? { settings: true, path: destination }
    : sceneTaskTarget(model.scene.Design?.value, destination);
  if (focus?.branch != null && branches.some(b => b.BranchId === focus.branch))
    select.value = String(focus.branch);
  let switching = loadBranch(!!view);
  main.openStoryTarget = ({path}) => {
    if (map) return map.focus(path);
    if (path.startsWith("Room.value."))
      return inspect(undefined, undefined, undefined, { focusPath: path });
    const target = sceneTaskTarget(model.scene.Design?.value, path);
    if (target) jump(target);
  };
  if (focus) {
    delete project.eventFocus;
    switching.then(() => {
      if (!el.isConnected) return;
      if (map) map.focus(focus.path);
      else if (focus.settings) inspect(undefined, undefined, undefined, { focusPath: focus.path });
      else jump(focus);
    });
  }
  async function switchScene(update) {
    const request = ++version;
    await switching;
    if (alive(request)) return switching = loadBranch(update === "pose", update);
  }
  select.onchange = () => {
    if (map && !map.leave()) return;
    view = null;
    switchScene();
  };
  return () => {
    version++;
    animations.stop();
    shelf?.dispose();
    resize.disconnect();
    cancelAnimationFrame(frame);
    images.clear();
    return {
      map: map?.dispose(),
      scale,
      base,
      tx,
      ty,
      counts,
      camera,
      hidden,
      folded,
      lighting: lighting.value,
      split: split.value,
      shelfOpen: shelf?.open,
      branch: select.value,
      search: search.value,
      pendingSelection: selection(),
    };
  };
}
