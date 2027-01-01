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
      if (r.steps) owned.push(r.skill ? r.root.slice(0, r.root.lastIndexOf(".")) + "." :
        r.root + (r.group === "Tags.Tags" || r.group === "inspect" ? "." : "." + r.steps + "["));
  return lines.filter(line => !owned.some(prefix => line.location.startsWith(prefix)));
}

function editMapEvent(point, change) {
  const route = mapDestination(point);
  const roomKey = route?.link.RoomKey, spawn = route?.entry?.Target_Node?.TargetNodeKey;
  change();
  // Reuse the same setter as the destination selector, only for the
  // unambiguous pair already recognized by mapRoute.
  if (!route) return;
  const changed = [route.entry, route.action].find(step => step && step.RoomKey !== roomKey);
  if (changed) route.link.RoomKey = changed.RoomKey;
  if (route.entry?.Target_Node && route.entry.Target_Node.TargetNodeKey !== spawn)
    route.link.TargetNodeKey = route.entry.Target_Node.TargetNodeKey;
}

function roomExtraRows(c, path, skills = {}, states) {
  const rows = [];
  function row(suffix, r, title, steps, check, config) {
    rows.push({ root: path + suffix, r, title, steps, check, group: steps ? "room" : "rule", ...config });
  }
  if (Array.isArray(c.AlertChecks))
    row("", c, "触发警戒的条件", undefined, "AlertChecks");
  const fight = c.OverrideFight;
  if (fight) {
    for (const [steps, name] of [
      ["ConfigBeforeBattleOpts", "进入战斗前"], ["ConfigBeforeBattleStartOpts", "战斗开始前"],
      ["ConfigAfterBattleOpts", "战斗结束后"], ["ConfigSuc_Opt", "战斗胜利"],
      ["ConfigFail_Opt", "战斗失败"], ["ConfigEscape_Opt", "逃离战斗"],
    ])
      if (Array.isArray(fight[steps])) row(".OverrideFight", fight, name, steps);
  }
  const person = c.EventData && (c.BindNpc || c.__type?.startsWith("MOD_Data_Npc,"));
  const relation = c.EventData?.RelationEvent ?? (person ? { Opts: [] } : null);
  if (!relation) return rows;
  const base = ".EventData.RelationEvent", names = list =>
    list?.map(id => (states ?? eventCatalog.enums.ERelationState).find(s => s[0] === id)?.[1] ?? id).join("、") || "未选择";
  const skill = item => skills[item.RelationId] || "关系技能 " + item.RelationId;
  if (relation.Opts?.length || person)
    row(base, relation, "人物关系事件 · 获得信赖", "Opts", undefined, { relation });
  for (const [i, item] of (relation.RelationNodes ?? []).entries()) {
    const root = base + ".RelationNodes[" + i + "]", name = names(item.TriggerStates);
    const branch = { relation, list: "RelationNodes", index: i };
    row(root, item, name + " · 互动时", "TouchOpts", undefined, branch);
    row(root, item, name + " · 替代默认反应", "OverrideOpts", undefined, branch);
  }
  for (const [i, item] of (relation.RelationTransitions ?? []).entries())
    row(base + ".RelationTransitions[" + i + "]", item,
      names(item.FromStates) + " → " + names(item.ToStates), "Funcs", "Checks",
      { relation, list: "RelationTransitions", index: i });
  for (const [i, item] of (relation.CommonSkillOverrideNodes ?? []).entries())
    row(base + ".CommonSkillOverrideNodes[" + i + "]", item, "通用互动 · " + skill(item), "Opts",
      undefined, { relation, list: "CommonSkillOverrideNodes", index: i });
  for (const [i, item] of (relation.SkillOverrideNodes ?? []).entries()) {
    // RoleSkillOverrideNode reads the numbered dictionary only on older records.
    const key = item.ConfigResultFuncs ? "ConfigResultFuncs" : "ResultFuncs";
    if (!item[key]) continue;
    const root = base + ".SkillOverrideNodes[" + i + "]." + key;
    const results = [["2", "SuccessOpts", "成功"], ["4", "FailOpts", "失败"]];
    // Only MedicalRelation uses separate critical outcomes.
    if (item.RelationId === 2) results.push(["1", "GreatSuccessOpts", "大成功"], ["3", "GreatFailOpts", "大失败"]);
    for (const [id, field, label] of results)
      row(root, item[key], skill(item) + " · " + label, item.ConfigResultFuncs ? field : id,
        undefined, { relation, list: "SkillOverrideNodes", index: i, skill: item });
  }
  return rows;
}

function roomExtraTarget(rows, destination) {
  if (!destination) return;
  for (const row of rows)
    for (const key of [row.steps, row.check])
      if (key && destination.startsWith(row.root + "." + key)) return row.root + "." + key;
}

function roomExtraTitle(c, rows) {
  if (c.OverrideFight || c.AlertChecks) return "警戒、战斗与关系事件";
  return rows.some(row => row.relation) ? "人物关系事件" : "通行分支";
}

function mountRoomExtras(host, component, options) {
  const skills = eventReferences().RelationSkill;
  let draft;
  const readRows = () => {
    const rows = roomExtraRows(component, options.path, skills);
    draft = rows.find(row => row.relation)?.relation;
    return rows;
  };
  return mountEventCard(host, {
    ...options, title: "事件流程", rows: readRows(), readRows, relationForm: roomRelationForm,
    edit(change) {
      options.edit(() => {
        change();
        // A new NPC can have no relationship record until the first edit.
        if (draft && !component.EventData.RelationEvent && Object.values(draft).some(list => list?.length))
          component.EventData.RelationEvent = draft;
      });
    },
  });
}

function roomRelationForm(row, action, { $, fields, bank, commitEdit }) {
  const { askForm, selectBox, val } = fields;
  const names = { RelationNodes: "按当前关系互动", RelationTransitions: "关系变化",
    CommonSkillOverrideNodes: "通用互动", SkillOverrideNodes: "技能检定" };
  const base = row.root.split(".RelationEvent")[0] + ".RelationEvent";
  const relation = row.relation;
  if (action === "delete") {
    const detail = row.skill ? "这项技能的所有检定结果" : row.list === "RelationNodes" ? "互动和默认反应两组步骤" : "分支内的所有步骤";
    return askForm("删除关系分支", "<p>将一起删除" + detail + "。</p>", "删除分支",
      () => commitEdit(() => relation[row.list].splice(row.index, 1), base));
  }
  if (action === "new")
    return askForm("添加关系分支", selectBox("branch", "何时执行", Object.entries(names)), "下一步", () => show(val("branch")));
  show(row.list);

  function show(list) {
    const add = action === "new", old = add ? {} : row.r;
    const states = list === "RelationNodes" ? [["TriggerStates", "当前关系", 0]] :
      list === "RelationTransitions" ? [["FromStates", "变化前", 0], ["ToStates", "变化后", -1]] : [];
    const checkbox = (id, name, on) => '<label><input type="checkbox" id="' + id + '" ' +
      (on ? "checked" : "") + ">" + name + "</label>";
    const skill = list === "SkillOverrideNodes";
    const current = add ? undefined : (row.skill || old).RelationId;
    // Steal, Medical, Appease, Bribe and Please call GetSkillOverrideNode.
    const choices = Object.entries(bank.RelationSkill || {}).filter(([id]) =>
      !skill || [1, 2, 3, 7, 8, current].includes(Number(id)));
    if (current != null && !bank.RelationSkill?.[current]) choices.push([current, "关系技能 " + current]);
    let form = states.map(([key, label, initial]) => "<b>" + label + "（可多选）</b>" +
      '<div class="row">' + eventCatalog.enums.ERelationState.map(([id, name]) =>
        checkbox(key + id, name, (old[key] ?? [initial]).includes(id))).join("") + "</div>").join("");
    if (form) form += "<small>同一关系符合多条分支时，游戏使用第一条。</small>";
    else {
      form = selectBox("skill", "关系技能", choices, current);
      if (skill) form += selectBox("defaultEffect", "游戏原有的技能效果", [[0, "保留"], [1, "关闭"]],
        Number(!!row.skill?.IsUnableDefaultEffect && !add)) + "<small>按成功或失败分别添加步骤。救治还可以单独设置大成功和大失败。</small>";
      else form += "<small>这些步骤会代替原来的互动。即使留空，原来的互动也不会执行。</small>";
    }
    askForm(names[list], form, add ? "添加分支" : "保存设置", () => {
      const item = add ? { RelationNodes: { TouchOpts: [], OverrideOpts: [] },
        RelationTransitions: { Checks: [], Funcs: [] }, CommonSkillOverrideNodes: { Opts: [] },
        SkillOverrideNodes: { ConfigResultFuncs: { SuccessOpts: [], GreatSuccessOpts: [], FailOpts: [], GreatFailOpts: [] } },
      }[list] : row.skill || row.r;
      const index = add ? relation[list]?.length || 0 : row.index;
      const path = base + "." + list + "[" + index + "]";
      commitEdit(() => {
        for (const [key] of states)
          item[key] = eventCatalog.enums.ERelationState.map(([id]) => id).filter(id => $("#" + key + id).checked);
        if (!states.length) item.RelationId = Number(val("skill"));
        if (skill) item.IsUnableDefaultEffect = val("defaultEffect") === "1";
        if (add) (relation[list] ??= []).push(item);
      }, add ? path + (skill ? ".ConfigResultFuncs" : "") : row.root);
    });
  }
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

function mountRoomStory(subset) {
  const nav = main.querySelector("nav.jump");
  if (!nav && !subset) return;
  const { view, nodes } = roomStory, room = model.scene.Room.value;
  const destination = subset?.focusPath ?? project?.eventFocus?.path;
  let focus, section;
  function panel() {
    if (subset) return subset.panel;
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
      const target = roomExtraTarget(extras, destination) ?? extras[0].root + "." + (extras[0].steps || extras[0].check);
      card(parent, name + " · " + roomExtraTitle(c, extras), target, (host, focusPath) =>
        mountRoomExtras(host, c, {
          name, path, focusPath, objects: nodes, document: model.scene,
          edit(change) { change(); sync(); },
        }));
    }
  }
  const byPath = new Map(nodes.map(n => [n.path, n]));
  entry(main, "Nodes", (el, i) => {
    const node = view.Nodes[i], source = byPath.get(node.location);
    if (!source) return;
    const { c, name, path } = source;
    const triggers = el.querySelector(".map-triggers");
    const rules = el.querySelector(".place-rules") || el;
    if (!triggers || c.DisplayChecks?.length) rule(rules, "显示地点的条件", path, c, "DisplayChecks");
    if (!triggers || c.TriggerChecks?.length) rule(rules, gameTypeName(room.__type) === "MapRoomConfig"
      ? "前往检测 · 要限制剧情，请设置事件条件" : "进入地点的条件", path, c, "TriggerChecks");
    entry(el, "Nodes[].ExtraDesList", (field, j) =>
      rule(field, "显示这段提示的条件", path + ".ExtraDesList[" + j + "]", c.ExtraDesList[j], "Checks"));
    entry(el, "Nodes[].OptionsDatas", (field, j) => {
      const root = path + ".OptionsDatas[" + j + "]";
      rows(field, name + " · 地点事件 " + (j + 1), root,
        [{ title: "地点事件", root, r: c.OptionsDatas[j], check: "Checks", steps: "Options", group: "map" }],
        change => editMapEvent(c, change));
    });
    events(triggers || el, source);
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
    if (subset && subset.path !== path && (subset.path || !c.BranchDatas)) continue;
    for (const [i, r] of (c.BranchDatas ?? []).entries())
      if (!subset || r.Index === subset.branch)
        rule(panel(), "分支 " + r.Index + " 的切换条件", path + ".BranchDatas[" + i + "]", r, "Checks");
    if (c.EventData || roomEventRows(c, path).length) events(panel(), node);
  }
  if (focus) {
    delete project.eventFocus;
    sheetPanel.reveal(focus);
    focus.scrollIntoView({ block: "center" });
  }
}

if (typeof module !== "undefined") module.exports = { roomStoryNodes, roomExtraRows };
