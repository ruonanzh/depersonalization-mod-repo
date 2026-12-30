function eventMessage(file, name, location, path, words) {
  return (
    "请修改当前模组的 " +
    file +
    "。\n事件位置：" +
    name +
    " › " +
    location +
    "（" +
    path +
    "）\n\n我的要求：" +
    words
  );
}

// Reuse the current editor's snapshot and the bound Mod's index. Resolve names
// only once per index, never scan the game or the workspace from a card.
let eventNames;
function eventReferences(objects) {
  if (!eventNames || eventNames.project !== project) {
    const lookup = Object.create(null);
    for (const table of ["Item", "Buff", "Trait", "Charator", "Room", "clue", "CommonShop"])
      lookup[table] = Object.create(null);
    const add = (table, key, name) => {
      if (table && key != null) (lookup[table] ??= Object.create(null))[key] = name || key;
    };
    for (const snap of [sheetSnapshot.base, sheetSnapshot.MDJX]) {
      for (const [kind, values] of Object.entries(snap.values)) {
        const t = sheetBook.types[kind];
        if (t && !t.resource) for (const [k, n] of values) add(t.page, k, n);
      }
      for (const [t, list] of Object.entries(snap.eventNames || {}))
        for (const [key, name] of list) add(t, key, name);
    }
    for (const row of project?.rows || [])
      if (!row.table.startsWith("resource:")) add(row.table, row.key, row.name);
    eventNames = { project, lookup };
  }
  const bank = eventNames.lookup;
  const components = (objects || []).flatMap((o) => o.parts || []);
  return {
    ...bank,
    anchors: [...new Set(components.map((c) => c.Key).filter(Boolean))],
    actors: [...new Set(components.map((c) => c.RoleKey).filter(Boolean))],
    rooms: Object.keys(bank.Room),
    clues: Object.keys(bank.clue),
    shops: Object.keys(bank.CommonShop),
  };
}

function eventTaskChoices(records) {
  return (records?.TaskChainConfigs || []).map((t) => ({
    key: t.ChainKey,
    name: t.ChainName?.InputText || t.ChainKey,
    nodes: (t.Nodes || []).map((s) => ({
      key: s.NodeKey,
      name: s.NodeName?.InputText || s.NodeKey,
      desc: s.Description?.InputText,
    })),
  }));
}

async function openStoryFile(file, focus) {
  if (focus && canApply) await query("event_target", { file, focus }).catch(() => {});
  try {
    await request("openFile", { path: file });
  } catch {
    if (focus && canApply) await query("event_target", {}).catch(() => {});
    notice("无法打开文件，请检查文件是否还在当前模组中。");
  }
}

// One linked ModuleForm per room. Reloading the document or the Mod index
// invalidates the result. Never write the module from the event card.
async function eventTasks(file) {
  if (eventNames.document !== doc || eventNames.module !== file) {
    eventNames.document = doc;
    eventNames.module = file;
    eventNames.tasks = read(file)
      .then((result) => {
        const data = parseCompatibleEs3(result.data)?.ModuleRecord?.value;
        return eventTaskChoices(data);
      })
      .catch(() => []);
  }
  return eventNames.tasks;
}
function mountRoomConditions(host, { row, path, name, edit, objects, focusPath }) {
  const check = row.ConfigChecks != null || !("Checks" in row) ? "ConfigChecks" : "Checks";
  const rows = [{ group: "rule", root: path, r: row, title: name, check }];
  mountEventCard(host, {
    component: row,
    focusPath,
    path,
    name,
    rows,
    readRows: () => rows,
    document: model.scene,
    objects,
    edit: (change) => edit(change),
  });
  return host;
}
function mountRoomEvents(host, options) {
  const { component, path, edit } = options;
  const rows = () => roomEventRows(component, path);
  const initial = rows();
  if (!initial.length && !component.EventData) return;
  mountEventCard(host, {
    ...options,
    rows: initial,
    readRows: rows,
    document: model.scene,
    edit(change, tree) {
      edit(change, undefined, tree ? "tree" : "events");
    },
  });
  return host;
}

function mountStorySlot(host, { row, path, title, steps, single, check, edit, focusPath }) {
  const heading = host.parentElement.tagName === "DETAILS" ? (steps ? "剧情步骤" : "剧情条件") : title;
  const focus = focusPath ?? project?.eventFocus?.path;
  const target = focus === path || focus?.startsWith(path + ".");
  if (target) {
    for (let el = host.parentElement; el; el = el.parentElement)
      if (el.tagName === "DETAILS") el.open = true;
    if (project?.eventFocus?.path === focus) delete project.eventFocus;
  }
  mountEventCard(host, {
    name: title, title: heading, path, focusPath: target ? focus : undefined,
    rows: [{ r: row, root: path, title: heading, steps, single, check, group: "story" }],
    edit: edit ?? (change => { change(); sync(); }),
  });
  return host;
}

// A native condition in a sheet can open just the shared parameter dialog.
function openEventParameters(spec, value, apply) {
  const host = document.createElement("div");
  document.body.append(host);
  mountEventCard(host, { rows: [], params: { spec, value, apply } });
}

function mountEventCard(host, options) {
  const preview = options.preview;
  const { name, component, renderTrigger, renderIcon, focusPath, jump, back } = options;
  const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
  const $ = (s) => shadow.querySelector(s),
    $$ = (s) => [...shadow.querySelectorAll(s)];
  const buff = !!options.buff;
  const native = buff || !!options.insert;
  if (native) host.classList.add("buff-flow");
  const previous = host.eventState;
  if (!previous) {
    shadow.innerHTML =
      "<style>" +
      eventStyle + (preview?.style || "") +
      '</style><div id="base"><div id="widget"><div class="etop"></div><div id="body"><div id="flow"></div><div id="quick"></div></div><div id="right"></div></div></div><dialog id="zoom"></dialog><dialog id="pop"><div id="modal"></div></dialog>';
  }
  const zoom = $("#zoom"),
    widget = $("#widget"),
    base = $("#base"),
    dialog = $("#pop");
  const state = (host.eventState ??= {
    pick: options.pick ?? {},
    fold: new Set(),
    opened: options.opened ?? new Set(),
    words: "",
    tasks: [],
  });
  const { pick, fold, opened, tasks } = state;
  const bank = eventReferences(options.objects),
    item = bank.Item;
  const resolve = (path) =>
    path
      .split(/[.\[\]]/)
      .filter(Boolean)
      .reduce((a, k) => a?.[k], options.document || doc);
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const num = (n) => (n.par ? n.par.children.indexOf(n) + 1 : 0);
  const current = (n) => (sel === n ? " selected" : "");
  function speakerOptions(value) {
    const a = [
      ["narr", "旁白"],
      ["hero", "主角"],
      ["trigger", "触发者"],
      ...bank.actors.map((k) => [k, k]),
    ];
    if (value && !a.some(([k]) => k === value)) a.push([value, value]);
    return a;
  }
  function chain(n) {
    const a = [];
    for (; n; n = n.par) a.unshift(n);
    return a;
  }
  function locationText(n) {
    return chain(n)
      .map((m) => (isTalk(m) ? "第 " + num(m) + " 句 · " + m.label : m.label))
      .join(" › ");
  }
  let rows = options.rows,
    sel,
    event,
    fields,
    graph,
    all = state.all ?? false;
  let nodes, meta, slotCheck, type, isTalk, isBox, branchName, isVar, token, taskText;

  const icons = {
    choice: "M12 21v-7Q12 10 5 8V3M2 6l3-3 3 3M12 14Q12 10 19 8V3M16 6l3-3 3 3",
    search: "M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
    close: "M5 5l14 14M19 5 5 19",
  };

  const ic = (k, size = 17) =>
      '<svg width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
      icons[k] +
      '"/></svg>',
    btn = (a, c, cls = "", att = "") =>
      '<button class="' + cls + '" data-act="' + a + '" ' + att + ">" + c + "</button>",
    on = (b) => (b ? " active" : "");
  function tool(a, label, cl = "") {
    if (preview) return "";
    return btn(a, label, "opctl " + cl);
  }
  function target(n, caption, sub = "") {
    return btn(
      "sel:" + n.id,
      esc(caption) + (sub ? "<small>" + esc(sub) + "</small>" : ""),
      "hit" + current(n),
      'data-id="' + n.id + '"',
    );
  }
  function addBar(n) {
    if (preview || !n.stepsPath) return "";
    const place =
      n.kind === "root"
        ? "整个事件"
        : n.kind === "phase"
          ? n.label
          : n.kind === "group"
            ? "顺序组"
            : n.kind === "branch"
              ? "「" + n.label + "」分支"
              : n.label;
    return (
      '<div class="plusrow"><span>' +
      esc(place) +
      (n.kind === "phase" ? "" : "末尾") +
      "</span>" +
      tool("append:" + n.id, "＋ 添加步骤", "dashed") +
      tool("words:" + n.id, "＋ 台词", "subtle") +
      "</div>"
    );
  }
  function checkButton(n, style) {
    if (!slotCheck(n)) return "";
    const replace = n.kind === "root" && n.r.single && n.checks.length;
    return tool("newcheck:" + n.id, replace ? "更换条件" : "＋ 条件", style);
  }
  function checksUI(n) {
    let key = slotCheck(n);
    if (!key && !n.checks.length) return "";
    let list = n.checks || [],
      title =
        n.kind === "root"
          ? event.group === "Tags.Tags" && event.steps !== "Trigger_Opt"
            ? "互动条件"
            : "触发条件"
          : n.kind === "branch" && n.par.kind === "choice"
            ? "回答条件"
            : "判断条件";
    let hint =
      n.kind === "branch" && n.par.kind !== "choice"
        ? "走到这里就执行，后面的分支不会再检查。"
        : n.kind === "test"
          ? "没有条件时按满足处理。"
          : n.kind === "root" && n.r.single ? "请选择一项条件。"
          : "没有附加条件";
    return (
      '<div class="gates"><div class="gatehead"><b>' +
      title +
      "</b><small>" +
      (list.length === 0 ? hint : list.length > 1 ? "需要全部满足" : "") +
      "</small>" +
      checkButton(n, "subtle") +
      "</div>" +
      list
        .map(
          (m) =>
            '<div class="gaterow">' +
            target(m, m.label) +
            (m.task || type(m.raw) === "TaskChainCheck" ? tool("task:" + m.id, "看任务 ↗", "subtle") : "") +
            (m.spec || meta(m.raw) ? tool("checkedit:" + m.id, "编辑", "subtle") : "") +
            (/\]$/.test(m.path) ? tool("removeNow:" + m.id, "删除", "danger") : "") +
            "</div>",
        )
        .join("") +
      "</div>"
    );
  }
  function seqView(n) {
    return (
      checksUI(n) +
      (n.children.length
        ? '<div class="sequence">' + n.children.map((m, i) => roomNode(m, i)).join("") + "</div>"
        : n.kind === "phase"
          ? '<small class="empty">没有额外步骤</small>'
          : "") +
      addBar(n)
    );
  }
  function nodeBar(n, i) {
    let seq = n.par.kind !== "talk",
      group = n.kind === "talk";
    return (
      '<div class="nodebar">' +
      (seq ? '<span class="ordinal">' + (i + 1) + "</span>" : "") +
      target(n, n.label, n.kind === "choice" ? "" : n.detail) +
      (n.kind === "task" && n.task
        ? tool("task:" + n.id, "看任务 ↗", "subtle")
        : "") +
      (group ? tool("newline:" + n.id, "＋ 添加台词", "subtle") : "") +
      (n.kind === "talk" || n.branches.length || n.kind === "group"
        ? btn("toggle:" + n.id, fold.has(n.path) ? "展开" : "收起", "opctl subtle")
        : "") +
      (n.kind !== "talk" && (n.spec || meta(n.raw)) ? tool("params:" + n.id, "参数", "subtle") : "") +
      (n.spec ? "" : tool("context:" + n.id, "更多", "ellipsis")) +
      "</div>"
    );
  }
  function rowLine(n, i) {
    const d = n.raw;
    return (
      '<div class="saying"><div class="linebar"><span class="smallno">' +
      (i + 1) +
      "</span>" +
      target(n, n.label) +
      (d.ShowType === 1 ? "<small>表情</small>" : "") +
      tool("editline:" + n.id, "编辑", "subtle") +
      tool("insertline:" + n.id, "＋ 插入下句", "subtle") +
      tool("afterline:" + n.id, "＋ 句后步骤", "subtle") +
      tool("removeNow:" + n.id, "删除", "danger") +
      "</div>" +
      btn((preview ? "sel:" : "editline:") + n.id, esc(n.detail), "spoken") +
      (n.children.length ? '<div class="afterline"><b>这句的附加步骤</b>' + seqView(n) + "</div>" : "") +
      "</div>"
    );
  }
  function branchViewRoom(n) {
    let a = n.branches,
      b = a.find((m) => m.path === pick[n.path])?.path ?? a[0]?.path,
      variable = isVar(n);
    const which = n.kind === "dice" ? "DiceCheckOption" : type(n.raw);
    const hint = {
      ItemTagConfig: "按使用的物品查看对应步骤。",
      MoveTagConfig: "根据移动检定的结果执行对应步骤。",
      ShowSelectPanelOption: "玩家选择一项，执行对应回答下的步骤。",
      CheckSwitchOption: "从上到下判断，执行第一条满足条件的分支。",
      CheckOption: "根据条件是否满足，执行其中一条。",
      SkillCompareOption: "根据技能对抗的结果，执行成功或失败的步骤。",
      CustomRandomOption: "按权重抽取一条。",
      DiceCheckOption: n.raw.IgnoreGreatResult
        ? "按检定结果执行。这里不区分大成功和大失败。"
        : "按检定结果执行。特殊结果为空时会回退。",
      ShowMsgInfoOption: "玩家点击哪个按钮，就执行对应的步骤。",
    }[which];
    return (
      '<div class="brbox"><div class="brhelp">' +
      ic("choice", 16) +
      "<span>" +
      hint +
      "</span>" +
      (variable ? tool("moreRoute:" + n.id, "＋ 添加" + branchName(n), "purple") : "") +
      "</div>" +
      (all
        ? '<div class="compare-note">以下各条路径仅供对照。</div>'
        : '<div class="routes">' +
          a
            .map((m, i) =>
              btn(
                "pick:" + m.id,
                (n.kind === "choice" ? "<em>" + String.fromCharCode(65 + i) + "</em>" : "") +
                  esc(m.label),
                "route" + on(m.path === b),
                'aria-pressed="' + (m.path === b) + '"',
              ),
            )
            .join("") +
          "</div>") +
      a
        .filter((m) => all || m.path === b)
        .map(
          (m) =>
            '<div class="walk"><div class="lead">' +
            target(
              m,
              (all ? m.label + " · " : "") +
                (m.children.length ? "执行 " + m.children.length + " 步" : "暂时没有步骤"),
            ) +
            (variable
              ? (which === "CheckSwitchOption"
                  ? ""
                  : tool("editRoute:" + m.id, n.kind === "choice" ? "改回答" : "改权重", "subtle")) +
                tool("context:" + m.id, "管理" + branchName(n), "subtle")
              : "") +
            "</div>" +
            iconSlot(m) +
            seqView(m) +
            "</div>",
        )
        .join("") +
      "</div>"
    );
  }
  function roomNode(n, i) {
    if (n.native) return nativeNode(n, i);
    if (isTalk(n)) return rowLine(n, i);
    let closed = fold.has(n.path),
      special = n.branches.length || isVar(n);
    let body = "";
    if (!closed) {
      if (n.kind === "talk")
        body =
          '<div class="turns">' +
          n.children.map(rowLine).join("") +
          (n.children.length ? "" : "<p>这段对白还没有台词。</p>") +
          "</div>";
      else if (special) body = checksUI(n) + branchViewRoom(n);
      else if (n.kind === "group") body = '<div class="ingroup">' + seqView(n) + "</div>";
      else if (n.kind === "task" && n.tasks?.length > 1)
        body = n.tasks
          .slice(1)
          .map(
            (x, i) =>
              '<div class="taskrow">' +
              esc(taskText(x).join(" · ")) +
              tool("task:" + n.id + ":" + (i + 1), "看任务 ↗", "subtle") +
              "</div>",
          )
          .join("");
    }
    return (
      '<section class="story ' + (special ? "split" : "") + '">' + nodeBar(n, i) + body + "</section>"
    );
  }
  function boxView(n) {
    const o = n.raw,
      b = o.DefaultStorage;
    return (
      '<section class="boxintro"><b>储藏箱</b><p>玩家点「' +
      esc(event.title) +
      "」打开储藏箱，自己选择要拿的东西。" +
      (o.ClearCloseEnter ? "取空后，这个选项会消失。" : "取空后仍可打开。") +
      "</p></section>" +
      checksUI(n) +
      n.children
        .map(
          (m, i) =>
            '<div class="phase"><div class="lead"><span class="ordinal">' +
            (i + 1) +
            "</span>" +
            target(m, i === 1 ? "打开储藏箱" : m.label) +
            "</div>" +
            (i === 1
              ? '<div class="treasure">' +
                (b.Items || []).map((v) => "<div>" + esc(item[v] || v) + "</div>").join("") +
                (b.Golds || []).map((g) => "<div>" + esc(token(g)) + " × " + g.Num + "</div>").join("") +
                tool("stock:" + m.id, "编辑箱内物品", "subtle") +
                "</div>"
              : seqView(m)) +
            "</div>",
        )
        .join("")
    );
  }
  function modal(t, body, wide = false) {
    $("#modal").innerHTML =
      '<div class="mh"><h2>' +
      esc(t) +
      '</h2><div class="spacer"></div>' +
      btn("close", ic("close"), "square", 'aria-label="关闭"') +
      '</div><div class="mb">' +
      body +
      "</div>";
    dialog.className = wide ? "wide" : "";
    if (!dialog.open) dialog.showModal();
    $(".mb").scrollTop = 0;
  }

  function commitEdit(change, path, tree = false) {
    if (!writable) return;
    dialog.close();
    const next = path || event?.node.path;
    if (tree && path) host.dataset.eventPath = path;
    options.edit(change, tree, next);
    if (!host.isConnected || tree || buff) return;
    rows = options.readRows?.() || rows;
    rebuild(next, true);
  }
  function rebuild(path, reveal) {
    if (options.taskChoices) tasks.splice(0, tasks.length, ...options.taskChoices());
    graph = eventModel(rows, bank, tasks);
    ({ nodes, meta, slotCheck, type, isTalk, isBox, branchName, isVar, token, taskText } = graph);
    if (!preview) fields = eventFields({
      $,
      modal,
      dialog,
      esc,
      ic,
      btn,
      tool,
      num,
      bank,
      tasks,
      speakerOptions,
      resolve,
      commitEdit,
      locationText,
      model: graph,
      role: options.role,
      assembly: component?.__type || options.document?.Room?.value?.__type || doc.Data.value.__type || doc.Data.__type,
    });
    if (options.params) {
      const { spec, value, apply } = options.params;
      base.remove();
      dialog.onclose = () => host.remove();
      fields.editParams(spec, value, next => {
        dialog.close();
        if (writable) apply(next);
      });
      return;
    }
    for (const n of nodes)
      if (n.fields)
        for (const el of n.fields) {
          el.slot = "pos" + n.id;
          if (el.parentElement !== host) host.append(el);
        }
    const current = rows[state.row];
    sel = (current && current.root === path ? current.node : eventFocus(nodes, path)) ||
      current?.node || rows[0]?.node;
    event = sel?.r;
    if (reveal && sel) showPath(sel);
    render();
    if (reveal) seeSel();
  }
  function showPath(n) {
    for (const a of chain(n)) {
      fold.delete(a.path);
      if (a.kind === "branch") pick[a.par.path] = a.path;
    }
  }
  function seeSel() {
    requestAnimationFrame(() => {
      if (host.isConnected && sel)
        $('[data-id="' + sel.id + '"]')?.scrollIntoView({ block: zoom.open ? "center" : "nearest" });
    });
  }
  function nativeControls(n) {
    if (!n.fields?.length) return "";
    const open = opened.has(n.path);
    const label = n.scenario
      ? "管理顺序"
      : { root: "事件设置", cond: "编辑条件", branch: "编辑分支" }[n.kind] || "编辑效果";
    return (
      '<div class="direct">' +
      btn(
        "fields:" + n.id,
        open ? "收起" : label,
        "field-link" + on(open),
        'aria-expanded="' + open + '"',
      ) +
      (open ? '<div class="slotbox"><slot name="pos' + n.id + '"></slot></div>' : "") +
      "</div>"
    );
  }
  function nativeNode(n, i) {
    const condition = n.kind === "cond";
    const managed = n.native.group || (n.kind !== "root" && n.kind !== "branch" && n.raw?.__type);
    const canFold = n.kind !== "root" && (n.children.length || n.checks.length || n.branches.length);
    const scenarios =
      n.scenario === "check"
        ? tool("scenario:" + n.id, n.raw.Check ? "更换条件" : "＋ 添加条件", "subtle") +
          (n.raw.Check
            ? tool("params:" + n.checks[0].id, "编辑条件", "subtle") +
              tool("clearcheck:" + n.id, "删除", "danger")
            : "")
        : "";
    const head =
      '<div class="nodebar">' +
      (condition || i == null || n.par.native?.random || n.par.single ? "" : '<span class="ordinal">' + (i + 1) + "</span>") +
      target(n, n.label, n.detail) +
      scenarios +
      (n.spec ? tool("params:" + n.id, condition ? "编辑条件" : n.native.group ? "编辑设置" : "编辑效果", "subtle") : "") +
      (canFold ? tool("toggle:" + n.id, fold.has(n.path) ? "展开" : "收起", "subtle") : "") +
      (managed ? tool("context:" + n.id, "更多", "ellipsis") : "") +
      nativeControls(n) +
      "</div>";
    return (
      '<section class="story">' +
      head +
      (canFold && fold.has(n.path) ? "" : n.scenario === "check" && n.checks.length
        ? '<div class="gates">' + target(n.checks[0], n.checks[0].label) + "</div>"
        : n.scenario === "steps"
          ? seqView(n)
          : nativeBody(n)) +
      "</section>"
    );
  }
  function nativeBody(n) {
    const { addCheck, addGroup, addEffect, ordered, random } = n.native;
    const checks = n.checks.length || addCheck
      ? '<div class="gates"><div class="gatehead"><b>' +
        (addCheck?.title || (addCheck?.only ? "不免疫的伤害" : n.kind === "root" && addEffect ? "触发条件" : "判断条件")) +
        "</b>" +
        (addCheck ? tool("buffCheck:" + n.id, addCheck.single && n.checks.length ? "更换条件" : "＋ 添加条件", "subtle") : "") +
        "</div>" +
        n.checks.map((c) => nativeNode(c)).join("") +
        "</div>"
      : "";
    const b = n.branches.find(m => m.path === pick[n.path]) || n.branches[0];
    const fork = n.branches.length
      ? ordered || (n.branches.length === 1 && !addGroup)
        ? '<div class="brbox">' + (ordered ? '<div class="brhelp">' + (n.native.orderHint || "按以下顺序分别执行") + '</div>' : "") +
          n.branches.map(m => '<div class="walk">' + nativeNode(m) + "</div>").join("") + "</div>"
        : '<div class="brbox"><div class="brhelp">' +
        ic("choice") +
        (addGroup ? addGroup.hint || "任一组通过即可" : "按结果走一条分支") + '</div><div class="routes">' +
        n.branches.map((m) => btn("pick:" + m.id, esc(m.label), "route" + on(m === b))).join("") +
        "</div>" +
        n.branches
          .filter((m) => all || m === b)
          .map((m) => '<div class="walk">' + nativeNode(m) + "</div>")
          .join("") +
        "</div>"
      : "";
    return (
      checks +
      fork +
      (addGroup ? tool("buffGroup:" + n.id, addGroup.label || "＋ 添加条件组") : "") +
      (addEffect && !n.single ? '<div class="gatehead"><b>' +
        (random ? "从以下效果中随机选一项" : "按顺序执行") + "</b></div>" : "") +
      (n.children.length
        ? '<div class="' + (random ? "alternatives" : "sequence") + '">' +
          n.children.map(nativeNode).join("") + "</div>"
        : "") +
      (addEffect ? tool("buffEffect:" + n.id, n.single && n.children.length ? "更换效果" :
        random ? "＋ 添加候选效果" : "＋ 添加效果", "subtle") : "")
    );
  }
  function top() {
    if (preview) {
      $(".etop").innerHTML = '<div class="tiny">' +
        (nodes.some(n => n.branches.length) ? btn("all", all ? "只看一个分支" : "对照分支", "link") : "") +
        (nodes.some(n => n.branches.length || n.kind === "talk" || n.kind === "group") ?
          btn("unfold", "全部展开", "link") + btn("collapse", "收起步骤", "link") : "") + "</div>";
      return;
    }
    const title = native
      ? "事件流程"
      : event?.steps === "Trigger_Opt"
        ? "自动事件"
        : event?.group === "rule"
          ? "生效条件"
          : event?.group === "door"
            ? "通行事件"
            : event?.group === "area"
              ? "区域事件"
              : options.title || "互动与事件";
    const data = component?.EventData;
    $(".etop").innerHTML =
      '<div class="ht"><b>' +
      esc(title) +
      '</b><span class="spacer"></span>' +
      (back ? btn("back", "返回定位点", "link") : "") +
      btn("zoom", zoom.open ? "收回原处 ×" : "放大查看 ⤢", "enlarge") +
      "</div>" +
      (rows.length > 1
        ? '<select aria-label="' + (options.title ? "当前事件" : "当前互动") + '">' +
          rows
            .map(
              (r) =>
                '<option value="' +
                r.id +
                '" ' +
                (r === event ? "selected" : "") +
                ">" +
                (r.id + 1) +
                " · " +
                esc(r.title) +
                "</option>",
            )
            .join("") +
          "</select>"
        : "") +
      '<div class="tiny">' +
      (data && writable
        ? (data.Tags ? btn("plus", "＋ 新增选项", "newopt") : "") + btn("trigger", "＋ 触发事件", "link")
        : "") +
      (event && (!options.title || event.node.children.length || event.node.branches.length)
        ? btn("all", all ? "只看一个分支" : "对照分支", "link") +
          btn("unfold", "全部展开", "link") +
          btn("collapse", "收起步骤", "link")
        : "") +
      "</div>";
    const select = $(".etop select");
    if (select)
      select.onchange = () => {
        event = rows[+select.value];
        sel = event.node;
        options.onRow?.(event.id);
        render();
        $("#flow").scrollTop = 0;
      };
  }
  function choose(n) {
    sel = n;
    $$(".selected").forEach((el) => el.classList.remove("selected"));
    $('[data-id="' + n.id + '"]')?.classList.add("selected");
    inspector();
  }
  function inspector() {
    if (!sel) {
      $("#right").replaceChildren();
      $("#quick").replaceChildren();
      return;
    }
    state.path = sel.path;
    state.row = event.id;
    const where = locationText(sel);
    if (preview) return preview.select({path: sel.path, label: sel.label, location: where});
    $("#quick").innerHTML =
      "<span>" + esc(sel.label) + "</span>" + btn("ask", "让 Agent 修改", "primary");
    const actions = [];
    if (sel.native && sel.fields?.length)
      actions.push(tool("fields:" + sel.id, opened.has(sel.path) ? "收起设置" : "编辑设置"));
    if (sel.stepsPath)
      actions.push(tool("append:" + sel.id, "＋ 添加步骤"), tool("words:" + sel.id, "＋ 台词"));
    if (slotCheck(sel)) actions.push(checkButton(sel));
    if (sel.kind === "talk") actions.push(tool("newline:" + sel.id, "＋ 添加台词"));
    else if (isTalk(sel)) actions.push(tool("editline:" + sel.id, "编辑台词"));
    else if (sel.spec || meta(sel.raw))
      actions.push(tool("params:" + sel.id, sel.kind === "cond" ? "编辑条件" : "编辑参数"));
    if (sel.task || type(sel.raw) === "TaskChainCheck")
      actions.push(
        tool(
          "task:" + sel.id,
          "看任务 ↗",
        ),
      );
    if (jump)
      for (const [k, v] of Object.entries(sel.raw || {})) {
        if (!k.startsWith("Target") || !v) continue;
        const key = v.TargetNodeKey || v.TargetNpcKey;
        if (key && typeof key === "string")
          actions.push(tool("jump:" + k, "查看「" + esc(key) + "」 ↗"));
      }
    $("#right").innerHTML =
      '<div class="selection"><small>当前选择</small><h3>' +
      esc(sel.label) +
      "</h3><p>" +
      esc(where) +
      '</p><div class="row">' +
      actions.join("") +
      '</div></div><div class="agent"><h3>让 Agent 修改</h3><textarea id="ask" aria-label="我的要求" placeholder="说说你想怎么改这段事件"></textarea>' +
      btn("send", "发送到聊天", "primary") +
      '<p role="status"></p></div>';
    $("#ask").value = state.words;
    $("#ask").oninput = (e) => (state.words = e.target.value);
  }
  async function send() {
    const status = $(".agent [role=status]"),
      message = state.words.trim();
    if (!message) {
      $("#ask").focus();
      return;
    }
    if (changed || busy) {
      status.textContent = "请先保存，再发送修改要求。";
      return;
    }
    const button = $("[data-act=send]");
    button.disabled = true;
    try {
      await request("sendPrompt", {
        text: eventMessage(
          document.querySelector("#filename").dataset.modPath,
          name,
          locationText(sel),
          sel === event.node && options.title ? sel.stepsPath || sel.path : sel.path,
          message,
        ),
      });
      state.words = "";
      $("#ask").value = "";
      status.textContent = "已发送到当前模组的聊天。";
    } catch {
      status.textContent = "发送失败，请检查当前模组是否已绑定聊天。";
    } finally {
      button.disabled = false;
    }
  }

  function render() {
    top();
    const root = event?.node;
    const flow = $("#flow"),
      scroll = flow.scrollTop;
    if (!buff) host.replaceChildren();
    if (!buff && event?.path) host.dataset.eventPath = event.root;
    if (!root) {
      flow.innerHTML = "<small>这里还没有事件。</small>";
      inspector();
      return;
    }
    const tag = event.group === "Tags.Tags" && event.steps !== "Trigger_Opt",
      trigger = event.group === "Triggers";
    const head =
      target(root, event.title) +
      (tag ? tool("settings", "互动设置", "subtle") : "") +
      (event.relation ? tool("relation:new", "＋ 添加关系分支", "subtle") +
        (event.list ? tool("relation:edit", "分支设置", "subtle") + tool("relation:delete", "删除分支", "danger") : "") : "") +
      (event.path ? tool("context:" + root.id, "更多", "ellipsis") : "");
    flow.innerHTML =
      '<div class="roomflow">' +
      (native
        ? nativeNode(root)
        : (options.title && event.title === options.title && !zoom.open
            ? "" : '<div class="evname">' + head + "</div>") +
          (tag && root.detail ? "<p>" + esc(root.detail) + "</p>" : "") +
          (tag && root.raw.IsCloseEnter ? "<small>由剧情调用，玩家不能直接点击。</small>" : "") +
          (event.group === "inspect" ? "<small>玩家查看这里时执行。删空后不再显示查看入口。</small>" : "") +
          (trigger ? '<slot name="trigger"></slot>' : "") +
          iconSlot(root) +
          (event.steps === "Dialogs"
            ? "<p>循环对白按段配置。每一段可以有自己的台词和条件。</p>"
            : event.steps && (root.stepsPath || isBox(root))
              ? '<div class="seqtitle">按顺序执行 · 遇到分支只走其中一条</div>'
              : "") +
          (isBox(root) && root.raw.DefaultStorage
            ? boxView(root)
            : root.branches.length
              ? checksUI(root) + branchViewRoom(root)
              : seqView(root))) +
      "</div>";
    if (trigger && renderTrigger) {
      const slot = document.createElement("div");
      slot.slot = "trigger";
      host.append(slot);
      renderTrigger(slot, root.raw);
    }
    if (renderIcon)
      for (const el of $$("slot[data-icon]")) {
        const n = nodes[+el.dataset.icon];
        const slot = document.createElement("div");
        slot.slot = el.name;
        host.append(slot);
        renderIcon(slot, n.raw, n.path);
      }
    flow.scrollTop = scroll;
    inspector();
  }
  function iconSlot(n) {
    return renderIcon && n.raw?.Button_IconTip
      ? '<slot data-icon="' + n.id + '" name="icon' + n.id + '"></slot>'
      : "";
  }
  function expand(open) {
    if (open === zoom.open) return;
    if (open) {
      zoom.append(widget);
      zoom.showModal();
    } else {
      zoom.close();
      base.append(widget);
    }
    top();
    seeSel();
  }
  function interaction(add) {
    const original = add ? null : event.r;
    const { inputBox, wordsBox, askForm, helpFor, val, need, localText } = fields;
    askForm(
      add ? "新增互动选项" : "互动设置",
      inputBox("optionName", "操作名称", original?.Localization_ButtonName?.InputText ?? "") +
        wordsBox("optionText", "操作说明", original?.Localization_ButtonDes?.InputText ?? ""),
      add ? "添加选项" : "保存设置",
      () => {
        if (add && !need("optionName")) return;
        const text = val("optionName"),
          desc = val("optionText");
        if (add) {
          const tags = component.EventData.Tags;
          commitEdit(
            () => {
              (tags.Tags ??= []).push({
                TipTitle: text,
                Tag: 14,
                Config: {
                  __type: newGameType("GamePlayTag.TouchTriggerConfig", component.__type),
                  IsCloseEnter: false,
                  TagChecks: [],
                  Opts: [],
                  NeedItems: { Type: 7, Ids: [] },
                  Localization_ButtonName: localText(text),
                  Localization_ButtonDes: localText(desc || null),
                  Button_IconTip: { ReferenceType: 1016, Key: null },
                  IsDouble: true,
                },
              });
            },
            options.path + ".EventData.Tags.Tags[" + (tags.Tags?.length || 0) + "].Config",
            true,
          );
        } else
          commitEdit(() => {
            if (text !== (original.Localization_ButtonName?.InputText || ""))
              (original.Localization_ButtonName ??= localText(null)).InputText = text || null;
            if (desc !== (original.Localization_ButtonDes?.InputText || ""))
              (original.Localization_ButtonDes ??= localText(null)).InputText = desc || null;
          }, event.root);
      },
    );
    helpFor("optionName", "玩家点击这个互动时看到的按钮名称，例如「打开箱子」。");
    helpFor("optionText", "解释这个选项会做什么。留空时不显示说明。");
  }
  function addTrigger() {
    fields.askForm("添加触发事件", "<p>先添加事件，再选择触发时机和步骤。</p>", "添加事件", () =>
      commitEdit(
        () => {
          (component.EventData.Triggers ??= []).push({
            Type: 0,
            Distance: 1,
            IsContinued: false,
            TriggerInterval: 0,
            ConfigChecks: [],
            ConfigFuncs: [],
          });
        },
        options.path + ".EventData.Triggers[" + (component.EventData.Triggers?.length || 0) + "]",
        true,
      ),
    );
  }
  function showTask(n, i) {
    const use = n.tasks?.[i] || n.task || n.raw;
    const chain = use.ChainKey || use.TaskChainKey, node = use.NodeKey || n.raw.TaskNodeKey;
    state.destination = { chain, node };
    const task = tasks.find(t => t.key === chain);
    const description = task
      ? "<p>" +
        esc(task.name) +
        "</p>" +
        task.nodes.map((s) => "<h3>" + (s.key === node ? "当前阶段 · " : "") + esc(s.name) + "</h3><p>" + esc(s.desc) + "</p>").join("")
      : "<p>未找到对应的任务。请核对当前模组的任务链。</p>";
    modal("任务链", description + (state.moduleFile || options.openTask ? btn("module", "编辑任务文件 ↗", "primary") : ""));
  }
  function action(act) {
    if (options.taskChoices) tasks.splice(0, tasks.length, ...options.taskChoices());
    const [cmd, arg] = act.split(":"),
      n = nodes[Number(arg)];
    switch (cmd) {
      case "back":
        expand(false);
        return back();
      case "zoom":
        return expand(!zoom.open);
      case "ask":
        expand(true);
        return $("#ask").focus();
      case "send":
        return send();
      case "close":
        return dialog.close();
      case "accept":
        return fields.accept();
      case "relation":
        return options.relationForm(event, arg, { $, fields, bank, commitEdit });
      case "make":
        return fields.entryForm(arg);
      case "sel":
        return choose(n);
      case "fields":
        opened.has(n.path) ? opened.delete(n.path) : opened.add(n.path);
        sel = n;
        break;
      case "all":
        state.all = all = !all;
        break;
      case "unfold":
        fold.clear();
        break;
      case "collapse":
        for (const m of nodes) if (m.kind !== "root") fold.add(m.path);
        break;
      case "toggle":
        fold.has(n.path) ? fold.delete(n.path) : fold.add(n.path);
        break;
      case "pick":
        sel = n;
        pick[n.par.path] = n.path;
        break;
      case "buffGroup":
      case "buffEffect":
      case "buffCheck": {
        const slot = cmd === "buffCheck" ? n.native.addCheck :
          cmd === "buffGroup" ? n.native.addGroup : n.native.addEffect;
        const append = (value) => {
          const dest = n.path + (slot.key && slot.owner === n.raw ? "." + slot.key : "");
          const list = slot.key ? slot.owner[slot.key] : slot.owner;
          const path = slot.single ? dest : dest + "[" + (list?.length || 0) + "]";
          const insert = n.battle ? battleInsert : options.insert || buffInsert;
          commitEdit(() => insert(slot, value), path);
        };
        if (cmd === "buffGroup") return append(slot.type ? fields.fresh(slot.type, [], true) : slot.label ? {} : []);
        return fields.chooseBuff(cmd === "buffCheck" ? 0 : 1, append, slot.only,
          n.kind === "root", event.node.raw?.EBuffTrigger, n.battle);
      }
      case "jump": {
        const t = sel.raw[arg];
        expand(false);
        return jump(t.TargetNodeKey || t.TargetNpcKey, t.TargetNpcKey ? "npc" : undefined);
      }
      case "task":
        return showTask(n, +(act.split(":")[2] || 0));
      case "module":
        dialog.close();
        expand(false);
        if (options.openTask) return options.openTask(state.destination.chain, state.destination.node);
        return openStoryFile(state.moduleFile, state.destination);
      case "settings":
        return interaction(false);
      case "plus":
        return interaction(true);
      case "trigger":
        return addTrigger();
      case "scenario":
        return fields.chooseType(
          0,
          (c) => commitEdit(() => (n.raw.Check = c), n.path + ".Check"),
          locationText(n),
        );
      case "clearcheck":
        if (n.native?.removeWithCheck) return fields.deleteOrMove(n, 0);
        return fields.askForm("删除条件", "<p>删除这项剧情条件？</p>", "确认删除", () =>
          commitEdit(() => (n.raw.Check = null), n.path),
        );
      case "newcheck":
        return fields.conditionDirectory(n);
      case "afterline":
      case "before":
      case "after":
      case "append":
        return fields.stepDirectory(n, cmd);
      case "words":
        return fields.talkStep((row) => fields.addTo(n, row));
      case "newline":
      case "insertline":
      case "editline":
        return fields.editTalk(n, cmd);
      case "stock":
        return fields.stockForm(n);
      case "moreRoute":
      case "editRoute":
        return fields.routeForm(n, cmd === "moreRoute");
      case "params":
      case "checkedit":
        return fields.parametersOf(n);
      case "context":
        return fields.deleteOrMove(n, "menu");
      case "removeNow":
      case "up":
      case "down":
        return fields.deleteOrMove(n, cmd === "up" ? -1 : cmd === "down" ? 1 : 0);
      default:
        return;
    }
    render();
  }
  if (state.click) shadow.removeEventListener("click", state.click);
  state.click = (e) => {
    const control = e.target.closest("[data-act]");
    if (control && control.getRootNode() === shadow) action(control.dataset.act);
  };
  shadow.addEventListener("click", state.click);
  zoom.oncancel = (e) => {
    e.preventDefault();
    expand(false);
  };
  rebuild(focusPath || previous?.path, !!focusPath);
  host.revealEvent = path => {
    rebuild(path, true);
    if (!preview) expand(true);
  };
  if (preview) return;
  host.selectAnswer = option => {
    const answer = nodes.find(n => n.r === event && n.kind === "branch" && n.raw === option);
    if (!answer) return;
    sel = answer;
    showPath(sel);
    render();
    seeSel();
  };
  if (buff && options.enlarged) expand(true);
  if (focusPath && sel !== event?.node && focusPath.startsWith(options.path + ".")) {
    requestAnimationFrame(() => {
      if (host.isConnected) expand(true);
    });
  }
  if (!previous && !options.taskChoices && rows.length && (!buff || nodes.some((n) => n.scenario))) {
    const file = document.querySelector("#filename").dataset.modPath || "";
    const owner = file.match(/GameModules\/([^/]+)\/Room\//i)?.[1];
    const modules = project?.rows.filter((r) => r.table === "Module") || [];
    const module = owner
      ? modules.find((m) => m.file.replaceAll("\\", "/").includes("/" + owner + "/ModuleForm.txt"))
      : modules.length === 1
        ? modules[0]
        : null;
    if (module) {
      state.moduleFile = module.file;
      eventTasks(module.file).then((entries) => {
        if (!host.isConnected) return;
        tasks.push(...entries);
        if (
          tasks.length &&
          !dialog.open &&
          nodes.some((n) => n.task || type(n.raw) === "TaskChainCheck")
        )
          rebuild(state.path, false);
      });
    }
  }
}
