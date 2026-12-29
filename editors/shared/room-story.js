// Flat room sheets and the scene inspector both edit the original components.
function roomEventSource(type, group, parts) {
  if (!/^(Explore|Battle)RoomConfig(,|$)/.test(type) || !["交互点", "人物"].includes(group)) return;
  return parts.find(c => c.__type?.startsWith("MOD_Data_Npc,")) ||
    parts.find(c => c.EventData || /^MOD_Data_(Door|Node|MultipleAreaNode)(,|$)/.test(c.__type));
}

function roomStoryNodes(root) {
  const nodes = [];
  function walk(node, trail) {
    if (!node) return;
    const parts = node.components ?? [];
    for (const [i, c] of parts.entries()) {
      if (!c || !(c.EventData || c.BranchDatas || c.OptionsDatas ||
        /^MOD_Data_(Door|Npc|Node|MultipleAreaNode|MapNode|TransferMapNode)(,|$)/.test(c.__type))) continue;
      const name = c.NodeName?.InputText || c.Localization_OverrideName?.InputText ||
        c.SelfKey || c.RoleKey || c.Key || node.name || "节点 " + (nodes.length + 1);
      nodes.push({ name, c, parts, path: trail + ".components[" + i + "]" });
    }
    for (const [i, child] of (node.children ?? []).entries())
      walk(child, trail + ".children[" + i + "]");
  }
  walk(root, "Design.value");
  return nodes;
}

function roomStoryLines(lines, nodes) {
  // Retain standalone text and node labels. Dialogue in an event has one editor.
  const owned = [];
  for (const { c, path } of nodes)
    for (const r of [...roomEventRows(c, path), ...roomExtraRows(c, path)])
      if (r.steps) owned.push(r.root + (r.group === "Tags.Tags" ? "." : "." + r.steps + "["));
  return lines.filter(line => !owned.some(prefix => line.location.startsWith(prefix)));
}

function editMapEvent(point, view, change) {
  const link = view.EnterRoomOpt;
  const route = link && mapRoute(point, visitSheetRows, true);
  const roomKey = link?.RoomKey, spawn = link?.TargetNodeKey;
  change();
  // Reuse the same setter as the destination selector, only for the
  // unambiguous pair already recognized by mapRoute.
  if (!route) return;
  const changed = [route.entry, route.action].find(step => step && step.RoomKey !== roomKey);
  if (changed) link.RoomKey = changed.RoomKey;
  if (spawn && route.entry?.Target_Node && route.entry.Target_Node.TargetNodeKey !== spawn)
    link.TargetNodeKey = route.entry.Target_Node.TargetNodeKey;
}

function roomExtraRows(c, path) {
  const rows = [];
  function row(suffix, r, title, steps, check) {
    rows.push({ root: path + suffix, r, title, steps, check, group: steps ? "room" : "rule" });
  }
  if (Array.isArray(c.AlertChecks))
    row("", c, "触发警戒的条件", undefined, "AlertChecks");
  for (const [i, item] of (c.InsertOpt?.CheckOptions ?? []).entries())
    row(".InsertOpt.CheckOptions[" + i + "]", item, "拦截通行的分支 " + (i + 1), "Options", "Checks");
  const fight = c.OverrideFight;
  if (fight) {
    for (const [steps, name] of [
      ["ConfigBeforeBattleOpts", "进入战斗前"], ["ConfigBeforeBattleStartOpts", "战斗开始前"],
      ["ConfigAfterBattleOpts", "战斗结束后"], ["ConfigSuc_Opt", "战斗胜利"],
      ["ConfigFail_Opt", "战斗失败"], ["ConfigEscape_Opt", "逃离战斗"],
    ])
      if (Array.isArray(fight[steps])) row(".OverrideFight", fight, name, steps);
  }
  const relation = c.EventData?.RelationEvent;
  if (relation?.Opts?.length) row(".EventData.RelationEvent", relation, "人物关系事件", "Opts");
  for (const [i, item] of (relation?.CommonSkillOverrideNodes ?? []).entries())
    if (Array.isArray(item.Opts)) row(".EventData.RelationEvent.CommonSkillOverrideNodes[" + i + "]",
      item, "通用技能事件 " + (i + 1), "Opts");
  return rows;
}

function roomStoryTrigger(parent, tr, edit, field) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", "触发时机");
  select.disabled = !writable;
  if (!(tr.Type in roomTriggerNames)) select.add(new Option("保留原设置", tr.Type));
  for (const [key, name] of Object.entries(roomTriggerNames)) select.add(new Option(name, key));
  select.value = tr.Type;
  select.onchange = () => edit(() => (tr.Type = Number(select.value)), undefined, "tree");
  parent.append(select);
  if ([4, 8].includes(tr.Type))
    field("触发距离", tr, "Distance", {
      min: 0, help: tr.Type === 8
        ? "按可走路线计算。玩家到这里的路程小于或等于这个数时触发。"
        : "按可走路线计算。玩家到这里的路程大于这个数时触发。",
    });
  field("持续触发", tr, "IsContinued", { update: "panel" });
  if (tr.IsContinued) field("触发间隔（秒）", tr, "TriggerInterval", { min: 0 });
  return select;
}

let roomStory;
function roomStoryForm(form) {
  const view = doc.Data.value;
  if (roomStory?.view !== view) {
    const nodes = roomStoryNodes(model.scene.Design?.value);
    roomStory = { view, nodes, lines: roomStoryLines(view.Lines, nodes) };
  }
  const destination = project?.eventFocus?.path;
  if (destination) {
    const page = (list, key, index) => {
      if (list && index >= 0)
        listPages.set(list, { offset: Math.floor(index / perPage(key)), q: "" });
    };
    const i = view.Nodes.findIndex(n => destination.startsWith(n.location + "."));
    page(view.Nodes, "Nodes", i);
    const part = destination.match(/\.(MapLevelData|ExtraDesList|OptionsDatas|AudioTriggers|TriggerDatas)\[(\d+)\]/);
    if (part) {
      const list = destination.split(part[0])[0].split(/[.\[\]]/).filter(Boolean)
        .reduce((o, k) => o?.[k], model.scene)?.[part[1]];
      page(list, part[1], Number(part[2]));
    }
  }
  const lines = view.Lines;
  view.Lines = roomStory.lines;
  try { return form(); }
  finally { view.Lines = lines; }
}

function mountRoomStory() {
  const nav = main.querySelector("nav.jump");
  if (!nav) return;
  const { view, nodes } = roomStory, room = model.scene.Room.value;
  const destination = project?.eventFocus?.path;
  let focus, section;
  function panel() {
    if (section) return section;
    const title = "节点与事件";
    section = document.createElement("details");
    section.className = "chapter";
    const summary = document.createElement("summary");
    summary.textContent = title;
    section.append(summary);
    main.append(section);
    const link = document.createElement("button");
    link.textContent = title;
    link.onclick = () => { section.open = true; section.scrollIntoView(); };
    nav.append(link);
    return section;
  }
  function entry(parent, key, visit) {
    for (const el of parent.querySelectorAll('[data-path="' + key + '[]"]'))
      visit(el, Number(el.parentElement.dataset.index));
  }
  function card(parent, title, path, draw) {
    const target = document.createElement("details");
    target.className = "room-story";
    target.dataset.eventRoot = path;
    const summary = document.createElement("summary");
    summary.textContent = title;
    const host = document.createElement("div");
    target.append(summary, host);
    parent.append(target);
    target.ontoggle = () => {
      if (target.open && !host.shadowRoot) draw(host, target === focus ? destination : undefined);
    };
    if (destination?.startsWith(path + ".") || destination?.startsWith(path + "[")) {
      if (!focus || path.length > focus.dataset.eventRoot.length) focus = target;
    }
  }
  function rows(parent, title, path, entries, apply) {
    card(parent, title, path, (host, focusPath) => mountEventCard(host, {
      name: title, title: "事件流程", path, focusPath, objects: nodes, document: model.scene, rows: entries,
      edit(change) {
        if (apply) apply(change);
        else change();
        sync();
      },
    }));
  }
  function rule(parent, title, root, r, check) {
    rows(parent, title, root + "." + check, [{ title, root, r, check, group: "rule" }]);
  }
  function events(parent, { c, path, name }) {
    const existing = roomEventRows(c, path);
    if (existing.length || (c.EventData && !c.OptionsDatas))
      card(parent, name + " · 互动与事件", path, (host, focusPath) => {
        function edit(change, _, update) {
          change();
          sync();
          if (update === "tree" || update === "panel") {
            if (host.eventState && host.dataset.eventPath) host.eventState.path = host.dataset.eventPath;
            draw();
          }
        }
        function renderTrigger(target, trigger) {
          const select = roomStoryTrigger(target, trigger, edit, (name, row, key, opts) => {
            if (!(key in row)) return;
            const label = document.createElement("label");
            label.textContent = name;
            const input = document.createElement("input");
            input.type = typeof row[key] === "boolean" ? "checkbox" : "number";
            input.disabled = !writable;
            input.checked = !!row[key];
            input.value = row[key];
            input.onchange = () => edit(() => {
              row[key] = input.type === "checkbox" ? input.checked : Number(input.value);
            }, undefined, opts.update);
            label.append(input);
            const hint = document.createElement("small");
            hint.textContent = opts.help || sceneFieldHelp[name];
            target.append(label, hint);
          });
          select.after(sceneFieldHelp.触发时机);
        }
        function draw() {
          mountRoomEvents(host, { component: c, path, name, objects: nodes, room, edit, renderTrigger, focusPath });
        }
        draw();
      });
    const extras = roomExtraRows(c, path);
    if (extras.length) {
      const target = extras.find(r => destination?.startsWith(r.root + "." + (r.steps || r.check))) ?? extras[0];
      rows(parent, name + (c.OverrideFight ? " · 战斗与关系事件" : " · 通行分支"),
        target.root + "." + (target.steps || target.check), extras);
    }
  }
  const byPath = new Map(nodes.map(n => [n.path, n]));
  entry(main, "Nodes", (el, i) => {
    const node = view.Nodes[i], source = byPath.get(node.location);
    if (!source) return;
    const { c, name, path } = source;
    rule(el, "显示地点的条件", path, c, "DisplayChecks");
    rule(el, "进入地点的条件", path, c, "TriggerChecks");
    entry(el, "Nodes[].ExtraDesList", (field, j) =>
      rule(field, "显示这段提示的条件", path + ".ExtraDesList[" + j + "]", c.ExtraDesList[j], "Checks"));
    entry(el, "Nodes[].OptionsDatas", (field, j) => {
      const root = path + ".OptionsDatas[" + j + "]";
      rows(field, name + " · 地点事件 " + (j + 1), root,
        [{ title: "地点事件", root, r: c.OptionsDatas[j], check: "Checks", steps: "Options", group: "map" }],
        change => editMapEvent(c, node, change));
    });
    events(el, source);
  });
  for (const [key, title, list] of [
    ["MapLevelData", "显示这段阶段说明的条件", room.MapLevelData],
    ["Auido.AudioTriggers", "切换背景音乐的条件", room.Auido?.AudioTriggers],
    ["ResTrigger.TriggerDatas", "切换房间画面的条件", room.ResTrigger?.TriggerDatas],
    ["MapBgTrigger.TriggerDatas", "切换地图背景的条件", room.MapBgTrigger?.TriggerDatas],
  ]) entry(main, key, (field, i) =>
    rule(field, title, "Room.value." + key + "[" + i + "]", list[i], key === "MapLevelData" ? "Checks" : "ConfigChecks"));
  const owners = new Set(view.Nodes.map(n => n.location));
  for (const node of nodes) {
    if (owners.has(node.path)) continue;
    const { c, path } = node;
    for (const [i, r] of (c.BranchDatas ?? []).entries())
      rule(panel(), "分支 " + r.Index + " 的切换条件", path + ".BranchDatas[" + i + "]", r, "Checks");
    if (c.EventData || roomEventRows(c, path).length) events(panel(), node);
  }
  if (focus) {
    delete project.eventFocus;
    sheetPanel.reveal(focus);
    focus.scrollIntoView({ block: "center" });
  }
}
