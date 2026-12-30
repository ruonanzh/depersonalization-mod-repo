// Resolve doors by their own keys. The current room can have unsaved changes.
function meshGraph(rows, room, nodes) {
  const current = {
    key: room.RoomKey,
    position: room.Position,
    links: nodes.filter(n => n.c.__type?.split(",")[0] === "MOD_Data_Door").map(n => n.c),
  };
  const places = [current];
  for (const row of rows)
    if (row.mesh && row.module === room.ModuleKey && row.key !== room.RoomKey)
      places.push({ ...row.mesh, key: row.key, name: row.name || row.key, file: row.file });

  const doors = new Map(), edges = [];
  for (const place of places)
    for (const { SelfKey } of place.links) {
      if (!SelfKey) continue;
      const other = doors.get(SelfKey);
      doors.set(SelfKey, other === undefined || other === place ? place : null);
    }
  for (const from of places)
    for (const link of from.links) {
      const to = doors.get(link.TargetKey);
      if (!to || from === to) continue;
      const back = edges.find(edge => edge.from === to && edge.to === from);
      if (back) back.both = true;
      else if (!edges.some(edge => edge.from === from && edge.to === to))
        edges.push({ from, to, both: false });
    }
  return { places, current, edges, dest: node => doors.get(node?.c.TargetKey) || undefined };
}

// Use the room field's existing local file lookup, game preview and image queue.
async function meshPicture(element, ref, type = 1012) {
  if (!ref?.Key) return;
  const path = type === 1013 ? "ResTrigger.DefaultRoomCover.Key" : "ResTrigger.DefaultIcon.Key";
  const box = document.createElement("div");
  box.innerHTML = sheetArt.slot(path, sheetBook, ref, ref.Key);
  const thumb = box.querySelector(".thumbnail");
  if (!thumb) return;
  thumb.hidden = true;
  element.append(thumb);
  await sheetArt.preload(thumb);
  const image = thumb.querySelector("img");
  if (image && thumb.parentNode === element) element.replaceChildren(image);
  else thumb.remove();
}

function mountMeshMap(host, { room, nodes, edit, select }) {
  const { places, current, edges, dest } = meshGraph(project?.rows ?? [], room, nodes);
  host.classList.add("mesh-map");
  host.innerHTML = `<div class="mesh-tools"><strong>地图关系</strong>
    <button data-mesh="all" aria-pressed="true">全部地点</button>
    <button data-mesh="hidden" aria-pressed="false">开局可见</button>
    <button data-mesh="minus" title="缩小">−</button>
    <button data-mesh="fit" title="复位">100%</button>
    <button data-mesh="plus" title="放大">＋</button>
    <button data-mesh="expand" title="放大地图" aria-pressed="false">放大</button></div>
    <div class="mesh-board"><svg class="mesh-edges" width="100%" height="100%">
      <defs><marker id="mesh-arrow" orient="auto" markerWidth="7" markerHeight="7" refX="3" refY="3">
        <path d="M0,0 L6,3 L0,6 Z" fill="#f8cc81"/></marker></defs>
    </svg></div><small></small>`;
  const board = host.querySelector(".mesh-board"), svg = board.querySelector("svg");
  const button = id => host.querySelector('[data-mesh="' + id + '"]');
  const open = place => go("room", place.key, place.file);
  const links = edges.map(({ from, to, both }) => {
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    if (from === current || to === current) line.classList.add("near");
    if (!both) line.setAttribute("marker-mid", "url(#mesh-arrow)");
    svg.append(line);
    return { from, to, line };
  });
  let drag, moved, initial = false, zoom = 1, panX = 0, panY = 0;
  const spots = places.map(place => {
    const el = document.createElement("button");
    el.className = place === current ? "mesh-place current" : "mesh-place";
    el.innerHTML = "<span></span><b></b>";
    el.onclick = e => {
      if (moved && e.detail && place === current) return;
      if (place === current) select("room");
      else open(place);
    };
    board.append(el);
    return { place, el };
  });
  function updateLabels() {
    for (const { place, el } of spots) {
      const name = place.name || place.key || "当前地点";
      el.title = name + (place.hidden ? " · 初始隐藏" : " · 初始可见");
      el.setAttribute("aria-label", name);
      el.classList.toggle("dim", initial && !!place.hidden);
      el.lastElementChild.textContent = name;
      const icon = el.firstElementChild;
      if (icon.dataset.key !== (place.icon?.Key ?? "")) {
        icon.dataset.key = place.icon?.Key ?? "";
        icon.textContent = name.slice(0, 1);
        meshPicture(icon, place.icon);
      }
      if (!place.icon?.Key) icon.textContent = name.slice(0, 1);
    }
    button("all").setAttribute("aria-pressed", String(!initial));
    button("hidden").setAttribute("aria-pressed", String(initial));
    host.querySelector("small").textContent = initial ? "暗色地点在开局时隐藏。"
      : "点击地点打开房间。" + (writable ? "拖动当前地点调整位置。" : "") + "连线表示门的连接。";
  }

  // Keep the coordinate frame stable while dragging. Only reset refits the map.
  let left, right, top, bottom, sx, sy;
  function fit() {
    zoom = 1;
    panX = panY = 0;
    const xs = places.map(p => p.position?.x ?? 0), ys = places.map(p => p.position?.y ?? 0);
    left = Math.min(...xs);
    right = Math.max(...xs);
    top = Math.max(...ys);
    bottom = Math.min(...ys);
    draw();
  }
  function draw() {
    const width = board.clientWidth, height = board.clientHeight;
    sx = zoom * Math.max(1, width - 106) / (right - left || width || 1);
    sy = zoom * Math.max(1, height - 96) / (top - bottom || height || 1);
    button("fit").textContent = Math.round(zoom * 100) + "%";
    for (const { place, el } of spots) {
      const pos = place === current && drag?.position || place.position;
      place.x = width / 2 + panX + ((pos?.x ?? 0) - (left + right) / 2) * sx;
      place.y = height / 2 - 8 + panY - ((pos?.y ?? 0) - (top + bottom) / 2) * sy;
      el.style.left = place.x + "px";
      el.style.top = place.y + "px";
    }
    for (const { from: a, to: b, line } of links)
      line.setAttribute("points", `${a.x},${a.y} ${(a.x+b.x)/2},${(a.y+b.y)/2} ${b.x},${b.y}`);
  }
  function refresh(icon) {
    current.position = room.Position;
    current.name = room.Localization_RoomName?.InputText;
    current.hidden = room.InitHide;
    current.icon = icon?.Key ? icon : room.ResTrigger?.DefaultIcon;
    updateLabels();
    draw();
  }
  function toggleSize() {
    const expanded = host.classList.toggle("expanded");
    button("expand").textContent = expanded ? "还原" : "放大";
    button("expand").setAttribute("aria-pressed", String(expanded));
  }
  function scale(step) {
    zoom = Math.min(4, Math.max(.5, zoom + step));
    draw();
  }
  for (const id of ["all", "hidden"]) button(id).onclick = () => {
    initial = id === "hidden";
    updateLabels();
  };
  button("expand").onclick = toggleSize;
  host.onkeydown = e => {
    if (e.key === "Escape" && host.classList.contains("expanded")) toggleSize();
  };
  button("fit").onclick = fit;
  button("minus").onclick = () => scale(-.15);
  button("plus").onclick = () => scale(.15);
  board.onwheel = e => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      scale(e.deltaY > 0 ? -.1 : .1);
    }
  };
  board.onpointerdown = e => {
    const hit = e.target.closest(".mesh-place");
    if (e.button || (hit && (hit !== spots[0].el || !writable))) return;
    moved = false;
    drag = { x: e.clientX, y: e.clientY, panX, panY, position: hit && { ...room.Position } };
    (hit || board).setPointerCapture(e.pointerId);
  };
  board.onpointermove = e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    if (drag.position) {
      drag.position.x = Math.round((room.Position?.x ?? 0) + dx / sx);
      drag.position.y = Math.round((room.Position?.y ?? 0) - dy / sy);
    } else {
      panX = drag.panX + dx;
      panY = drag.panY + dy;
    }
    draw();
  };
  board.onpointerup = board.onpointercancel = e => {
    const pos = drag?.position;
    drag = undefined;
    if (moved && pos && e.type === "pointerup") {
      edit(() => Object.assign(room.Position ??= {}, pos));
      current.position = room.Position;
    }
    draw();
  };
  const observer = new ResizeObserver(draw);
  observer.observe(board);
  fit();
  refresh();
  return {
    refresh,
    dest(node) {
      const place = dest(node);
      if (place && place !== current)
        return { key: place.key, name: place.name, open: () => open(place) };
    },
    dispose: () => observer.disconnect(),
  };
}
