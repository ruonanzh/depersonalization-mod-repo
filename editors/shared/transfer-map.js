// The design owns the branch list, including branches without artwork or places.
function transferBranches(data) {
  const root = data.Design?.value;
  const design = root?.components?.find(c => gameTypeName(c.__type) === "MapRoomDesignRoot");
  const art = data.Room.value.ArtBranchConfig ?? [];
  if (!design?.BranchDatas?.length) return art.length ? art : [{ BranchId: 0 }];
  return design.BranchDatas.map(({ Index, Node }) => {
    const child = root.children?.find(n => Node?._ES3Ref && findSceneTransform(n.components ?? [])?._ES3Ref === Node._ES3Ref);
    return { BranchId: Index, title: child?.name?.replace(/^(?:Branch_|\d+-)/, "") };
  });
}

// sceneObjects has already resolved Common, the selected branch and parent transforms.
function transferEntries(objects, view) {
  const nodes = roomStoryNodes(objects.find(o => o.trail === "Design")?.node);
  const byPath = new Map(view.Nodes.map((row, index) => [row.location, { row, index }]));
  const visible = new Map();
  for (const o of objects) if (o.section === "Design") for (const part of o.parts) visible.set(part, o);
  const places = [], events = [];
  for (const node of nodes) {
    const object = visible.get(node.c);
    if (!object) continue;
    const entry = { ...node, object, ...byPath.get(node.path) };
    const type = gameTypeName(node.c.__type);
    if (type === "MOD_Data_TransferMapNode" && entry.row) places.push(entry);
    else if (type === "MOD_Data_MapNode" || node.c.EventData) {
      entry.name = node.name.replace(/^Node_/, "");
      events.push(entry);
    }
  }
  return { places, events };
}

function transferCaption(item, places) {
  const name = item.row?.NodeName?.InputText || item.name;
  const key = item.c.Key;
  if (!key || key === name || !places.some(p => p !== item && p.row.NodeName?.InputText === name)) return name;
  return name + " · " + (key.startsWith(name + "_") ? key.slice(name.length + 1) : key);
}

function transferStacks(places) {
  const groups = new Map();
  for (const item of places) {
    const p = item.object.position;
    if (!p) continue;
    const key = Math.round(p.x * 1000) + "/" + Math.round(p.y * 1000);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

function mountTransferMap(el, sheet, previous, {
  select, search, tree, treeTools, inspector, canvas, info, branches,
  operation, zoom, showArt, center, locate, remember, refreshTitle, syncShelf, addLayer,
}) {
  const q = s => el.querySelector(s);
  const pins = document.createElement("div");
  pins.className = "place-pins";
  canvas.after(pins);
  el.classList.add("transfer-map");
  canvas.setAttribute("aria-label", "传送地图预览");
  const add = q(".add"), settings = q(".settings");
  add.textContent = "添加地点";
  add.disabled = !writable;
  branches.forEach((b,i) => {
    if (b.title) select.options[i].textContent = b.BranchId + " · " + b.title;
  });
  const background = document.createElement("button");
  settings.before(background);
  const names = document.createElement("button");
  names.textContent = "显示名称";
  names.title = "关闭后，仅显示选中或指向的地点名称。";
  names.setAttribute("aria-pressed", previous?.names ?? true);
  names.onclick = () => {
    names.setAttribute("aria-pressed", names.getAttribute("aria-pressed") !== "true");
    position(tx,ty,scale);
  };
  q(".stage").append(q(".tools"), q(".battle"));
  const guide = document.createElement("button");
  guide.textContent = "地点对照";
  guide.setAttribute("aria-pressed", "false");
  guide.onclick = () => {
    guide.setAttribute("aria-pressed", guide.getAttribute("aria-pressed") !== "true");
    mode();
    if (!pins.hidden) drawPins();
  };
  q(".tools").append(names, guide);
  const filter = document.createElement("select");
  filter.setAttribute("aria-label","筛选地点");
  filter.add(new Option("全部地点","all"));
  filter.add(new Option("无显示条件的地点","free"));
  filter.value = previous?.filter || "all";
  treeTools.before(filter);
  let data, current, activeDoc, scene, holder, branch = +select.value;
  let art = previous?.art ?? false, ref = previous?.ref, path;
  let scale = 1, tx = 0, ty = 0;
  const identity = item => item?.c._ES3Ref || item?.path;
  const label = p => transferCaption(p,data.places);
  const visible = p => filter.value === "all" || !p.c.DisplayChecks?.length;
  const selected = p => p === current ? "true" : "false";
  function mode() {
    background.disabled = !data;
    background.textContent = art ? "返回地点编辑" : "编辑地图底图";
    settings.textContent = art ? "底图设置" : "地图设置";
    search.placeholder = art ? "搜索底图" : "搜索地点或事件";
    search.setAttribute("aria-label", search.placeholder);
    treeTools.hidden = !art;
    filter.hidden = art;
    guide.hidden = !art;
    pins.hidden = names.hidden = art && guide.getAttribute("aria-pressed") !== "true";
    pins.inert = art;
    add.textContent = art ? "添加图层" : "添加地点";
    add.hidden = art && (!!scene?.scene || !model.scene.Art?.value);
    inspector.classList.toggle("place-panel", !art);
  }
  mode();
  function clear() {
    data = current = activeDoc = holder = null;
    background.disabled = true;
    inspector.useAsset = null;
    tree.replaceChildren();
    pins.replaceChildren();
  }
  function reset(objects, result, newRef) {
    scene = result;
    data = transferEntries(objects, doc.Data.value);
    activeDoc = doc;
    const entries = data.places.concat(data.events);
    if (newRef) filter.value = "all";
    current = newRef ? entries.find(p => sceneRef(p.object.node) === newRef)
      : entries.find(p => identity(p) === ref);
    if (!current && ref !== null) current = data.places.find(visible);
    ref = identity(current) ?? null;
    branch = +select.value;
    mode();
    if (art && !pins.hidden) drawPins();
  }
  function leave() {
    if (showInvalidRow()) { select.value = String(branch); return false; }
    ref = undefined;
    return true;
  }
  function choose(item, focusPath) {
    if (showInvalidRow()) return;
    if (item && !visible(item)) filter.value = "all";
    if (item && search.value && !label(item).toLowerCase().includes(search.value.toLowerCase())) search.value = "";
    current = item;
    ref = identity(item) ?? null;
    show(focusPath);
    if (item) {
      const row = tree.querySelector('[aria-pressed="true"]');
      if (row) {
        row.closest("details").open = true;
        row.scrollIntoView({block:"nearest"});
      }
      if (item.object.position && data.places.includes(item)) locate(item.object.position);
    }
  }
  function focus(target) {
    // A story jump can start while the background layer tree is open.
    if (art) background.onclick();
    const entry = sceneTaskTarget(model.scene.Design?.value, target);
    if (entry?.branch != null && entry.branch !== branch && branches.some(b => b.BranchId === entry.branch)) {
      path = target;
      select.value = String(entry.branch);
      select.onchange();
      return;
    }
    const item = data?.places.concat(data.events).find(p => target.startsWith(p.path + "."));
    choose(item, target);
  }
  background.onclick = () => {
    if (!data || showInvalidRow()) return;
    art = !art;
    search.value = "";
    mode();
    showArt();
  };
  const originalSettings = settings.onclick;
  settings.onclick = () => art ? originalSettings() : choose(null);
  filter.onchange = () => {
    if (current && !visible(current)) choose(null);
    else { list(); drawPins(); }
  };
  function list() {
    if (!data || art) return;
    const scroll = tree.scrollTop, term = search.value.trim().toLowerCase();
    const closed = new Set(Array.from(tree.querySelectorAll("details:not([open])"), s => s.dataset.kind));
    tree.replaceChildren();
    for (const [title, items, attr] of [["地点",data.places.filter(visible),"place"],["地图事件",data.events,"mapEvent"]]) {
      const group = document.createElement("details");
      group.open = !!term || !closed.has(attr);
      group.dataset.kind = attr;
      const values = items.filter(p => [label(p),p.c.Key,p.row?.EnterRoomOpt?.RoomKey].join(" ").toLowerCase().includes(term));
      group.innerHTML = "<summary>" + title + " · " + values.length + "</summary>";
      for (const p of values) {
        const row = document.createElement("button");
        row.setAttribute("aria-pressed",selected(p));
        row.dataset[attr] = p.c.Key || p.path;
        row.textContent = label(p);
        if (p.c.DisplayChecks?.length) {
          const badge = document.createElement("small");
          badge.textContent = "有条件";
          row.append(badge);
        }
        row.onclick = () => choose(p);
        group.append(row);
      }
      tree.append(group);
    }
    if (scene.scene) {
      const owner = document.createElement("button");
      owner.className = "refJump";
      owner.textContent = "场景模板 · " + scene.scene + (scene.templateFile ? " ↗" : "");
      owner.onclick = scene.templateFile ? () => go("sceneTemplate", scene.scene, scene.templateFile) : background.onclick;
      tree.append(owner);
    }
    const guide = document.createElement("button");
    guide.textContent = "八项清单 · " + sheetBook.fields.length;
    guide.onclick = sheetPanel.openFields;
    tree.append(guide);
    tree.scrollTop = scroll;
  }
  function position(x, y, s) {
    tx = x; ty = y; scale = s;
    if (!data || pins.hidden) return;
    const labelAll = names.getAttribute("aria-pressed") === "true";
    for (const pin of pins.children) {
      const p = pin.item.object.position;
      pin.style.left = (tx + p.x*scale) + "px";
      pin.style.top = (ty - p.y*scale) + "px";
      pin.classList.toggle("compact", !labelAll || data.places.some(other => {
        const q = other.object.position;
        return q && Math.abs(q.x-p.x)*scale < 60 && (p.y-q.y)*scale > 0.1 && (p.y-q.y)*scale < 54;
      }));
    }
    if (!art) info.textContent = data.places.length
      ? "拖动地点调整位置 · 拖动空白处平移 · 滚轮缩放"
      : "此分支还没有地点。可添加地点或切换分支。";
  }
  function drawPins() {
    if (!data || pins.hidden) return;
    pins.replaceChildren();
    for (const stack of transferStacks(data.places.filter(visible))) {
      const item = stack.includes(current) ? current : stack[0];
      const b = document.createElement("button");
      b.item = item;
      b.dataset.pin = item.c.Key || item.path;
      b.setAttribute("aria-pressed",selected(item));
      const name = label(item);
      b.setAttribute("aria-label",name);
      b.title = stack.length > 1 ? stack.map(label).join(" / ") + " · 点击切换" : name;
      const icon = item.c.NodeReference;
      if (icon?.Key && project) b.innerHTML = sheetArt.slot("",sheetBook,icon,icon.Key,
        {control:"reference",lookup:"marker",name:"地点图标"});
      const title = document.createElement("span");
      title.className = "pin-name";
      title.textContent = name;
      b.append(title);
      if (stack.length > 1) {
        const count = document.createElement("b");
        count.textContent = stack.length;
        b.append(count);
      }
      b.onclick = () => choose(stack[(stack.indexOf(current) + 1) % stack.length]);
      b.onpointerdown = e => {
        if (e.button !== 0 || busy || showInvalidRow()) return;
        b.setPointerCapture(e.pointerId);
        const p = item.object.position;
        const delta = ev => [ev.clientX - e.clientX, ev.clientY - e.clientY];
        b.onpointermove = ev => {
          if (writable) b.style.translate = delta(ev).map(n => n + "px").join(" ");
        };
        b.onpointercancel = () => {
          b.onpointermove = b.onpointerup = null;
          b.style.translate = "";
        };
        b.onpointerup = ev => {
          b.onpointercancel();
          const [dx,dy] = delta(ev);
          if (writable && Math.hypot(dx,dy) >= 4) {
            try {
              moveSceneObject(item.object,p.x + dx/scale,p.y - dy/scale);
              sync();
              choose(item);
            } catch (error) { notice(error.message); }
          }
        };
      };
      pins.append(b);
      const thumbnail = b.querySelector(".thumbnail");
      if (thumbnail) sheetArt.preload(thumbnail);
    }
    position(tx,ty,scale);
  }
  pins.onwheel = e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * .0015),e.clientX-r.left,e.clientY-r.top);
  };

  function submit(options) {
    if (busy || showInvalidRow()) return;
    const op = transferPlaceOperation(model.scene, branch, options);
    if (op) return operation(op);
    notice("当前分支没有可放置地点的节点。");
  }
  add.onclick = () => {
    if (!data || showInvalidRow()) return;
    if (art) return addLayer();
    inspector.useAsset = null;
    syncShelf();
    const rooms = sheetPanel.listOptions("room",doc.Data.value);
    inspector.innerHTML = '<h3>添加地点</h3><label>地点名称<input aria-label="地点名称" placeholder="新地点"></label>' +
      '<label>目的房间<select aria-label="目的房间"><option value="">稍后设置</option>' +
      rooms.map(([key,name]) => '<option value="' + esc(key) + '">' + esc(name) + '</option>').join("") +
      '</select></label><small>地点会放在当前视野中心。拖动图标可调整位置，也可以添加前往事件。</small>' +
      '<button class="primary">确认添加</button><button>取消</button>';
    inspector.scrollTop = 0;
    const name = inspector.querySelector("input"), target = inspector.querySelector("select");
    name.focus();
    const [ok,cancel] = inspector.querySelectorAll("button");
    ok.onclick = () => submit({op:"add", name:name.value, roomKey:target.value, position:center()});
    cancel.onclick = () => show();
  };
  function placeActions(item) {
    const host = inspector.querySelector(".place-actions");
    const [copy,remove] = host.querySelectorAll("button");
    copy.disabled = remove.disabled = !writable;
    copy.onclick = () => submit({op:"copy",object:item.object});
    const icon = item.c.NodeReference;
    function replace(key) {
      if (!writable || showInvalidRow()) return false;
      Object.assign(item.c.NodeReference ??= {}, { ReferenceType: key ? 1012 : 0, Key: key });
      sync();
      if (key) inspector.usedAsset(key);
      const scroll = inspector.scrollTop;
      show();
      inspector.scrollTop = scroll;
    }
    inspector.useAsset = { label: label(item), key: icon?.Key, replace };
    const picture = inspector.querySelector('[data-path="Nodes[].NodeReference.Key"]');
    if (picture) {
      const reset = document.createElement("button");
      reset.textContent = "恢复默认图标";
      reset.disabled = !writable || !icon?.Key;
      reset.onclick = () => replace("");
      picture.append(reset);
    }
    remove.onclick = () => {
      host.innerHTML = "<p>删除「" + esc(label(item)) + "」和它的事件？保存时会同步移除模组登记。</p>" +
        '<button class="del">确认删除</button><button>取消</button>';
      host.querySelector("button").onclick = () => submit({op:"remove",object:item.object});
      host.lastElementChild.onclick = () => show();
    };
    const stack = transferStacks(data.places).find(group => group.includes(item));
    if (stack?.length > 1) {
      const picker = document.createElement("select");
      picker.setAttribute("aria-label","切换重叠地点");
      for (const p of stack) picker.add(new Option("重叠地点 · " + label(p),p.path,false,p === item));
      picker.onchange = () => choose(stack[picker.selectedIndex]);
      host.append(picker);
    }
  }
  function show(focusPath) {
    if (!data || art) return;
    if (path) {
      const target = path;
      path = null;
      return focus(target);
    }
    const item = current, place = data.places.includes(item), row = item?.row;
    const room = doc.Data.value;
    actions.length = 0;
    visibleRows = [];
    inspector.scrollTop = 0;
    inspector.innerHTML = '<h3>' + esc(item ? label(item) : "地图设置") + '</h3>' +
      (place ? '<div class="place-actions"><button>复制地点</button><button>删除地点</button></div>' : "") +
      roomStoryForm(() => sheet.form(fields => {
        if (!item) return '<div class="branch-events"></div>' +
          sheetBook.groups.map(([name,keys]) => {
            const html = fields(room,keys.filter(key => key !== "Nodes"));
            return html ? "<details><summary>" + esc(name) + "</summary>" + html + "</details>" : "";
          }).join("");
        if (!row) return "";
        // A paired destination is non-enumerable. Its event card owns the edit.
        const group = keys => fields(row,keys.filter(k => Object.prototype.propertyIsEnumerable.call(row,k)),"Nodes[].");
        const parts = place ? [
          group(["NodeName","NodeReference"]),
          '<div class="place-rules"></div>',
          group(["EnterRoomOpt","destination","spawn","Branch","BindMapKey","OptionsDatas"]),
          group(["Consume","IsRepeatConsume","IsRepeatedly","AddExtraTips","ExtraDesList"]),
          "<details><summary>位置与其他设置</summary>" +
            group(["Position","UseCustomPoint","TarUIPos","IsStartNode","NextMapKey","IsRoot","Key"]) + "</details>",
        ] : ['<div class="map-triggers"></div>', group(["OptionsDatas"])];
        return '<div data-index="' + item.index + '"><div data-path="Nodes[]">' + parts.join("") + "</div></div>";
      }));
    inspector.useAsset = null;
    if (place) placeActions(item);
    syncShelf();
    for (const row of visibleRows) row.paint();
    sheet.mount();
    mountRoomStory({ panel: inspector.querySelector(".branch-events") || inspector, branch, path:item?.path, focusPath });
    holder = inspector.firstElementChild;
    list();
    drawPins();
  }
  sheetPanel.synced = before => {
    if (!data || art || !el.isConnected) return;
    if (raw !== before) remember(before);
    if (!current) return refreshTitle();
    if (inspector.useAsset) {
      inspector.useAsset.key = current.c.NodeReference?.Key;
      inspector.useAsset.label = label(current);
      const reset = inspector.querySelector('[data-path="Nodes[].NodeReference.Key"] > button:last-child');
      if (reset) reset.disabled = !writable || !inspector.useAsset.key;
      syncShelf();
    }
    const o = current.object;
    o.position = positionInRoot({x:0,y:0,z:0}, o.ancestors);
    if (holder?.isConnected) holder.textContent = label(current);
    list();
    drawPins();
  };
  sheetPanel.refreshSection = () => {
    if (art || !holder?.isConnected || activeDoc !== doc || sheetPanel.fieldsOpen) return false;
    const scroll = inspector.scrollTop;
    show();
    inspector.scrollTop = scroll;
    return true;
  };
  return {
    get art() { return art; },
    bounds: () => (data?.places ?? []).flatMap(p => p.object.position ? [[p.object.position.x,p.object.position.y]] : []),
    reset, leave, show, list, clear, focus, position,
    dispose() {
      delete sheetPanel.synced;
      delete sheetPanel.refreshSection;
      return {ref, art, filter:filter.value, names:names.getAttribute("aria-pressed") === "true"};
    },
  };
}
