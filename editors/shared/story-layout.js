// A scope only controls the initial view. Traces always use the whole project.
function storyScope(graph, scope) {
  if (!scope) return new Set(graph.nodes.map((n) => n.id));
  if (scope.type !== "task")
    return new Set(graph.nodes.filter((n) => n.file === scope.file && !n.task).map((n) => n.id));
  const ids = new Set(
    graph.nodes.filter((n) => n.task && n.file === scope.file && n.chain === scope.chain).map((n) => n.id),
  );
  const refs = new Set();
  for (const { from, to } of graph.edges) {
    if (ids.has(from)) refs.add(to);
    if (ids.has(to)) refs.add(from);
  }
  const events = new Set(graph.nodes.filter((n) => refs.has(n.id) && n.e).map((n) => n.e));
  for (const n of graph.nodes)
    if (n.chainRefs?.some((r) => r.chain === scope.chain && r.file === scope.file)) events.add(n.e);
  for (const n of graph.nodes) if (n.e && events.has(n.e)) ids.add(n.id);
  return ids;
}

function storyRefreshFocus(byId, selected, anchor, path) {
  const origin = byId.get(anchor?.id);
  const current = byId.get(selected?.id);
  if (current) return { selected: current, anchor: origin, path };
  if (origin) return { selected: origin, anchor: origin };
}

function storyTarget(n, path) {
  if (n.task) return { chain: n.chain, node: n.task.NodeKey };
  const row = n.e?.row;
  const field = row?.steps || row?.check || row?.single;
  if (field && path === row.root && !["Tags.Tags", "Triggers", "search"].includes(row.group))
    return { path: path + "." + field };
  return { path: path || n.path };
}

function storyView(graph, scope, anchor, direction, depth, compact) {
  const ids = anchor
    ? new Set(graph.walk(anchor.id, direction, depth || Infinity).keys())
    : scope
      ? storyScope(graph, scope)
      : new Set(graph.nodes.filter((n) => n.type === "room").map((n) => n.id));
  const nodes = graph.nodes.filter((n) => ids.has(n.id));
  const edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const canFold = scope && !anchor && nodes.some((n) => n.e && !n.main);
  let list = nodes;
  if (canFold && (compact ?? nodes.length > 45)) {
    if (scope.task) {
      const keys = new Set(nodes.filter((n) => n.task).map((n) => n.id));
      const actions = new Set();
      for (const e of edges) {
        if (keys.has(e.from)) actions.add(e.to);
        if (keys.has(e.to)) actions.add(e.from);
      }
      list = nodes.filter(
        (n) =>
          n.task || actions.has(n.id) || n.chainRefs?.some((r) => r.file === scope.file && r.chain === scope.chain),
      );
    } else list = nodes.filter((n) => n.main || n.type === "room");
  }
  const visible = new Set(list.map((n) => n.id));
  // The room is also listed in the inspector. Do not draw a second line
  // over an event's prerequisites when they are already in the same view.
  const targets = new Set(edges.filter((e) => visible.has(e.from) && e.kind === "dep").map((e) => e.to));
  const rooms = new Set(list.filter((n) => n.type === "room").map((n) => n.id));
  const shown = edges.filter(
    (e) =>
      visible.has(e.from) && visible.has(e.to) && !(rooms.has(e.from) && e.kind === "related" && targets.has(e.to)),
  );
  return { list, edges: shown, canFold: canFold && list.length > 0, folded: list.length < nodes.length };
}

// Keep a branch together, draw returns and loops separately from forward steps.
// Only break cycles for placement. The graph and the player's data stay intact.
function storyLayout(nodes, edges, width = 720) {
  const rows = new Map(),
    layout = new Map();
  const info = new Map(nodes.map((n) => [n.id, { id: n.id, parents: 0, level: 0, next: [] }]));
  for (const { from, to } of edges) {
    if (from === to) continue;
    info.get(from).next.push(info.get(to));
    info.get(to).parents++;
  }
  const queue = Array.from(info.values()).filter((n) => !n.parents);
  let first = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (!queue[i]) {
      while (info.get(nodes[first].id).seen) first++;
      queue.push(info.get(nodes[first].id));
    }
    const n = queue[i];
    n.seen = true;
    if (!rows.has(n.level)) rows.set(n.level, []);
    rows.get(n.level).push(n.id);
    for (const next of n.next) {
      if (next.seen) continue;
      next.level = Math.max(n.level + 1, next.level);
      if (!--next.parents) queue.push(next);
    }
  }
  let y = 0;
  for (const [, ids] of [...rows].sort(([a], [b]) => a - b)) {
    const cols = Math.min(ids.length, Math.max(3, Math.floor(width / 210)));
    ids.forEach((id, i) => {
      const count = Math.min(cols, ids.length - i + (i % cols));
      layout.set(id, { x: ((i % cols) - (count - 1) / 2) * 240, y: y + Math.floor(i / cols) * 114, w: 208, h: 70 });
    });
    y += Math.ceil(ids.length / cols) * 114;
  }
  return layout;
}
