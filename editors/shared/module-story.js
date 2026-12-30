// The module owns the definitions. Reference buttons only open the owner
// of a check or operation, they never write an event to a different file.
function mountModuleStory() {
  const value = doc.Data.value;
  const source = () => ({ Module: { value }, ModuleRecord: { value: value.Records } });
  const taskChoices = () => eventTaskChoices(value.Records);
  let jump;
  function openTask(chain, node) {
    if (!jump(chain, node) && !jump(chain)) notice("没有找到这条任务链。");
  }
  function attach(host, options) {
    mountEventCard(host, {
      document: source(), taskChoices, openTask, path: options.rows[0].root, title: "事件流程",
      edit(change) { change(); sync(); },
      ...options,
    });
  }
  function conditions(host, { row, path, name, check, edit }) {
    host.dataset.eventRoot = path + "." + check;
    attach(host, { name, edit, rows: [{ r: row, root: path, title: name, check, group: "rule" }] });
  }
  function locate(path) {
    const match = path.match(/^ModuleRecord\.value\.TaskChainConfigs\[(\d+)\](?:\.Nodes\[(\d+)\])?/);
    if (match) {
      const chain = value.Records?.TaskChainConfigs?.[match[1]];
      if (!chain) return notice("没有找到这条任务链。");
      openTask(chain.ChainKey, chain.Nodes?.[match[2]]?.NodeKey);
    }
    const target = [...main.querySelectorAll("[data-event-root]")]
      .filter(el => path.startsWith(el.dataset.eventRoot))
      .sort((a, b) => b.dataset.eventRoot.length - a.dataset.eventRoot.length)[0];
    if (!target) return notice("请先展开对应的列表页，再查看这个事件。");
    for (let el = target; el; el = el.parentElement)
      if (el.tagName === "DETAILS") el.open = true;
    if (target.ontoggle) {
      target.dataset.focusPath = path;
      target.ontoggle();
    } else target.revealEvent?.(path);
    target.scrollIntoView({ block: "center" });
  }
  function references(host, chain, node) {
    const list = document.createElement("details");
    list.className = "task-references";
    const summary = document.createElement("summary");
    summary.textContent = node ? "查看引用这个阶段的事件" : "查看引用这条任务链的事件";
    const body = document.createElement("div");
    list.append(summary, body);
    host.append(list);
    list.ontoggle = () => {
      if (!list.open) return;
      body.replaceChildren();
      const records = new Map(project.rows.map(r => [r.file, r]));
      // Read local events from the draft, including edits made since opening.
      const local = taskUses({ Module: { value: { ...value, Records: undefined } }, ModuleRecord: { value: value.Records } });
      const stages = new Map(chain.Nodes?.map(n => [n.NodeKey, n.NodeName?.InputText || n.NodeKey]));
      for (const ref of [...local, ...(project.taskUses || [])]) {
        if (ref.chain !== chain.ChainKey || (node && ref.node !== node.NodeKey && ref.next !== node.NodeKey)) continue;
        const owner = records.get(ref.file);
        const stage = key => stages.get(key) || key;
        const link = document.createElement("button");
        const kind = ["接取任务", "完成阶段", "切换阶段", "删除任务", "关闭任务"][ref.action] || "检查任务";
        link.textContent = [ref.file ? owner?.name || owner?.key || ref.file.split("/").pop() : "本模组总览",
          ref.title, kind, [stage(ref.node), stage(ref.next)].filter(Boolean).join(" → ")].filter(Boolean).join(" · ") + " ↗";
        link.onclick = () => ref.file ? openStoryFile(ref.file, { path: ref.path }) : locate(ref.path);
        body.append(link);
      }
      if (!body.childElementCount) body.textContent = "当前可读取的事件中没有找到引用。";
    };
  }
  mountModuleEvents(attach);
  jump = mountModuleTasks({ conditions, references });
  main.openStoryTarget = target => target.chain ? openTask(target.chain, target.node) : locate(target.path);
  const focus = project.eventFocus;
  if (focus?.chain || focus?.path) {
    delete project.eventFocus;
    main.openStoryTarget(focus);
  }
}
const mountModuleSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountModuleSheet();
  if (main.querySelector("nav.jump")) mountModuleStory();
};
