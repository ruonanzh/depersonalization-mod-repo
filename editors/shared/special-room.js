// Keep the original component and its path together. A search button is a
// SearchTags entry, not a room trigger or a second copy of a scene node.
function specialRoomData(scene, nodes = roomStoryNodes(scene.Design?.value), hot = []) {
  const search = [], npc = [], doors = [], texts = [], events = [], branches = [];
  // Several hit areas can open one event. Keep all areas in the preview.
  const bound = new Map(hot.map(n => [n.c, n]));
  let owner, scenario;
  for (const node of nodes) {
    const { c, path } = node, data = c.EventData;
    const type = gameTypeName(c.__type);
    for (const [i, entry] of (c.BranchDatas ?? []).entries())
      branches.push({ ...node, item: entry, path: path + ".BranchDatas[" + i + "]" });
    if (type === "MOD_Data_Door") doors.push(node);
    else if (type === "MOD_Data_Npc") npc.push(node);
    else if (!bound.has(c) && (roomEventRows(c,path).length || data?.RelationEvent?.Opts?.length))
      events.push(node);
    const content = data?.Scenario?.Data;
    if (content?.ScenarioTitle?.InputText || content?.ScenarioDescriptions?.length) texts.push(node);
    if (data?.Scenario?.IsRoomScenario) scenario ??= node;
    const list = data?.Search?.SearchTags;
    if (!Array.isArray(list)) continue;
    if (!owner || (list.length && !search.length)) owner = node;
    for (const [i, item] of list.entries())
      search.push({ ...node, item, i, list, path: path + ".EventData.Search.SearchTags[" + i + "]" });
  }
  return { nodes, hot:[...bound.values()], search, npc, doors, texts, events, branches, scenario,
    owner: owner || scenario || nodes.find(n => gameTypeName(n.c.__type) === "MOD_Data_Node" && n.c.EventData) };
}

function addRoomSearch(node, name) {
  const data = node.c.EventData;
  const item = {
    _baseKey: crypto.randomUUID(), Localization_ButtonName: { InputText: name, TarKey: null },
    Localization_ButtonDes: { InputText: null, TarKey: null },
    TagChecks: [], Opts: [], NeedItems: { Type: 0, Ids: [] },
    ActionCostLimit: { ActionCost: 1, LimitCount: 1, NoCostChecks: [] },
  };
  const search = data.Search ??= {};
  (search.SearchTags ??= []).push(item);
  return item;
}

function specialRoomTarget(data, path) {
  // A node can have a description, regular triggers and several search buttons.
  for (const mode of ["search","branches","texts","hot","doors","npc","events"]) {
    const node = data[mode].find(n => path.startsWith(n.path +
      (mode === "texts" ? ".EventData.Scenario." : ".")));
    if (node) return { mode, node, tab: path.startsWith(node.path + ".ActionCostLimit.") ? "props" : "events" };
  }
}

function mountSpecialRoom(root, previous) {
  const scene = model.scene, room = scene.Room.value;
  const visual = gameTypeName(room.__type) === "VisualRoomConfig";
  const nodes = roomStoryNodes(scene.Design?.value);
  const hot = visual ? visualRoomButtons(scene, nodes) : [];
  const state = previous?.room === room.RoomKey ? previous : { room: room.RoomKey };
  const groups = {
    hot: "互动按钮", search: "搜索场景", doors: visual ? "关联门" : "相邻地点",
    npc: "人物", events: visual ? "房间事件" : "节点事件", texts: "场景描述", branches: "分支条件",
  };
  const moduleFile = project?.rows.find(r => r.table === "Module" && r.key === room.ModuleKey)?.file;
  const {undo = [], redo = []} = state;
  let restoring;
  let data = specialRoomData(scene, nodes, hot);
  let mode, node, rowIndex, tab, map, preview, card, layer = 0;
  const value = slot => (slot?.InputText || "").replace(/<\/?(?:color|b|i|size)(?:=[^>]*)?>/gi,"");
  const branchName = entry => scene.Design.value.children?.find(o =>
    entry.Node?._ES3Ref && o.components?.some(c => c?._ES3Ref === entry.Node._ES3Ref))?.name?.replace(/^Branch_/,"");
  const label = (group, n) => {
    if (group === "search") return value(n.item.Localization_ButtonName) || "未命名搜索";
    if (group === "doors") {
      const dest = map?.dest(n);
      return dest ? "前往" + (dest.name || dest.key) : n.c.SelfKey || n.name;
    }
    if (group === "texts") return value(n.c.EventData.Scenario.Data.ScenarioTitle) || n.name.replace(/^Node_/,"");
    if (group === "branches") return branchName(n.item) || "分支 " + n.item.Index;
    return n?.label || value(n?.c.NodeName) || value(n?.c.Localization_OverrideName) ||
      n?.name?.replace(/^(?:Node|Npc|Door)_/i,"") || ({room: visual ? "镜头与房间" : "地点设置", image:"场景画面", music:"背景音乐", bind:"绑定关系"})[group];
  };
  const q = s => root.querySelector(s);
  function button(parent, text, fn, selected) {
    const b = document.createElement("button");
    b.textContent = text;
    if (selected != null) b.setAttribute("aria-pressed", selected);
    b.onclick = fn;
    parent.append(b);
    return b;
  }
  root.innerHTML = `<div class="special-rail">
    <small>${esc(room.ModuleKey || "")} · ${visual ? "视角房" : "规则地图房"}</small>
    <div class="special-title"><strong>${esc(room.RoomKey || "房间")}</strong>
    <button title="撤销" disabled>↶</button><button title="重做" disabled>↷</button></div>
    <input type="search" placeholder="查找物件、人物或事件" aria-label="筛选房间内容">
    <div class="special-tree"></div></div>
    <div class="special-stage">${visual ? "" : '<div class="map-host"></div><div class="special-place"><div class="special-cover"></div><div class="special-content"></div></div>'}</div>
    <div class="special-inspect"><div class="special-caption"></div><div class="special-content"></div></div>`;
  const tree = q(".special-tree"), filter = q("input"), panel = q(".special-inspect .special-content");
  const undoBtn = q('[title="撤销"]'), redoBtn = q('[title="重做"]');
  undoBtn.disabled = !undo.length;
  redoBtn.disabled = !redo.length;
  const saved = () => ({ room:room.RoomKey, mode, path:node?.path, rowIndex, tab, layer, scroll:tree.scrollTop });
  function history(from, to) {
    const entry = from.pop();
    to.push({ raw, state:saved() });
    raw = entry.raw;
    parse();
    dirty();
    restoring = {...entry.state,undo,redo};
    render();
  }
  undoBtn.onclick = () => history(undo, redo);
  redoBtn.onclick = () => history(redo, undo);
  function edit(change) {
    if (!writable || !root.isConnected) return;
    const before = raw;
    change();
    sync();
    if (before !== raw) {
      rememberRoomEdit(undo, { raw:before, state:saved() });
      redo.length = 0;
      undoBtn.disabled = false;
      redoBtn.disabled = true;
    }
    refresh();
  }
  function select(group, n, index, nextTab, focusPath) {
    mode = group;
    node = n;
    tab = nextTab || (["search","hot","npc","events","branches"].includes(mode) ? "events" : "props");
    rowIndex = index ?? n?.rowIndex ?? 0;
    if (focusPath) {
      const row = rows().findIndex(r => focusPath.startsWith(r.root+"."));
      if (row >= 0) rowIndex = row;
    }
    refresh();
    showPanel(focusPath);
    const active = tree.querySelector('[aria-pressed=true]');
    if (active && !filter.value) {
      const folder = active.closest("details");
      if (folder) folder.open = true;
      active.scrollIntoView({block:"nearest"});
    }
  }
  function locate(n, index) {
    for (const k of Object.keys(groups)) {
      const entry = data[k].find(x => x.c === n.c);
      if (entry) return select(k,entry,index);
    }
    notice("当前房间未找到这个对象。");
  }
  function refresh() {
    drawTree();
    if (node || mode) caption();
    if (visual) preview?.refresh();
    else {
      map?.refresh(trigger()?.IconRes || room.ResTrigger?.DefaultIcon);
      drawPlace();
    }
  }
  function drawTree() {
    const scroll = tree.scrollTop;
    const closed = new Set(Array.from(tree.querySelectorAll("details:not([open])"), x => x.dataset.group));
    tree.replaceChildren();
    const leaf = (target, group, n) => {
      const b = button(target, label(group,n), () => select(group,n), mode === group && n === node);
      b.dataset.group = group;
      if (group === "search") cost(b,n.item);
    };
    leaf(tree,"room");
    if (room.ResTrigger && !visual) leaf(tree,"image");
    if (room.Auido) leaf(tree,"music");
    for (const [group,title] of Object.entries(groups)) {
      const list = data[group];
      if (!list.length && !(group === "search" && !visual && data.owner)) continue;
      const section = document.createElement("details");
      section.dataset.group = group;
      section.open = !closed.has(group);
      section.innerHTML = `<summary>${title} <small>${list.length}</small></summary>`;
      tree.append(section);
      let branch;
      for (const n of list) {
        const i = n.path.match(/^Design\.value\.children\[(\d+)\]/)?.[1];
        const folder = scene.Design.value.children?.[i]?.name;
        if (folder !== branch && folder?.startsWith("Branch_")) {
          const header = document.createElement("small");
          header.className = "special-branch";
          header.textContent = folder.slice(7);
          section.append(header);
        }
        branch = folder;
        leaf(section,group,n);
      }
      if (group === "search" && writable && !visual) {
        const add = button(section,"添加搜索选项", () => promptSearch());
        add.className = "special-add";
        add.setAttribute("aria-label","添加搜索选项");
      }
    }
    if (hot.length) leaf(tree,"bind");
    applyFilter();
    tree.scrollTop = scroll;
  }
  function applyFilter() {
    const term = filter.value.trim().toLowerCase();
    for (const b of tree.querySelectorAll("button")) b.hidden = !b.textContent.toLowerCase().includes(term);
    for (const d of tree.querySelectorAll("details")) {
      d.hidden = !d.querySelector("button:not([hidden])");
      if (term && !d.hidden) d.open = true;
    }
  }
  filter.oninput = applyFilter;
  function cost(parent,item) {
    const count = item?.ActionCostLimit?.ActionCost;
    if (count == null) return;
    const badge = document.createElement("small");
    badge.textContent = count + " 点";
    badge.title = "行动力消耗";
    parent.append(badge);
  }

  function trigger() {
    return room.ResTrigger?.TriggerDatas?.[layer - 1];
  }
  function switchImage(i) {
    layer = i;
    map.refresh(trigger()?.IconRes || room.ResTrigger.DefaultIcon);
    drawPlace();
    if (mode === "image") showPanel();
  }
  function drawPlace() {
    const target = q(".special-place .special-content"), cover = q(".special-cover");
    const active = trigger(), images = room.ResTrigger;
    const ref = active?.RoomCoverRes?.Key ? active.RoomCoverRes : images?.DefaultRoomCover;
    if (cover.dataset.key !== (ref?.Key || "")) {
      cover.dataset.key = ref?.Key || "";
      cover.innerHTML = '<button class="show-background">正在读取背景…</button><div></div>';
      const image = cover.firstChild;
      image.title = "放大背景";
      meshPicture(image,ref,1013).then(()=>{
        if (!image.querySelector("img")) image.textContent = "暂无背景预览";
      });
      image.onclick = () => {
        const picture = image.querySelector("img");
        if (!picture) return;
        const dialog = document.createElement("dialog");
        dialog.className = "special-dialog";
        dialog.append(picture.cloneNode());
        button(dialog,"关闭",()=>dialog.close());
        root.append(dialog);
        dialog.onclose = () => dialog.remove();
        dialog.showModal();
      };
    }
    const versions = cover.lastChild;
    versions.replaceChildren();
    if (images?.TriggerDatas?.length) {
      button(versions,"默认画面",()=>switchImage(0),!layer);
      images.TriggerDatas.forEach((row,i)=>button(versions,row.ConfigChecks?.[0]?.ClueKey || "条件 " + (i+1),
        ()=>switchImage(i+1),layer === i+1));
    }
    const descriptions = data.scenario?.c.EventData.Scenario.Data.ScenarioDescriptions || [];
    const clue = active?.ConfigChecks?.[0]?.ClueKey;
    const line = (clue && descriptions.find(x => x.Checks?.length === 1 && x.Checks[0]?.ClueKey === clue))
      || descriptions.find(x => !x.Checks?.length) || descriptions[0];
    const scroll = target.scrollTop;
    target.innerHTML = `<div class="special-title"><strong>${esc(value(room.Localization_RoomName)||room.RoomKey)}</strong>
      <small>${room.InitHide ? "初始隐藏" : "初始可见"}</small></div>
      <p>${esc(value(line?.Value))}</p><h4>搜索场景 · ${data.search.length}</h4><div class="search-grid"></div>`;
    const grid = target.lastChild;
    for (const n of data.search) {
      const b = button(grid,label("search",n),()=>select("search",n),mode === "search" && node === n);
      b.className = "search-pick";
      cost(b,n.item);
    }
    if (!data.search.length)
      grid.textContent = data.owner ? "可在左侧添加搜索选项。" : "房间中还没有可设置搜索的节点。";
    if (data.doors.length) {
      target.insertAdjacentHTML("beforeend","<h4>相邻地点</h4>");
      for (const n of data.doors) button(target,label("doors",n),()=>select("doors",n),mode==="doors" && node===n);
    }
    target.scrollTop = scroll;
  }

  function promptSearch(remove = false) {
    const modal = document.createElement("dialog");
    modal.className = "special-dialog";
    modal.innerHTML = remove
      ? `<h3>删除“${esc(label(mode,node))}”和它的事件？</h3>`
      : '<h3>添加搜索选项</h3><label>新选项名称<input placeholder="例如，调查长椅"></label><p>默认消耗 1 点行动力，只扣一次。可以在“按钮与消耗”里修改。</p>';
    const input = modal.querySelector("input");
    button(modal,"取消",()=>modal.close());
    const submit = button(modal,remove?"删除":"添加",()=>{
      const owner = mode==="search" ? node : data.owner;
      let item;
      edit(()=>{
        if (remove) node.list.splice(node.i,1);
        else item = addRoomSearch(owner,input.value.trim() || "新搜索选项");
      });
      modal.close();
      data = specialRoomData(scene,nodes,hot);
      const next = remove ? data.search[0] : data.search.find(n=>n.item===item);
      filter.value = "";
      if (next) select("search",next);
      else select("room");
    });
    if (input) input.onkeydown = e => { if(e.key==="Enter" && !e.isComposing) submit.click() };
    root.append(modal);
    modal.onclose = () => modal.remove();
    modal.showModal();
  }
  function move(by) {
    const {list,i,item} = node;
    edit(()=>{ list.splice(i,1); list.splice(i+by,0,item) });
    data = specialRoomData(scene,nodes,hot);
    select("search",data.search.find(n=>n.item===item),0,"props");
  }
  function caption() {
    const heading = q(".special-caption");
    heading.innerHTML = `<small>${esc(room.RoomKey)}　›　${groups[mode] || "房间"}</small>
      <div class="special-title"><strong>${esc(label(mode,node))}</strong></div>`;
    cost(heading.lastChild,node?.item || node?.c);
    if (!["image","hot","search","events","npc","doors","texts","music","room"].includes(mode)) return;
    if (!rows().length && !(mode === "npc" && roomExtraRows(node.c,node.path).length)) return;
    const propTitle = ({search:"按钮与消耗",hot:"物件绑定",doors:"通行设置"})[mode] || "属性";
    button(heading, ["image","texts","room","music"].includes(mode) ? "条件" : "事件",
      ()=>{tab="events";showPanel()},tab==="events");
    button(heading,propTitle,()=>{tab="props";showPanel()},tab==="props");
  }
  function rows() {
    const condition = (list,base,title,check) => (list??[]).map((r,i)=>({
      group:"rule", root:base+"["+i+"]", r, title:title+(i+1), check,
    }));
    const path = node?.path;
    switch (mode) {
      case "image": {
        const row=trigger();
        return row ? [{r:row,root:"Room.value.ResTrigger.TriggerDatas["+(layer-1)+"]",check:"ConfigChecks",title:"切换画面的条件",group:"rule"}] : [];
      }
      case "room": return condition(room.RoomTipConfigData?.SwitchDatas,"Room.value.RoomTipConfigData.SwitchDatas","地点提示 ","Checks");
      case "music": return condition(room.Auido?.AudioTriggers,"Room.value.Auido.AudioTriggers","切换音乐 ","ConfigChecks");
      case "texts": return condition(node.c.EventData.Scenario.Data.ScenarioDescriptions,path+".EventData.Scenario.Data.ScenarioDescriptions","描述 ","Checks");
      case "search": return [{root:path,r:node.item,title:label(mode,node),steps:"Opts",check:"TagChecks",group:"story"}];
      case "branches": return [{root:path,r:node.item,title:label(mode,node),check:"Checks",group:"rule"}];
      case "bind": return [];
    }
    if (!node) return [];
    const list = roomEventRows(node.c,path);
    // The current button or trigger owns its event. Its steps are editable
    // here, but removing the root would leave a dangling interaction.
    for (const row of list) delete row.path;
    for (const row of list) if (row.group === "Triggers") {
      if (visual) row.title = visualTriggerTitle(row);
      else row.title = ({19:"点击大厅场景时",21:"消耗行动力时",22:"关闭地图时",23:"打开地图时",
        24:"到达这个地点时",25:"规则阶段切换后",26:"玩家切换房间时"})[row.r.Type] || row.title;
    }
    return list;
  }

  function showPanel(focusPath) {
    panel.replaceChildren();
    panel.scrollTop = 0;
    card = undefined;
    const entries = rows(), path = node?.path || "Room.value";
    const extras = ["npc","events","doors"].includes(mode) && roomExtraRows(node.c,path);
    if (!entries.length && !extras?.length) tab = "props";
    if (!entries[rowIndex]) rowIndex = 0;
    caption();
    const name = label(mode,node);
    const options = {
      path, name, objects:nodes, document:scene, focusPath, edit,
      jump(key, kind) {
        const found = nodes.find(n => kind === "npc" ? n.c.RoleKey === key : n.c.Key === key);
        if (found) locate(found);
        else notice("当前房间中没有找到这个对象。");
      },
    };
    function mount(list, focus) {
      card = document.createElement("div");
      panel.append(card);
      mountEventCard(card, {
        ...options, rows:list, readRows:list === entries ? rows : undefined,
        title:"事件流程", focusPath:focus || list[rowIndex]?.root,
        onRow(i) { rowIndex = i; preview?.refresh() },
      });
    }
    if (tab === "events") {
      if (entries.length) mount(entries, focusPath);
      if (extras?.length) {
        const box = document.createElement("details"), host = document.createElement("div");
        box.innerHTML = "<summary>" + roomExtraTitle(node.c, extras) + "</summary>";
        box.open = !entries.length || !!roomExtraTarget(extras,focusPath);
        panel.append(box);
        box.append(host);
        box.ontoggle = () => {
          if (box.open && !host.shadowRoot) mountRoomExtras(host,node.c,options);
        };
      }
      return;
    }

    const {element,field,enumeration,button:action,choices,audioFields} = scenePropertyControls(()=>panel,edit);
    const hint = text => element("small",text);
    const text = (label,slot,help) => field(label,slot,"InputText",{ help });
    const position = target => {
      field("横向位置",target,"x",{help:"数值越大，位置越靠右。"});
      field("纵向位置",target,"y",{help:"数值越大，位置越靠上。"});
    };
    if (mode === "room") {
      text("房间名称",room.Localization_RoomName,"玩家看到的名称。修改后，其他房间仍用原来的标识找到这里。");
      if (visual) {
        field("镜头大小",room,"CameraSize",{help:"数值越小，镜头离物件越近，看到的范围越小。"});
        position(room.CameraPos);
        field("不跟随目标",room,"IsNotSetCamTarget",{help:"开启后，进入房间时不为镜头设置跟随目标。"});
        if (room.PersonDialogKey) hint("引用的角色对话 · " + room.PersonDialogKey);
      } else {
        position(room.Position);
        field("初始隐藏",room,"InitHide",{help:"开局时隐藏这个地点，之后可以用剧情事件开放。"});
        field("未到访时显示图标",room,"ShowOnNotVisit",{help:"地点开放后，还没去过的玩家也能看到它的图标。"});
        enumeration("地点类型",room,"RoomType",[null,"小型场景","重要场景"],"重要地点在地图上会突出显示名称。");
        const tips = room.RoomTipConfigData, types = ["无","怪物","危险","重要","未知"];
        enumeration("默认提示",tips,"DefaultTipType",types,"没有满足其他条件时，地图上显示的提示。");
        tips?.SwitchDatas?.forEach((r,i)=>enumeration("条件提示 "+(i+1),r,"TipType",types,"在“条件”中查看这条提示何时出现。"));
      }
      field("允许从这里快速旅行",room,"IsActiveTransferMap",{help:sheetBook.field("IsActiveTransferMap")?.help});
    }
    if (mode === "music") {
      audioFields(room.Auido.DefaultAudio);
      room.Auido.AudioTriggers?.forEach((r,i)=>audioFields(r.Audio,i+1));
    }
    if (mode === "image") {
      hint("选择要预览的画面。游戏根据事件条件切换背景。");
      const r = room.ResTrigger;
      [null,...r.TriggerDatas || []].forEach((item,i) => {
        const b = button(panel,i ? "条件画面 "+i : "默认画面",()=>switchImage(i),i===layer);
        b.className = "special-layer";
        meshPicture(element("span","",b),item?.RoomCoverRes || r.DefaultRoomCover,1013);
      });
      const row = trigger() || r;
      const picture = (name,key,kind,help) => {
        const ref = row[key];
        if (ref) choices(name,"resource:"+ref.ReferenceType,kind,ref.Key,v=>edit(()=>{ref.Key=v}),help);
      };
      picture("房间背景",layer?"RoomCoverRes":"DefaultRoomCover","scene","这幅画面使用的背景。");
      picture("地点图标",layer?"IconRes":"DefaultIcon","marker","这个地点在地图上显示的图标。");
      field("背景上下偏移",r,"CoverYOffest",{help:"在游戏中上下移动背景，图片大小不变。"});
    }
    if (mode === "bind") {
      hint("左边是场景中的点击范围，右边是它触发的事件节点。");
      for (const b of hot) action(b.binding+" → "+b.label,()=>locate(b),true);
    }
    if (mode === "hot") {
      for (const b of hot) if (b.c === node.c) element("h4",b.binding+" → "+b.label);
      hint("玩家点击这个范围时，游戏检查绑定节点的事件条件。修改步骤不会移动点击范围。");
      action("查看全部绑定",()=>select("bind"),true);
    }
    const c = node?.c;
    if (mode === "doors") {
      const dest = map?.dest(node);
      if (dest) action("前往"+(dest.name || dest.key)+" ↗",dest.open,true);
      else if (c.TargetKey) hint("另一侧的门 · "+c.TargetKey);
      field("初始关闭",c,"IsDefaultClose",{help:"开启后，玩家需要等事件打开门才能通过。"});
      text("通行按钮名称",c.Localization_ButtonName,"从这里离开时看到的按钮名称。");
      text("通行说明",c.Localization_ButtonDes,"说明这个出口通向哪里。");
    }
    if (mode === "search") {
      text("按钮名称",node.item.Localization_ButtonName,"在“搜索场景”里看到的选项。");
      text("按钮说明",node.item.Localization_ButtonDes,"解释调查这个目标会做什么。");
      const bar = element("div");
      actionMove("上移",-1);
      actionMove("下移",1);
      button(bar,"删除",()=>promptSearch(true)).disabled = !writable;
      function actionMove(name,by) {
        button(bar,name,()=>move(by)).disabled = !writable || !node.list[node.i+by];
      }
    }
    if (mode === "texts") {
      const s = c.EventData.Scenario.Data;
      text("场景标题",s.ScenarioTitle,"进入这段场景时显示的标题。");
      s.ScenarioDescriptions?.forEach((r,i)=>text("描述 "+(i+1),r.Value,r.Checks?.length?"满足对应条件时显示这段文字。":"这段文字没有额外的显示条件。"));
    }
    if (mode === "npc") {
      text("显示名称",c.Localization_OverrideName,"留空时使用原名。");
      field("初次进入时隐藏",c,"IsHideCreate",{help:"进入房间时先隐藏这个人物。"});
      field("在规则模组中隐藏",c,"IsNoVisibleInRuleModule",{help:"在规则模组里不显示这个人物。"});
      if (c.RoleKey) hint("人物标识 · "+c.RoleKey);
    }
    if (mode === "events") {
      text("节点名称",c.NodeName,"方便在编辑时辨认这个事件。");
      if (c.Key) hint("事件标识 · "+c.Key);
    }
    const limit = (node?.item || c)?.ActionCostLimit;
    if (limit) {
      element("h4","行动力");
      field("每次消耗",limit,"ActionCost",{integer:true,help:"每次操作要扣除多少点行动力。"});
      field("最多扣费次数",limit,"LimitCount",{integer:true,help:"达到次数后不再扣费。填 0 表示每次都可以扣费。"});
      mount([{group:"rule",root:path+".ActionCostLimit",r:limit,title:"满足条件时不消耗行动力",check:"NoCostChecks"}],focusPath);
    }
    sheetArt.mount(panel);
  }

  if (moduleFile)
    button(q(".special-rail"), visual ? "模组总览 ↗" : "模组规则 ↗", () => openStoryFile(moduleFile));
  if (visual) {
    preview = mountVisualRoom(q(".special-stage"),{
      scene, buttons:hot, select:locate, state:()=>({node,rowIndex,mode}),
      route(option) {
        if (tab !== "events") { tab="events";showPanel() }
        card?.selectAnswer(option);
      },
    });
  } else {
    map = mountMeshMap(q(".map-host"),{
      room,nodes,select,
      edit(change) {
        edit(change);
        if (mode === "room") showPanel();
      },
    });
  }
  function initial() {
    const target = project?.eventFocus?.path;
    if (target) {
      for (const [base,key] of [["Auido.AudioTriggers","music"],["RoomTipConfigData.SwitchDatas","room"],
        ["ResTrigger.TriggerDatas","image"]]) {
        if (target.startsWith("Room.value."+base+"[")) {
          if (key === "image") layer = Number(target.match(/\[(\d+)\]/)?.[1]) + 1;
          delete project.eventFocus;
          return select(key,undefined,0,"events",target);
        }
      }
      const match = specialRoomTarget(data,target);
      if (match) {
        delete project.eventFocus;
        return select(match.mode,match.node,0,match.tab,target);
      }
    }
    const restored = data[state.mode]?.find(n=>n.path===state.path);
    if (restored || state.mode === "room" || (state.mode === "image" && room.ResTrigger) ||
      (state.mode === "music" && room.Auido) || (state.mode === "bind" && hot.length)) {
      layer = room.ResTrigger?.TriggerDatas?.[state.layer-1] ? state.layer : 0;
      select(state.mode,restored,state.rowIndex,state.tab);
      tree.scrollTop = state.scroll;
    } else if (hot.length) select("hot",data.hot[0]);
    else if (!visual && data.search.length) select("search",data.search[0]);
    else select("room");
  }
  initial();
  return () => {
    map?.dispose();
    preview?.dispose?.();
    return restoring || saved();
  };
}
