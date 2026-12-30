// Full-project view over saved files. All editing stays in the source editors.
function openStoryFlow() {
  const container = document.createElement("dialog");
  container.setAttribute("aria-label", "剧情流程");
  container.style.cssText =
    "padding:0;margin:0;border:0;width:100vw;height:100dvh;max-width:none;max-height:none;overflow:hidden;border-radius:0";
  const host = document.createElement("div");
  container.append(host);
  document.body.append(container);
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = storyMarkup;
  const $ = (s) => ui.querySelector(s),
    $$ = (s) => [...ui.querySelectorAll(s)];
  const ic = (name, size = 17) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#i${name}"/></svg>`;
  $$("[data-icon]").forEach(
    (t) => (t.outerHTML = ic(t.dataset.icon, t.parentElement.className === "wordmark" ? 28 : 17)),
  );
  const labels = {
    room: ["房间", "MapPin"],
    event: ["事件", "MessageSquareText"],
    step: ["步骤", "Route"],
    item: ["物品", "Box"],
    record: ["剧情记录", "Bookmark"],
    end: ["结局", "Flag"],
    task: ["任务阶段", "BookOpen"],
    choice: ["选择", "Split"],
    test: ["检定", "GitFork"],
    condition: ["条件", "KeyRound"],
    move: ["移动", "User"],
    payment: ["金钱", "Coins"],
  };
  const stage = $("#stage"),
    world = $("#world"),
    view = $(".workspace"),
    modal = $("#modal");
  const file = document.querySelector("#filename").dataset.modPath;
  const past = [],
    future = [];
  let graph, data, scopes, selected, anchor, scope, depth, direction, active, layout, visibleEdges, tab, timer;
  let x = 0,
    y = 0,
    z = 1,
    compact;
  const entry = (id) => graph.byId.get(id);
  const format = (n) => [n.module, n.room, n.branch != null ? "分支 " + n.branch : null].filter(Boolean).join(" · ");
  const chip = (n) =>
    `<span class="symbol ${n.type}" ${n.item != null ? 'data-item="' + esc(n.item) + '"' : ""}>${ic(labels[n.type][1], 20)}</span>`;
  function images() {
    for (const el of $$("[data-item]:not([data-preview])")) {
      const id = Number(el.dataset.item);
      const local = project?.first?.("Item", id);
      const src =
        local?.icon ||
        (!local &&
          ["base", "MDJX"]
            .map((source) => ({ source, id, table: "Item" }))
            .find((ref) => sheetSnapshot[ref.source].eventNames?.Item?.some(([key]) => key === id)));
      if (!src) continue;
      el.dataset.preview = JSON.stringify(src);
      sheetArt.preload(el);
    }
  }
  const row = (n, title, sub) =>
    `<button class="rel" data-pick="${esc(n.id)}">${chip(n)}<span><b>${esc(title)}</b><small>${esc(sub || "")}</small></span>${ic("ChevronRight", 14)}</button>`;
  function toast(message) {
    clearTimeout(timer);
    $("#toast").hidden = false;
    $("#toast").textContent = message;
    timer = setTimeout(() => ($("#toast").hidden = true), 3000);
  }
  function dialog(title, body) {
    modal.innerHTML =
      `<div class="dialog-head"><h2>${esc(title)}</h2><button id="cancel" aria-label="关闭">${ic("X")}</button></div>` +
      body;
    $("#cancel").onclick = () => modal.close();
    modal.showModal();
  }
  function history() {
    $("#back").disabled = !past.length;
    $("#forward").disabled = !future.length;
  }
  function position() {
    return { scope, selected, anchor, direction, depth, path: active?.path, x, y, z, compact, term: $("#find").value };
  }
  function remember() {
    if (!selected) return;
    past.push(position());
    future.length = 0;
    history();
  }
  function back(from, to) {
    if (!from.length) return;
    to.push(position());
    const old = from.pop();
    ({ scope, selected, anchor, direction, depth, x, y, z, compact } = old);
    $("#find").value = old.term;
    draw(false);
    inspect(old.path);
    history();
  }

  function makeScopes() {
    scopes = new Map();
    const list = $("#scope");
    list.replaceChildren();
    const rooms = graph.nodes.filter((n) => n.type === "room");
    const chains = new Map(),
      files = new Map();
    for (const n of graph.nodes) {
      if (n.task && !n.index) chains.set(n.id, n);
      if (n.main && !n.room && !files.has(n.file)) files.set(n.file, n);
    }
    const options = (title, entries, name) => {
      if (!entries.length) return;
      const group = document.createElement("optgroup");
      group.label = title;
      for (const n of entries) {
        scopes.set(n.id, n);
        group.append(new Option(name(n), n.id));
      }
      list.append(group);
    };
    if (rooms.length) list.append(new Option("全部房间 · " + rooms.length, ""));
    options("任务链", [...chains.values()], (n) => n.chainName + " · " + n.module);
    options("房间", rooms, (n) => (n.start ? "起点 · " : "") + n.title + " · " + n.module);
    options("其他文件", [...files.values()], (n) => (n.module || n.sub) + " · " + n.file.split("/").pop());
    const current =
      rooms.find((n) => n.file === file) ||
      [...chains.values()].find((n) => n.file === file) ||
      rooms.find((n) => n.start) ||
      scopes.values().next().value;
    return current;
  }
  function scopeOf(n) {
    if (!n) return;
    return [...scopes.values()].find((a) =>
      n.task ? a.file === n.file && a.chain === n.chain : !a.task && a.file === n.file,
    );
  }
  function setScope(n, focus = n) {
    scope = n;
    direction = "all";
    anchor = null;
    depth = 0;
    compact = focus !== n || (!n?.task && n?.main) ? false : undefined;
    selected = focus || graph.nodes.find((k) => k.type === "room" && k.start) || graph.nodes[0];
    $("#find").value = "";
    $("#entries").scrollTop = 0;
    draw();
    inspect();
  }
  async function loadFlow() {
    const btn = $("#update");
    btn.disabled = true;
    $("#empty").textContent = graph ? "正在刷新…" : "正在读取当前模组的剧情…";
    $("#empty").hidden = false;
    $("#scope").disabled = true;
    view.inert = true;
    try {
      const raw = await query("get_story_flow");
      if (!container.open) return;
      const next = storyGraph(raw, eventReferences());
      if (!container.open) return;
      const focus = storyRefreshFocus(next.byId, selected, anchor, active?.path);
      graph = next;
      data = raw;
      const start = makeScopes();
      past.length = future.length = 0;
      history();
      const summary = $("#summary"),
        bad = data.unreadable.length;
      summary.classList.toggle("warn", bad > 0);
      summary.textContent = bad
        ? bad + " 处未读取，查看详情"
        : data.events.length + " 个事件和条件 · " + data.chains.length + " 条任务链";
      summary.onclick = () =>
        bad
          ? dialog(
              "未读取的内容",
              '<section class="dialog-body"><pre>' + esc(data.unreadable.join("\n")) + "</pre></section>",
            )
          : help();
      $("#scope").disabled = !start;
      if (!graph.nodes.length) {
        selected = null;
        $("#nodes").replaceChildren();
        $("#lines").replaceChildren();
        $("#entries").replaceChildren();
        $("#heading").replaceChildren();
        $("#content").replaceChildren();
        $("#cover").replaceChildren();
        layout = null;
        $("#panelFooter").hidden = $("#trace").hidden = $("#traceEnd").hidden = $("#foldSteps").hidden = true;
        $("#empty").textContent = bad
          ? "部分文件未读取。请检查文件后刷新流程。"
          : "当前模组还没有房间、任务阶段或剧情事件。";
        return;
      }
      $("#panelFooter").hidden = $("#empty").hidden = true;
      if (!focus) setScope(start);
      else if (anchor && !focus.anchor) setScope(scopeOf(focus.selected), focus.selected);
      else {
        selected = focus.selected;
        if (scope) scope = scopes.get(scope.id) ?? scopeOf(focus.anchor ?? selected);
        anchor = focus.anchor;
        draw(false);
        if (!onScreen(selected)) center(selected);
        inspect(focus.path);
        toast("已从保存的文件刷新流程。");
      }
    } catch (err) {
      console.error(err);
      if (graph) {
        $("#empty").hidden = true;
        toast("刷新失败，仍显示上次读取的内容。");
      } else $("#empty").textContent = "无法读取当前模组。请检查文件后点击刷新流程。";
    } finally {
      btn.disabled = false;
      view.inert = false;
      $("#scope").disabled = !scopes?.size;
    }
  }
  function nav() {
    const term = $("#find").value.trim().toLowerCase();
    if (!layout) return;
    const nodes = term
      ? graph.nodes.filter((n) =>
          [n.title, n.sub, n.route, n.chainName, n.room, n.module, n.e?.owner, n.e?.title, n.file]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
      : [...layout.keys()].map(entry);
    const parts = [];
    function part(label, icon, items) {
      if (!items.length) return;
      parts.push(
        `<details open><summary>${ic(icon, 16)}<strong>${label}</strong><small>${items.length}</small>${ic("ChevronRight", 14)}</summary>` +
          items
            .map((n) => {
              const label = n.type === "step" ? route(n) || n.e.title : n.title;
              const desc = term ? [n.chainName || n.room || n.e?.owner, n.title].filter(Boolean).join(" · ") : label;
              return `<button data-pick="${esc(n.id)}" title="${esc([format(n), n.sub, n.title].filter(Boolean).join(" · "))}">${n.task ? "<em>" + String(n.index + 1).padStart(2, "0") + "</em>" : '<span class="dot ' + n.type + '"></span>'}<span>${esc(desc)}</span></button>`;
            })
            .join("") +
          "</details>",
      );
    }
    part(
      "任务阶段",
      "BookOpen",
      nodes.filter((n) => n.task),
    );
    part(
      "房间",
      "MapPin",
      nodes.filter((n) => n.type === "room"),
    );
    part(
      "互动与触发",
      "Zap",
      nodes.filter((n) => n.main),
    );
    part(
      "选择与检定",
      "GitFork",
      nodes.filter((n) => ["test", "choice", "payment"].includes(n.type)),
    );
    part(
      "操作与条件",
      "Bookmark",
      nodes.filter((n) => ["step", "condition", "move", "item", "record"].includes(n.type)),
    );
    part(
      "结局",
      "Flag",
      nodes.filter((n) => n.type === "end"),
    );
    $("#entries").innerHTML =
      parts.join("") || '<p class="empty">没有找到匹配项。<button id="clear">清空搜索</button></p>';
    if ($("#clear"))
      $("#clear").onclick = () => {
        $("#find").value = "";
        nav();
      };
    mark();
  }
  function mark() {
    for (const el of $$("[data-pick]")) el.setAttribute("aria-pressed", String(el.dataset.pick === selected?.id));
    for (const el of $$(".line"))
      el.classList.toggle("hot", el.dataset.from === selected?.id || el.dataset.to === selected?.id);
    for (const el of $$("[data-mode]")) el.setAttribute("aria-pressed", el.dataset.mode === direction);
  }
  function choose(n) {
    if (!n) return;
    remember();
    drawers();
    if (view.classList.contains("full")) fullscreen();
    if (!layout.has(n.id)) setScope(scopeOf(n), n);
    else {
      selected = n;
      mark();
      inspect();
    }
    if (!onScreen(n)) center(n);
    if (innerWidth <= 840) drawers("right");
  }
  function trace(dir, n = selected, limit) {
    if (!n) return;
    remember();
    drawers();
    if (dir === "all") {
      const target =
        (scope && !storyScope(graph, scope).has(n.id)) || (!scope && n.type !== "room") ? scopeOf(n) : scope;
      return setScope(target, n);
    }
    direction = dir;
    anchor = n;
    depth = limit ?? (graph.walk(n.id, dir).size > 70 ? 2 : 0);
    const old = selected;
    selected = n;
    draw();
    if (old !== selected) inspect();
  }

  function connector(edge, i, side) {
    const a = layout.get(edge.from),
      b = layout.get(edge.to);
    const left = a.x,
      right = b.x,
      start = a.y + a.h,
      end = b.y - 2;
    const mid = start + 21;
    let path = `M${left} ${start} V${mid} H${right} V${end}`;
    if (end - start > 50 || end < start) {
      const lane = left + right < 0 ? -side : side;
      path = `M${left} ${start} V${mid} H${lane} V${end - 13} H${right} V${end}`;
    }
    return `<g class="line ${edge.kind}" data-from="${esc(edge.from)}" data-to="${esc(edge.to)}" data-edge="${i}"><title>${esc(edge.text)}</title><path d="${path}" marker-end="url(#arrow-${edge.kind})"/><path class="hitline" d="${path}"/></g>`;
  }
  function draw(reset = true) {
    const tr = $("#trace");
    tr.hidden = !anchor;
    if (anchor) {
      tr.innerHTML = `<span>${direction === "in" ? "追溯" : "从"} <b>${esc(anchor.title)}</b> ${direction === "in" ? "的来源" : "出发"}</span><select id="depth" aria-label="展开范围"><option value="0">全部层级</option><option value="1">直接关联</option><option value="2">向外两层</option></select><button title="返回关系图" data-mode="all">${ic("X", 15)}</button>`;
      $("#depth").value = depth;
      $("#depth").onchange = (e) => trace(direction, anchor, Number(e.target.value));
    }
    const { list, edges, canFold, folded } = storyView(graph, scope, anchor, direction, depth, compact);
    visibleEdges = edges;
    $("#foldSteps").hidden = !canFold;
    $("#foldSteps").textContent = folded ? "展开关联事件的步骤" : "只看主要关系";
    $("#foldSteps").onclick = () => {
      remember();
      compact = !folded;
      if (compact) selected = scope;
      draw();
      inspect();
      drawers();
    };
    layout = storyLayout(list, visibleEdges, stage.clientWidth);
    const side = Math.max(0, ...[...layout.values()].map((p) => Math.abs(p.x))) + 120;
    $("#lines").innerHTML =
      "<defs>" +
      ["run", "related", "dep"]
        .map(
          (t) =>
            `<marker id="arrow-${t}" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="arrow ${t}" d="M0 0L8 4L0 8L2 4Z"/></marker>`,
        )
        .join("") +
      "</defs>" +
      visibleEdges.map((edge, i) => connector(edge, i, side)).join("");
    $("#nodes").innerHTML = list
      .map((n) => {
        const p = layout.get(n.id);
        let sub = n.sub || labels[n.type][0],
          title = n.title || sub;
        if (folded && scope.task && n.e) {
          sub = n.room || n.e.owner;
          title = route(n) || n.e.title;
        } else if (n.type === "record" && title.startsWith(sub + " · ")) title = title.slice(sub.length + 3);
        else if (n.type === "payment") sub = route(n) || sub;
        else if (n.type === "step" && n.e) title = route(n) || n.e.title;
        return `<button class="node ${n.type} ${n === anchor ? "anchored" : ""}" data-pick="${esc(n.id)}" style="left:${p.x - p.w / 2}px;top:${p.y}px;width:${p.w}px;height:${p.h}px" title="${esc([format(n), sub, title].filter(Boolean).join(" · "))}">${chip(n)}<span class="words"><small>${esc(sub)}</small><strong>${esc(title)}</strong></span></button>`;
      })
      .join("");
    $("#scope").value = scope?.id || "";
    const caption = scope?.chainName || scope?.title || "全部房间";
    $("#cover").innerHTML =
      `<div><strong>${esc(caption)}</strong><small>${list.length} 个节点 · ${visibleEdges.length} 条关系</small></div>`;
    const ends = list.filter((n) => n.type === "end" || n.task?.IsEndpoint);
    const end = $("#traceEnd");
    end.hidden = !!anchor || !ends.length;
    end.innerHTML = ic("GitMerge", 16) + (scope?.task ? "从最后阶段反向追溯" : "从结局反向追溯");
    end.onclick = () => {
      if (ends.length === 1) trace("in", ends[0]);
      else
        dialog(
          "选择追溯起点",
          '<div class="dialog-body">' +
            ends
              .map(
                (n) =>
                  `<button class="rel" data-end="${esc(n.id)}">${chip(n)}${esc(n.e?.title || n.chainName)} · ${esc(n.title)}</button>`,
              )
              .join("") +
            "</div>",
        );
    };
    nav();
    images();
    if (reset) fit(false);
    else move();
  }
  function move() {
    world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    $("#scale").textContent = Math.round(z * 100) + "%";
    stage.style.backgroundPosition = x + "px " + y + "px";
  }
  function fit(full = true) {
    if (!layout?.size) return;
    const items = [...layout.values()],
      w = stage.clientWidth,
      h = stage.clientHeight,
      top = anchor ? 69 : 22;
    const l = Math.min(...items.map((p) => p.x - p.w / 2)),
      r = Math.max(...items.map((p) => p.x + p.w / 2));
    const b = Math.max(...items.map((p) => p.y + p.h));
    const natural = Math.min(1.08, (w - 44) / (r - l));
    z = full
      ? Math.min(natural, (h - 68 - top) / b)
      : Math.max(0.81, Math.min(natural, items.length > 18 ? 1 : (h - 68 - top) / b));
    z = Math.max(0.01, z);
    x = (w - (r + l) * z) / 2;
    y = top + Math.max(0, (h - 68 - top - b * z) / 2);
    const p = layout.get(selected?.id);
    if (!full && p) {
      if (p.y * z + y > h - 150) y = Math.max(h - 68 - b * z, h / 2 - (p.y + 35) * z);
      if (!onScreen(selected)) x = w / 2 - p.x * z;
    }
    move();
  }
  function onScreen(n) {
    const p = layout.get(n?.id);
    return (
      p &&
      z > 0.6 &&
      x + (p.x - 104) * z > 0 &&
      x + (p.x + 104) * z < stage.clientWidth &&
      y + p.y * z > (anchor ? 52 : 0) &&
      y + (p.y + 70) * z < stage.clientHeight - 48
    );
  }
  function center(n) {
    const p = layout?.get(n?.id);
    if (!p) return;
    z = 1;
    x = stage.clientWidth / 2 - p.x;
    y = stage.clientHeight / 2 - p.y - 35;
    move();
  }
  function zoom(factor, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
    const next = Math.max(0.03, Math.min(2.5, z * factor));
    x = cx - ((cx - x) * next) / z;
    y = cy - ((cy - y) * next) / z;
    z = next;
    move();
  }
  let drag,
    blocked = false;
  stage.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest("#graphBottom,#trace")) return;
    blocked = false;
    drag = { x, y, s: e.clientX, t: e.clientY };
  };
  stage.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.s,
      dy = e.clientY - drag.t;
    if (!blocked && Math.hypot(dx, dy) < 4) return;
    stage.setPointerCapture(e.pointerId);
    blocked = true;
    stage.classList.add("drag");
    x = drag.x + dx;
    y = drag.y + dy;
    move();
  };
  stage.onpointerup = stage.onpointercancel = () => {
    drag = null;
    stage.classList.remove("drag");
    setTimeout(() => (blocked = false), 0);
  };
  stage.addEventListener(
    "wheel",
    (e) => {
      if (e.target.closest("select")) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top);
      else {
        x -= e.shiftKey ? e.deltaY : e.deltaX;
        y -= e.shiftKey ? 0 : e.deltaY;
        move();
      }
    },
    { passive: false },
  );
  function drawers(side) {
    view.classList.toggle("left-open", side === "left");
    view.classList.toggle("right-open", side === "right");
    $("#shade").hidden = !side;
  }
  function fullscreen() {
    view.classList.remove("expanded");
    syncDetail();
    const large = view.classList.toggle("full");
    $("#widen").innerHTML = ic(large ? "Minimize2" : "Maximize2");
    $("#widen").title = large ? "还原布局" : "展开画布";
  }
  function syncDetail() {
    const wider = view.classList.contains("expanded"),
      btn = $("#big");
    if (!btn) return;
    btn.title = wider ? "还原详情" : "放大详情";
    btn.setAttribute("aria-label", btn.title);
    btn.innerHTML = ic(wider ? "Minimize2" : "Maximize2", 16);
  }

  function route(n) {
    return n.route?.split(" › ").slice(-2).join(" › ") || "";
  }
  function selectedStep() {
    return (selected?.e && graph.nodes.find((n) => n.e === selected.e && n.path === active?.path)) || selected;
  }
  function links(n, dir, title) {
    const links = graph.adjacent(n.id, dir);
    if (!links.length) return "";
    return (
      `<div class="sectionHead"><h3>${title} · ${links.length}</h3></div>` +
      links
        .map(({ node: m, text }) =>
          row(
            m,
            m.type === "step" ? route(m) || m.e.title : m.title,
            [m.room || m.chainName, m.e?.owner, text].filter(Boolean).join(" · "),
          ),
        )
        .join("")
    );
  }
  function setActive(o) {
    active = o;
    $("#target").innerHTML =
      `<small>当前选择</small><button id="selected" title="${esc(o.location)}">${esc(o.label)}${ic("LocateFixed", 14)}</button>`;
    $("#selected").onclick = () => {
      if (tab === "relations" && !selected.aggregate) openSection("info");
      if (selected.e) $("#card").revealEvent(active.path);
      else center(selected);
    };
    $$(".node.matched").forEach((el) => el.classList.remove("matched"));
    if (selected.e) {
      const found = graph.nodes.find((n) => n.e === selected.e && n.path === o.path);
      if (found && found !== selected) {
        const el = $$("#nodes .node").find((el) => el.dataset.pick === found.id);
        el?.classList.add("matched");
      }
    }
  }
  function inspect(path) {
    const n = selected,
      e = n.e;
    active = null;
    const label = e?.row.group === "Triggers" ? "触发事件" : labels[n.type][0];
    const context = [n.chainName || n.e?.owner, n.e?.title !== n.title ? n.e?.title : ""].filter(Boolean).join(" › ");
    $("#heading").innerHTML = `<div class="pathline"><span>${label}</span>
      ${n.room ? '<button id="picture" title="预览房间">' + ic("MapPin", 14) + esc(n.room) + (n.branch != null ? " · 分支 " + n.branch : "") + "</button>" : esc(n.module || n.sub || "")}
      <div class="spacer"></div><button class="iconbtn" id="big"></button>
      <button class="iconbtn" id="dockClose" aria-label="关闭详情">${ic("X")}</button></div>
      <div class="headline">${chip(n)}<div><h2>${esc(n.title)}</h2><small>${esc(context || n.sub || "")}</small></div></div>
      <div id="tabs">${n.aggregate ? "" : `<button data-tab="info">${e ? "事件步骤" : n.task ? "阶段详情" : "房间详情"}</button>`}
      <button data-tab="relations">前因后果</button>
      ${n.aggregate ? "" : `<button id="sourceFile" title="${esc(n.file)}">打开源文件 ${ic("ArrowUpRight", 14)}</button>`}</div>`;
    syncDetail();
    $("#big").onclick = () => {
      view.classList.toggle("expanded");
      syncDetail();
    };
    $("#dockClose").onclick = () => drawers();
    if ($("#sourceFile")) $("#sourceFile").onclick = openFile;
    if ($("#picture")) $("#picture").onclick = picture;
    $("#panelFooter").hidden = !!n.aggregate;
    if (!e) setActive({ path: n.path, label: n.title, location: n.title });
    openSection(n.aggregate ? "relations" : "info", path);
  }
  function openSection(name, path) {
    const n = selected,
      e = n.e,
      body = $("#content");
    tab = name;
    $("#panelScroll").scrollTop = 0;
    $$("[data-tab]").forEach((el) => el.setAttribute("aria-pressed", el.dataset.tab === tab));
    const controls = `<div class="pair"><button data-mode="in">${ic("GitMerge", 16)}反向追溯</button><button data-mode="out">${ic("GitFork", 16)}后续影响</button></div>`;
    if (tab === "relations") {
      const at = selectedStep();
      body.innerHTML =
        (n.aggregate ? '<p class="desc">这里汇总了多处来源。选择具体的事件后，就能让 Agent 修改那一步。</p>' : "") +
        controls +
        (at !== n ? '<p class="desc">' + esc(at.title) + "</p>" : "") +
        (links(at, "in", "直接来源") + links(at, "out", "后续关联") || '<p class="hint">没有找到其他直接关联。</p>');
    } else if (e) {
      const steps = graph.nodes.filter((k) => k.e === e);
      const jumps = steps.some((k) => k.type === "payment")
        ? steps.filter((k) => k.type === "payment")
        : steps.filter((k) => k.type === "step" || k.type === "condition");
      body.innerHTML =
        (jumps.length
          ? '<div class="jumpLine"><button class="smallbtn" data-jump="">事件开头</button>' +
            jumps
              .map(
                (k) =>
                  `<button class="smallbtn" title="${esc(k.sub || k.title)}" data-jump="${esc(k.path)}">${esc((route(k) ? route(k) + " · " : "") + k.title)}</button>`,
              )
              .join("") +
            "</div>"
          : "") + '<div id="card"></div>';
      const card = $("#card");
      mountEventCard(card, {
        rows: [{ ...e.row }],
        focusPath: path || active?.path || n.path,
        preview: { select: setActive, style: storyCardStyle },
        taskChoices: () =>
          eventTaskChoices({ TaskChainConfigs: data.chains.filter((c) => c.module === e.module).map((c) => c.chain) }),
      });
      for (const el of $$("[data-jump]"))
        el.onclick = () => {
          card.revealEvent(el.dataset.jump || e.row.root);
          if (!el.dataset.jump) $("#panelScroll").scrollTop = 0;
        };
    } else if (n.task) {
      const guide = n.task.GuideRooms?.map((g) => g.Localization_Tip?.InputText || g.RoomKey).filter(Boolean);
      body.innerHTML =
        `<div class="stageFlag">${ic("BookOpen", 16)}${esc(n.chainName)} · ${esc(n.sub)}</div>
        <p class="desc">${esc(n.task.Description?.InputText || "这个阶段没有额外说明。")}</p>` +
        (guide?.length ? `<p class="hint">任务引导 · ${esc(guide.join(" / "))}</p>` : "") +
        controls +
        links(n, "in", "如何到达这个阶段") +
        links(n, "out", "哪些地方会检查或推进这个阶段");
    } else {
      const events = graph.nodes.filter((k) => k.main && k.file === n.file);
      body.innerHTML =
        `<div class="pair"><button id="viewRoom">${ic("MapPin", 15)}房间预览</button><button id="showRoom">查看房间流程</button></div>
        <div class="sectionHead"><h3>房间内的事件 · ${events.length}</h3></div>` +
        events
          .map((k) => row(k, k.title, [k.sub, k.branch != null ? "分支 " + k.branch : ""].filter(Boolean).join(" · ")))
          .join("");
      $("#viewRoom").onclick = picture;
      $("#showRoom").onclick = () => {
        remember();
        drawers();
        setScope(n);
      };
    }
    images();
  }
  async function picture() {
    const n = selected;
    const branches = [
      ...new Set([
        ...(data.rooms.find((r) => r.file === n.file)?.branches || []),
        ...data.events.filter((e) => e.file === n.file && e.branch != null).map((e) => e.branch),
      ]),
    ];
    if (!branches.length) branches.push(0);
    const name = n.room;
    dialog(
      name + " · 房间预览",
      `<section class="dialog-body"><select id="branch" aria-label="房间分支" ${branches.length === 1 ? "hidden" : ""}>
      ${branches.map((v) => '<option value="' + v + '">分支 ' + v + "</option>").join("")}</select><div id="art"></div></section>`,
    );
    const select = $("#branch"),
      content = $("#art");
    select.value = n.branch ?? branches[0];
    async function show() {
      const branch = +select.value;
      content.textContent = "正在读取房间画面…";
      const result = await query("get_story_picture", { file: n.file, branch }).catch(() => null);
      if (!modal.open || !content.isConnected || +select.value !== branch) return;
      if (!result?.data) {
        content.textContent = "没有可用的房间画面。可以打开源文件查看。";
        return;
      }
      const image = new Image();
      image.alt = name;
      image.src = "data:image/png;base64," + result.data;
      content.replaceChildren(image);
    }
    select.onchange = show;
    show();
  }
  function openFile() {
    const n = selected;
    const target = storyTarget(n, active?.path);
    container.close();
    if (n.file !== file) return openStoryFile(n.file, target);
    if (n.type === "room") return;
    if (main.openStoryTarget) main.openStoryTarget(target);
    else {
      project.eventFocus = target;
      render();
    }
  }
  function ask() {
    if (!active?.path || selected.aggregate) return;
    const n = selected,
      step = active;
    const context = [format(n), n.e?.owner || n.chainName].filter(Boolean).join(" · ");
    dialog(
      "让 Agent 修改",
      `<div class="dialog-body compose"><div class="request-target"><small>${esc(context)}</small>
      <strong>${esc(step.location)}</strong></div><label for="wish">你想怎么改？</label>
      <textarea id="wish" rows="4" placeholder="说说你想修改的内容"></textarea>
      <details><summary>预览完整消息</summary><pre id="outgoing"></pre></details><div id="feedback" role="status"></div></div>
      <div class="dialog-actions"><button id="discard">取消</button><button class="primary" id="send">${ic("Send")}发送到聊天</button></div>`,
    );
    const input = $("#wish"),
      send = $("#send"),
      status = $("#feedback"),
      out = $("#outgoing");
    $("#discard").onclick = () => modal.close();
    input.oninput = () => {
      send.disabled = !input.value.trim();
      out.textContent = eventMessage(
        n.file,
        context,
        step.location,
        storyTarget(n, step.path).path || step.path,
        input.value.trim(),
      );
    };
    input.oninput();
    input.focus();
    send.onclick = async () => {
      if (changed || busy) {
        status.textContent = "请先保存，再发送修改要求。";
        return;
      }
      send.disabled = true;
      try {
        await request("sendPrompt", { text: out.textContent });
        if (send.isConnected) modal.close();
        toast("已发送到当前模组的聊天。");
      } catch {
        status.textContent = "发送失败，请检查当前模组是否已绑定聊天。";
        send.disabled = false;
      }
    };
  }
  function help() {
    dialog(
      "怎么看剧情流程？",
      `<section class="dialog-body guide">
      <h3>从房间、任务或某一步开始</h3><p>上方切换任务链和房间。搜索会查找整个模组。点击事件中的一句对白或一个步骤，就能让 Agent 修改选中的位置。</p>
      <div class="keyrow"><i></i>实线 · 事件执行的操作，或玩家选择的分支。</div>
      <div class="keyrow"><i class="dep"></i>虚线 · 需要检查的条件。满足条件后还可能需要其他操作。</div>
      <div class="keyrow"><i class="related"></i>点线 · 关联的房间、事件或阶段，不代表会自动触发。</div>
      <h3>追溯来源，查看后续影响</h3><p>点击节点，再选“反向追溯”或“后续影响”。遇到房间时会停在这个房间，点它可继续追查。复杂关系可以切换层数。图中仅展示从已保存的配置里找到的关联，实际走法取决于玩家选择和存档。</p>
      <h3>浏览和刷新</h3><p>拖动平移，按住 Ctrl 滚动鼠标滚轮缩放。按 0 查看全图，按 / 搜索。保存修改后点“刷新流程”，可重新读取所有文件。</p></section>`,
    );
  }

  $("#exit").onclick = () => container.close();
  $("#update").onclick = loadFlow;
  $("#menu").onclick = () => drawers("left");
  $("#shade").onclick = () => drawers();
  $("#ask").onclick = ask;
  $("#legend").onclick = $("#help").onclick = help;
  $("#scope").onchange = (e) => {
    remember();
    drawers();
    setScope(scopes.get(e.target.value));
  };
  $("#find").oninput = nav;
  $("#find").onkeydown = (e) => {
    if (e.key === "Enter") $("#entries [data-pick]")?.click();
  };
  $("#back").onclick = () => back(past, future);
  $("#forward").onclick = () => back(future, past);
  $("#widen").onclick = fullscreen;
  $("#plus").onclick = () => zoom(1.18);
  $("#minus").onclick = () => zoom(1 / 1.18);
  $("#scale").onclick = $("#center").onclick = () => center(selected);
  $("#fit").onclick = () => fit();
  ui.addEventListener("click", (e) => {
    if (!graph || blocked) return;
    const el = e.target.closest("button,[data-edge]");
    if (!el) return;
    const d = el.dataset;
    if (d.pick) choose(entry(d.pick));
    else if (d.mode) {
      trace(d.mode, d.mode === "all" ? selected : selectedStep());
    } else if (d.end) {
      modal.close();
      trace("in", entry(d.end));
    } else if (d.tab) openSection(d.tab);
    else if (d.edge) toast(visibleEdges[d.edge].text);
  });
  ui.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (modal.open) return;
    if (e.key === "Escape") {
      if (view.matches(".left-open,.right-open")) drawers();
      else if (view.classList.contains("full")) fullscreen();
      else if (view.classList.contains("expanded")) $("#big").click();
      else if (anchor) trace("all");
      else return;
      e.preventDefault();
      return;
    }
    if (e.target.closest("input,select,textarea")) return;
    if (e.key === "/") {
      e.preventDefault();
      if (innerWidth < 1180) drawers("left");
      $("#find").focus();
    }
    if (e.key === "0") fit();
  });
  const observer = new ResizeObserver(() => fit(false));
  observer.observe(stage);
  container.onclose = () => {
    observer.disconnect();
    clearTimeout(timer);
    container.remove();
  };
  container.showModal();
  $("#panelFooter").hidden = $("#traceEnd").hidden = true;
  history();
  loadFlow();
}
if (typeof document !== "undefined" && document.querySelector("#story-flow")) {
  document.querySelector("#story-flow").onclick = () => {
    if (changed || busy) return notice("请先保存当前修改，再查看剧情流程。");
    openStoryFlow();
  };
}
