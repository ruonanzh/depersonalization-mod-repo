"use strict";

function moduleTasks(value) {
  const chains = value.Records?.TaskChainConfigs ?? [];
  const text = (InputText = "") => ({ TarKey: "", SheetKey: "", InputText, Characteristic: null });
  function add(key, chain) {
    if (!chain) {
      (value.Records ??= {}).TaskChainConfigs ??= chains;
      const task = { ChainKey: key, ChainName: text(key), Nodes: [], CloseChecks: [] };
      chains.push(task);
      return task;
    }
    const node = {
      NodeKey: key, NodeName: text(key), Description: text(), ChainKey: chain.ChainKey,
      GuideRooms: [], IsEndpoint: false, MaxProgress: 0, TargetNodeKeys: [],
    };
    (chain.Nodes ??= []).push(node);
    return node;
  }
  function addGuide(node, key) {
    const guide = { RoomKey: key, Localization_Tip: text(), DisplayChecks: [] };
    (node.GuideRooms ??= []).push(guide);
    return guide;
  }
  function removeNode(chain, node) {
    chain.Nodes.splice(chain.Nodes.indexOf(node), 1);
    for (const other of chain.Nodes)
      if (other.TargetNodeKeys?.includes(node.NodeKey))
        other.TargetNodeKeys = other.TargetNodeKeys.filter(key => key !== node.NodeKey);
  }
  function path(chain, node, guide) {
    const base = "ModuleRecord.value.TaskChainConfigs[" + chains.indexOf(chain) + "]";
    return guide ? base + ".Nodes[" + chain.Nodes.indexOf(node) + "].GuideRooms[" + node.GuideRooms.indexOf(guide) + "]" : base;
  }
  return { chains, text, add, addGuide, removeNode, path };
}

function moduleTaskRooms(rows, file, moduleKey) {
  const folder = file.match(/GameModules\/[^/]+\//i)?.[0];
  return rows.filter(r => r.table === "Room" &&
    (folder ? r.file.includes(folder + "Room/") : r.module === moduleKey));
}

function mountModuleTasks({ conditions, references }) {
  const nav = main.querySelector("nav.jump");
  if (!nav) return;
  const value = doc.Data.value;
  const tasks = moduleTasks(value);
  const { chains } = tasks;
  const file = document.querySelector("#filename")?.dataset.modPath || "";
  const rooms = moduleTaskRooms(project?.rows ?? [], file, value.ModuleKey);
  const name = (row) => row.NodeName?.InputText || row.ChainName?.InputText || row.NodeKey || row.ChainKey;
  const keyLabel = (row, key) => name(row) === key ? key : name(row) + " · " + key;
  function el(parent, tag, text, css) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (css) item.className = css;
    parent.append(item);
    return item;
  }
  function button(parent, label, click, write = true, css) {
    const b = el(parent, "button", label, css);
    b.type = "button";
    b.disabled = write && !writable;
    b.onclick = click;
    return b;
  }
  function input(parent, label, tag = "input") {
    const field = el(parent, tag);
    field.setAttribute("aria-label", label);
    field.disabled = !writable;
    return field;
  }
  function field(parent, label, hint, tag) {
    const area = el(parent, "label", "", "field");
    const caption = el(area, "span");
    el(caption, "strong", label);
    el(caption, "small", hint);
    return input(area, label, tag);
  }
  function text(parent, row, key, label, hint, multiline, onName) {
    const box = field(parent, label, hint, multiline ? "textarea" : "input");
    box.value = row[key]?.InputText ?? "";
    box.oninput = () => {
      (row[key] ??= tasks.text()).InputText = box.value;
      onName?.();
      sync(true);
    };
  }
  function edit(change) {
    change();
    sync();
  }
  function changeList(change) {
    edit(change);
    draw();
  }
  function create(parent, title, owner) {
    const row = el(parent, "div", "", "task-bar");
    const box = input(row, "新" + title + "名称");
    box.placeholder = "输入新" + title + "名称";
    const hint = el(row, "small");
    function submit() {
      const key = box.value.trim();
      const exists = owner ? owner.Nodes?.some(n => n.NodeKey === key) : chains.some(c => c.ChainKey === key);
      if (!key || exists) {
        hint.textContent = exists ? "已有这个标识，请换个名称。" : box.placeholder;
        box.focus();
        return;
      }
      changeList(() => {
        if (owner) node = tasks.add(key, owner);
        else {
          chain = tasks.add(key);
          node = undefined;
        }
      });
    }
    button(row, "添加" + title, submit);
    box.onkeydown = e => {
      if (e.key === "Enter" && !e.isComposing) submit();
    };
  }
  function order(parent, title, items, current, remove) {
    const i = items.indexOf(current);
    for (const [label, offset] of [["上移", -1], ["下移", 1]]) {
      const b = button(parent, label + title, () => changeList(() => {
        items.splice(i, 1);
        items.splice(i + offset, 0, current);
      }));
      b.disabled ||= !items[i + offset];
    }
    const del = button(parent, "删除" + title, () => {
      del.textContent = "确认删除" + title;
      del.onclick = () => changeList(() => {
        if (remove) remove();
        else items.splice(i, 1);
      });
    }, true, "del");
  }
  function successors(parent, nodes) {
    el(parent, "h3", "后继阶段");
    el(parent, "small", "列出可能接续的阶段。实际走哪条分支，由推进任务的事件决定。");
    const links = node.TargetNodeKeys ?? [];
    for (const [i, key] of links.entries()) {
      const row = el(parent, "div", "", "task-bar");
      const target = nodes.find(n => n.NodeKey === key);
      if (target) button(row, "→ " + keyLabel(target, key), () => jump(chain.ChainKey, key), false);
      else el(row, "span", key + " · 未找到此阶段");
      button(row, "移除后继", () => changeList(() => links.splice(i, 1)), true, "del");
    }
    const choices = nodes.filter(n => n !== node && !links.includes(n.NodeKey));
    if (!choices.length) {
      if (!links.length) el(parent, "small", "先添加其他阶段，再选择后继。");
      return;
    }
    const bar = el(parent, "div", "", "task-bar");
    const pick = input(bar, "后继阶段", "select");
    for (const n of choices) pick.add(new Option(keyLabel(n, n.NodeKey), n.NodeKey));
    button(bar, "添加后继", () => changeList(() => (node.TargetNodeKeys ??= []).push(pick.value)));
  }
  function guides(parent) {
    const header = el(parent, "div", "", "row");
    el(header, "h3", "房间引导");
    button(header, "添加引导", () => changeList(() => tasks.addGuide(node, null)));
    el(parent, "small", "告诉玩家去哪里调查。任务追踪从上往下找第一个满足条件的房间。");
    for (const [i, guide] of (node.GuideRooms ?? []).entries()) {
      const area = el(parent, "div", "", "task-guide");
      const row = el(area, "div", "", "task-bar");
      el(row, "strong", "引导 " + (i + 1));
      order(row, "引导", node.GuideRooms, guide);
      const pick = field(area, "引导房间", "选择这个模组里要引导玩家前往的房间。", "select");
      pick.add(new Option("未指定房间", ""));
      for (const r of rooms)
        pick.add(new Option(r.name && r.name !== r.key ? r.name + " · " + r.key : r.key, r.key));
      if (guide.RoomKey && !rooms.some(r => r.key === guide.RoomKey))
        pick.add(new Option(guide.RoomKey, guide.RoomKey));
      pick.value = guide.RoomKey ?? "";
      const link = el(area, "div");
      function roomLink() {
        link.replaceChildren();
        const room = rooms.find(r => r.key === guide.RoomKey);
        if (room) button(link, "打开房间 · " + (room.name || room.key) + " ↗", () => go("room", room.key, room.file), false);
      }
      pick.onchange = () => {
        edit(() => { guide.RoomKey = pick.value || null; });
        roomLink();
      };
      roomLink();
      text(area, guide, "Localization_Tip", "引导提示", "例如「检查大厅右侧的展柜」。", true);
      conditions(el(area, "div"), { row: guide, path: tasks.path(chain, node, guide), name: "引导显示条件", check: "DisplayChecks", edit });
    }
  }

  const section = el(main, "details", "", "chapter");
  section.id = "module-tasks";
  const summary = el(section, "summary", "任务链");
  const count = el(summary, "small");
  const body = el(section, "div");
  let chain = chains[0], node = chain?.Nodes?.[0], current;
  function draw() {
    count.textContent = chains.length + " 条任务链";
    body.replaceChildren();
    const header = el(body, "div", "", "task-bar");
    let choice;
    if (chain) {
      const pick = input(header, "选择任务链", "select");
      pick.disabled = false;
      for (const c of chains) {
        const opt = new Option(keyLabel(c, c.ChainKey), c.ChainKey);
        pick.add(opt);
        if (chain === c) choice = opt;
      }
      pick.value = chain.ChainKey;
      pick.onchange = () => jump(pick.value);
    }
    create(header, "任务链");
    if (!chain) {
      el(body, "p", "这里还没有任务链。添加任务链和阶段后，到房间事件中安排接取和推进。");
      return;
    }
    const actions = el(body, "div", "", "task-bar");
    order(actions, "任务链", chains, chain, () => {
      chains.splice(chains.indexOf(chain), 1);
      chain = chains[0];
      node = chain?.Nodes?.[0];
    });
    text(body, chain, "ChainName", "任务链名称", "玩家看到的标题。事件仍用「" + chain.ChainKey + "」找到这条任务链。", false,
      () => { choice.text = keyLabel(chain, chain.ChainKey); });
    references(el(body, "div"), chain);
    el(body, "small", "删除任务链或阶段只改当前文件。请先检查引用它的事件，其他文件中的事件不会自动修改。");
    el(body, "small", "满足关闭条件时自动关闭任务链。留空就不自动关闭。");
    conditions(el(body, "div"), { row: chain, path: tasks.path(chain), name: "任务链关闭条件", check: "CloseChecks", edit });
    const top = el(body, "div", "", "row");
    el(top, "h3", "任务阶段");
    create(top, "阶段", chain);
    el(body, "small", "点击阶段查看详情。调整列表顺序不会改变剧情，接取和推进由事件控制。");
    const nodes = chain.Nodes ?? [];
    const strip = el(body, "div", "", "task-nodes");
    let refreshName;
    for (const n of nodes) {
      const b = button(strip, "", () => jump(chain.ChainKey, n.NodeKey), false, n === node ? "active" : "");
      b.setAttribute("aria-pressed", String(n === node));
      const label = () => { b.textContent = name(n) + (n.IsEndpoint ? " · 终点" : ""); };
      label();
      if (n === node) refreshName = label;
    }
    if (!node) return;
    current = el(body, "div", "", "task-current");
    const bar = el(current, "div", "", "task-bar");
    el(bar, "strong", "当前阶段 · " + node.NodeKey);
    order(bar, "阶段", nodes, node, () => {
      const i = nodes.indexOf(node);
      tasks.removeNode(chain, node);
      node = nodes[i] ?? nodes[i - 1];
    });
    text(current, node, "NodeName", "阶段名称", "改名只影响玩家看到的文字，事件仍使用原来的标识。", false, refreshName);
    text(current, node, "Description", "阶段说明", "告诉玩家这一步需要做什么。", true);
    const progress = field(current, "进度上限", "例如收集 3 件物品就填 3。填 0 不显示进度条。");
    progress.type = "number";
    progress.value = node.MaxProgress ?? 0;
    progress.onchange = () => edit(() => { node.MaxProgress = Math.trunc(Number(progress.value)); progress.value = node.MaxProgress; });
    const end = field(current, "终点阶段", "勾选后，完成这个阶段就会完成整条任务链。");
    end.type = "checkbox";
    end.checked = !!node.IsEndpoint;
    const next = el(current, "div");
    end.onchange = () => {
      edit(() => { node.IsEndpoint = end.checked; });
      refreshName();
      next.hidden = end.checked;
    };
    successors(next, nodes);
    next.hidden = end.checked;
    references(el(current, "div"), chain, node);
    guides(current);
  }
  function jump(chainKey, nodeKey) {
    const target = chains.find(c => c.ChainKey === chainKey);
    const stage = nodeKey ? target?.Nodes?.find(n => n.NodeKey === nodeKey) : target?.Nodes?.[0];
    if (!target || (nodeKey && !stage)) return false;
    chain = target;
    node = stage;
    section.open = true;
    draw();
    (nodeKey ? current : section).scrollIntoView({ block: "start" });
    return true;
  }
  button(nav, "任务链", () => {
    section.open = true;
    section.scrollIntoView({ block: "start" });
  }, false);
  draw();
  return jump;
}
