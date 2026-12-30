// Read the same steps and branches as the event card. Keep each action at
// its own ES3 location, including repeated actions in different answers.
function storyGraph({ rooms = [], chains = [], events = [] }, bank = {}) {
  const nodes = [],
    byId = new Map(),
    edges = [],
    incoming = new Map(),
    outgoing = new Map();
  const places = new Map(),
    doors = new Map(),
    stages = new Map(),
    resources = new Map();
  const localChains = new Map(),
    globalChains = new Map();
  const names = { Item: {}, Trait: {}, Buff: {}, ...bank };
  // Copied modules can retain both the original ModuleKey and the room keys.
  const scope = (src) => src.file.match(/GameModules\/([^/]+)\//)?.[1] || src.module || "";
  const key = (src, ...parts) => JSON.stringify([scope(src), ...parts]);
  function unique(map, id, n) {
    map.set(id, map.has(id) && map.get(id) !== n ? null : n);
  }
  function add(src, path, type, title, sub, extra = {}, qualifier = "") {
    const { file, module, room, branch } = src;
    const id = encodeURIComponent([file, path, qualifier].join("#"));
    const n = { id, type, title, sub, module, room, branch, file, path, ...extra };
    nodes.push(n);
    byId.set(id, n);
    incoming.set(id, []);
    outgoing.set(id, []);
    return n;
  }
  function link(a, b, kind, text) {
    if (!a || !b || a === b) return;
    const out = outgoing.get(a.id);
    if (out.some((edge) => edge.to === b.id && edge.kind === kind)) return;
    const edge = { from: a.id, to: b.id, kind, text };
    edges.push(edge);
    out.push(edge);
    incoming.get(b.id).push(edge);
  }
  const adjacent = (id, dir) =>
    ((dir === "in" ? incoming : outgoing).get(id) || []).map((edge) => ({
      ...edge,
      node: byId.get(dir === "in" ? edge.from : edge.to),
    }));
  function walk(id, dir, depth = Infinity) {
    const reach = new Map([[id, 0]]);
    for (const [from, distance] of reach) {
      // Entering a room doesn't trigger every event that it contains.
      if (distance >= depth || (distance && byId.get(from).type === "room")) continue;
      for (const { node } of adjacent(from, dir)) if (!reach.has(node.id)) reach.set(node.id, distance + 1);
    }
    return reach;
  }

  const roomNode = (r) => places.get(key(r, r.room));
  for (const r of rooms) {
    const n = add(r, "Room.value", "room", r.title || r.room, r.start ? "起始房间" : "房间", { start: !!r.start });
    unique(places, key(r, r.room), n);
    for (const door of r.doors || []) if (door.SelfKey) unique(doors, key(r, door.SelfKey), n);
  }
  for (const r of rooms) {
    for (const door of r.doors || [])
      if (door.TargetKey)
        link(roomNode(r), doors.get(key(r, door.TargetKey)), "related", "通往另一扇门 · " + door.TargetKey);
    for (const dest of r.links || [])
      link(roomNode(r), places.get(key(r, dest.room)), dest.kind || "related", dest.title || "关联房间");
  }
  for (const c of chains) {
    const chain = c.chain.ChainKey,
      chainName = c.chain.ChainName?.InputText || chain;
    unique(localChains, key(c, chain), c);
    unique(globalChains, chain, c);
    for (const [index, task] of (c.chain.Nodes || []).entries()) {
      const n = add(
        c,
        c.path + ".Nodes[" + index + "]",
        "task",
        task.NodeName?.InputText || task.NodeKey,
        "阶段 " + (index + 1) + (task.IsEndpoint ? " · 终点" : ""),
        { task, chain, chainName, index },
      );
      unique(stages, key(c, chain, task.NodeKey), n);
      for (const guide of task.GuideRooms || [])
        link(n, places.get(key(c, guide.RoomKey)), "related", "任务引导指向这个房间");
    }
  }
  const advances = new Set();
  function taskLinks(e, use, n, raw) {
    const c = scope(e) ? localChains.get(key(e, use.chain)) : globalChains.get(use.chain);
    if (!c) return;
    (n.chainRefs ??= []).push({ file: c.file, chain: use.chain });
    const stage = (k) => k && stages.get(key(c, use.chain, k));
    const from = stage(use.node),
      next = stage(use.next);
    if (use.action == null) {
      if (raw?.CheckType >= 2) link(from, n, "dep", n.title);
    } else if (use.action === 1) {
      link(from, n, "related", "此处完成这个阶段");
      link(n, next, "run", "完成后进入这个阶段");
      if (from && next) advances.add(from.id + ":" + next.id);
    } else if (use.action === 0 || use.action === 2) link(n, from, "run", use.action === 0 ? "接取任务" : "切换阶段");
  }

  function resource(n, kind, id) {
    const k = kind === "record0" ? key(n, kind, id, n.file, n.e.row.root.split(".EventData.")[0]) : key(n, kind, id);
    if (!resources.has(k)) resources.set(k, { kind, id, changes: new Set(), needs: new Map() });
    return resources.get(k);
  }
  function writes(n, kind, id) {
    if (id) resource(n, kind, id).changes.add(n);
  }
  function requires(n, kind, id, text) {
    if (id) resource(n, kind, id).needs.set(n, text);
  }
  function record(o) {
    const t = o.RecordType ?? o.Type;
    if (t === 0) return o.ElementKey;
    if (t === 1) return (o.UseCustomWorldKey && o.CustomWorldKey) || o.WorldKey;
    if (t === 2) return o.PlayerRecordKey;
  }
  function conditions(step, n) {
    const v = step.raw || {};
    for (const id of v.NeedItems?.Ids || []) requires(n, "item", id, "需要持有" + (names.Item[id] || "物品 " + id));
    if (step.kind === "root" && v.ClueKey) requires(n, "clue", v.ClueKey, "需要线索 · " + v.ClueKey);
    for (const check of step.checks) {
      const o = check.raw || {},
        t = o.__type?.split(",")[0];
      if (t === "RecordCheck" && o.State !== 1) requires(n, "record" + o.Type, record(o), check.label);
      if (t === "ClueCheck" && o.Type === 0) requires(n, "clue", o.ClueKey, check.label);
      if ((t === "N_ItemCheck" || t === "ItemCheck") && o.Type === 0 && !o.RoleKey) {
        const need = o.NeedItems?.Ids || o.NeedItems,
          any = o.OneOfItems?.Ids || o.OneOfItems;
        for (const id of need?.length ? need : any?.length ? any : [o.Id?.Id ?? o.Id])
          requires(n, "item", id, check.label);
      }
    }
  }

  function stepType(step, type) {
    if (step.kind === "root") return;
    if (step.kind === "branch" || step.kind === "choice") return "choice";
    if (step.branches.length || step.kind === "test" || step.kind === "dice") return "test";
    if (step.kind === "task") return "step";
    switch (type) {
      case "EnterRoomOption":
        return "move";
      case "ModuleClearOption":
        return "end";
      case "AddItemOption":
        return "item";
      case "SaveRecordOption":
      case "SetClueStateOption":
        return "record";
      case "ChangeRoleValueOption":
        if (step.raw.ChangeDatas?.some((d) => d.EattrType === 106 && d.ChangeValue < 0)) return "payment";
    }
  }
  for (const e of events) {
    const row = { ...e.row };
    const root = add(
      e,
      row.root,
      "event",
      e.title,
      e.owner || e.room || "事件",
      { e, main: true },
      row.steps || row.check || row.single,
    );
    if (e.room) link(roomNode(e), root, "related", "房间中的事件");
    const uses = new Map();
    for (const use of e.uses || []) {
      if (!uses.has(use.path)) uses.set(use.path, []);
      uses.get(use.path).push(use);
    }
    const { type } = eventModel([row], names, []);
    const detail = (step, kind, title, sub, extra) => add(e, step.path, kind, title, sub, { e, ...extra });
    function visit(step, previous) {
      const o = step.raw || {},
        t = type(o),
        kind = stepType(step, t);
      let n = root;
      if (kind) {
        let title = step.label,
          sub = step.tag;
        if (step.kind === "task") sub = e.room || e.owner || e.title;
        const ids = o.Ids?.length ? o.Ids : [o.Id];
        if (kind === "move") title = (o.Target_Role?.IsHero ? "主角" : o.Target_Role?.TargetNpcKey || "人物") + title;
        if (kind === "payment")
          title = "支付 " + Math.abs(o.ChangeDatas.find((d) => d.EattrType === 106 && d.ChangeValue < 0).ChangeValue);
        if (kind === "end") title = o.Localization_Name?.InputText || o.EndingKey || "模组结局";
        if (kind === "item" && ids.length === 1) title = names.Item[ids[0]] || title;
        if (step.kind === "branch") sub = step.par.label;
        n = detail(step, kind, title, sub, kind === "item" ? { item: ids[0] } : {});
        const answers = [];
        for (let p = step.par; p; p = p.par) if (p.kind === "branch") answers.unshift(p.label);
        n.route = answers.join(" › ");
        for (const before of previous)
          link(before, n, "run", step.kind === "branch" ? "分支 · " + title : "执行 · " + title);
        previous = [n];
        if (kind === "item" && !o.Target_Role?.TargetNpcKey) for (const id of ids) writes(n, "item", id);
        if (t === "SaveRecordOption") writes(n, "record" + o.RecordType, record(o));
        if (t === "SetClueStateOption")
          for (const c of o.SetMultiple ? o.data || [] : [o]) writes(n, "clue", c.ClueKey);
        if (kind === "move") {
          const dest = places.get(key(e, o.RoomKey));
          link(n, dest, o.Target_Role?.IsHero ? "run" : "related", title);
          if (o.Target_Role?.IsHero && e.room) link(roomNode(e), dest, "related", e.title + " · 主角前往这里");
        }
      }
      conditions(step, n);
      for (const use of uses.get(step.path) || []) taskLinks(e, use, n, o);
      for (const check of step.checks) {
        if (!uses.has(check.path)) continue;
        const gate = detail(check, "condition", check.label, "任务条件");
        for (const use of uses.get(check.path)) taskLinks(e, use, gate, check.raw);
        link(gate, n, "dep", check.label);
      }
      for (const child of step.children) previous = visit(child, previous);
      if (step.branches.length) return step.branches.flatMap((b) => visit(b, previous));
      return previous;
    }
    visit(row.node, [root]);
  }
  // A shared counter can have hundreds of writers and readers in one room.
  // Show one junction instead of multiplying every source by every check.
  for (const [k, { kind, id, changes, needs }] of resources) {
    let sources = [...changes];
    if (sources.length > 1 && needs.size > 1) {
      const item = kind === "item",
        label = item ? "物品" : kind === "clue" ? "线索" : "剧情记录";
      const shared = add(
        sources[0],
        "",
        item ? "item" : "record",
        item ? names.Item[id] || "物品 " + id : id,
        label + " · " + sources.length + " 处来源",
        { aggregate: true, room: undefined, branch: undefined },
        k,
      );
      for (const src of changes) link(src, shared, "related", label + "来源");
      sources = [shared];
    }
    for (const [n, text] of needs) for (const src of sources) link(src, n, "dep", text);
  }
  for (const n of nodes) {
    for (const target of n.task?.TargetNodeKeys || []) {
      const next = stages.get(key(n, n.chain, target));
      if (next && !advances.has(n.id + ":" + next.id)) link(n, next, "related", "任务定义中的后继阶段");
    }
  }
  return { nodes, edges, byId, adjacent, walk };
}
