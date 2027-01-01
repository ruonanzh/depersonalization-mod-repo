// The editor and renderer use world units. Players enter pixels from the top left.
function areaCoords(item) {
  const p = areaPoint(item.object, item.c);
  return p && { x: +(320+p.x*100).toFixed(3), y: +(180-p.y*100).toFixed(3) };
}
function moveAreaPoint(item, x, y) {
  const {object, c} = item;
  if (c.UseCustomPoint) {
    Object.assign(c.TarUIPos ??= { z:0 }, { x:+(x*100).toFixed(3), y:+(y*100).toFixed(3) });
  } else {
    moveSceneObject(object,x,y);
    object.position = positionInRoot({x:0,y:0,z:0},object.ancestors);
  }
}
function setAreaMode(item, custom) {
  const p = item.object.position;
  item.c.UseCustomPoint = custom;
  if (custom && p) moveAreaPoint(item,p.x,p.y);
}
function areaTrip(power) {
  const visited = new Set();
  return {
    remaining:power,
    cost(item) {
      return visited.has(item) && !item.c.IsRepeatConsume ? 0 : Math.max(0,item.c.Consume || 0);
    },
    enter(item) {
      const cost = this.cost(item);
      if (cost > this.remaining) return;
      visited.add(item);
      this.remaining -= cost;
      return cost;
    },
  };
}
async function areaImage(ref) {
  if (!ref?.Key) return;
  const file = await query("get_image",JSON.stringify({type:ref.ReferenceType || 1020,key:ref.Key}));
  if (!file?.data) return;
  const image = new Image();
  image.src = "data:" + file.mime + ";base64," + file.data;
  await image.decode();
  return image;
}

function areaScopeGroups(data) {
  const root = data.Design.value;
  const config = root.components.find(c => gameTypeName(c.__type) === "MapRoomDesignRoot");
  const refs = designBranches(config,0,new Map());
  const groups = [];
  for (const node of root.children || []) {
    const id = findSceneTransform(node.components)?._ES3Ref;
    const index = refs.get(id)?.index;
    if (id && (index != null || id === config?.Common?._ES3Ref))
      groups.push({id, branch:index, title:index == null ? "所有分支共用" : "分支 " + index});
  }
  return groups;
}
function areaScopeSelect(groups, current) {
  return '<label>所属分支<select aria-label="所属分支">' + groups.map(g =>
    '<option value="' + esc(g.id) + '"' + (g.id === current ? " selected" : "") + '>' + esc(g.title) + '</option>'
  ).join("") + '</select></label><small>共用地点会出现在各分支中。</small>';
}
function mountAreaPoint(inspector, item, { show, moveGroup, enableDirect }) {
  const c = item.c, obj = item.object;
  const host = inspector.querySelector(".area-position");
  const at = areaCoords(item);
  const groups = areaScopeGroups(model.scene);
  const own = obj.parent?.transform?._ES3Ref;
  const scope = groups.some(g=>g.id === own) && groups.length > 1;
  host.innerHTML = (at ?
    '<div class="area-xy">' + ["x","y"].map(axis =>
      '<label>'+axis.toUpperCase()+'<input aria-label="地图'+(axis==="x"?"横":"纵")+'坐标" type="number" step="any" value="'+at[axis]+'"></label>'
    ).join("") + '</div>' : "") +
    '<label><input type="checkbox" class="custom">单独指定玩家标记的位置</label>' +
    '<small>从底图左上角算起，向右、向下增大。开启后只移动标记，关闭后回到地点所在位置。</small>' +
    (scope ? areaScopeSelect(groups,own) : "") +
    '<label><input type="checkbox" class="enabled">启用地点</label>';
  for (const input of host.querySelectorAll("input,select")) input.disabled = !writable;
  const [x,y] = host.querySelectorAll("input[type=number]");
  if (at) x.onchange = y.onchange = () => {
    try {
      if (x.value && y.value) {
        moveAreaPoint(item,(x.valueAsNumber-320)/100,(180-y.valueAsNumber)/100);
        sync();
      }
    } catch (e) { notice(e.message); }
    const pos = areaCoords(item);
    x.value = pos.x;
    y.value = pos.y;
  };
  const custom = host.querySelector(".custom"), enabled = host.querySelector(".enabled");
  custom.checked = !!c.UseCustomPoint;
  custom.onchange = () => { setAreaMode(item,custom.checked); sync(); show(); };
  enabled.checked = obj.node.active !== false;
  enabled.onchange = () => { obj.node.active = enabled.checked; sync(); };
  const select = host.querySelector("select");
  if (select) select.onchange = () => moveGroup(item,groups[select.selectedIndex]);
  const links = inspector.querySelector(".area-links");
  const hasRoute = c.OptionsDatas?.some(g=>g.EType===3 && g.Options?.length);
  if (!hasRoute && !c.EnterRoomOpt?.RoomKey && !item.row.EnterRoomOpt && c.EnterRoomOpt?.Target_Role) {
    const button = document.createElement("button");
    button.textContent = "设置直接跳转";
    button.disabled = !writable;
    button.onclick = () => enableDirect(item);
    links.before(button);
  }
  if (c.EnterRoomOpt?.RoomKey && hasRoute)
    links.insertAdjacentHTML("beforebegin","<small>先执行前往事件，再处理直接跳转。</small>");
  // Map opening is a transfer-map trigger. Keep unknown values already in the file.
  for (const field of inspector.querySelectorAll('[data-path="Nodes[].OptionsDatas[].EType"] select'))
    for (const option of [...field.options])
      if (!option.selected && !["1","3"].includes(option.value)) option.remove();
}

function areaBackdrop(el, index = -1, redraw, syncShelf) {
  const picker = document.createElement("select");
  picker.setAttribute("aria-label","预览背景");
  el.querySelector(".bar .settings").before(picker);
  const name = i => i < 0 ? "默认背景" : "条件背景 " + (i+1);
  let image, last, selected;
  const message = text => { el.querySelector(".message").textContent = text; };
  function refresh() {
    const r = model.scene.Room.value, list = r.MapBgTrigger?.TriggerDatas ?? [];
    if (index >= list.length) index = -1;
    if (picker.length !== list.length+1) {
      picker.replaceChildren(new Option(name(-1),-1));
      list.forEach((_,i) => picker.add(new Option(name(i),i)));
      picker.hidden = !list.length;
    }
    picker.value = String(index);
    selected?.();
    const ref = areaBackground(r,index);
    const note = !r.MapBgTrigger && r.MapBgRes ? "旧版底图，仅供定位参考。" :
      name(index) + (list.length ? " · 手动预览，不判断存档条件。" : " · 640 × 360");
    const id = JSON.stringify([ref?.ReferenceType,ref?.Key]);
    if (id === last) {
      if (image) message(note);
      return;
    }
    last = id;
    image = null;
    redraw();
    message("正在读取底图…");
    areaImage(ref).catch(()=>null).then(img => {
      if (last !== id || !el.isConnected) return;
      image = img;
      message(img ? note : "未读到底图。仍可编辑地点，或点击「编辑地图底图」选择图片。");
      redraw();
    });
  }
  picker.onchange = () => {
    index = +picker.value;
    refresh();
  };
  function mount(inspector,show,edit) {
    const host = inspector.querySelector(".area-background"), r = model.scene.Room.value;
    if (!r.MapBgTrigger) {
      host.innerHTML = '<p>旧版图片仅供定位参考。设置默认背景后才会使用新版地图背景，旧图片会保留。</p><button>设置默认背景</button>';
      host.querySelector("button").disabled = !writable;
      host.querySelector("button").onclick = () => {
        r.MapBgTrigger = {DefaultMapBg:{ReferenceType:1020,Key:r.MapBgRes?.Key || ""},TriggerDatas:[]};
        edit(null,model.encode(),"structure");
      };
      return;
    }
    host.innerHTML = '<small>游戏从上到下检查条件，使用第一张符合条件的底图。没有符合条件的背景时使用默认背景。</small>';
    selected = () => {
      if (!host.isConnected) return;
      const ref = areaBackground(r,index);
      inspector.useAsset = ref && {label:name(index),type:1020,key:ref.Key,replace(key) {
        if (!writable || showInvalidRow()) return false;
        Object.assign(ref,{ReferenceType:1020,Key:key});
        sync();
        inspector.usedAsset(key);
        show();
      }};
      for (const b of inspector.querySelectorAll("[data-background]"))
        b.setAttribute("aria-pressed",String(+b.dataset.background === index));
      syncShelf();
    };
    function option(field,i) {
      if (!field) return;
      const b = document.createElement("button");
      b.dataset.background = i;
      b.textContent = "在画布预览 · " + name(i);
      b.onclick = () => { picker.value = String(i); picker.onchange(); };
      field.prepend(b);
    }
    option(inspector.querySelector('[data-path="MapBgTrigger.DefaultMapBg"]'),-1);
    for (const entry of inspector.querySelectorAll('[data-path="MapBgTrigger.TriggerDatas[]"]'))
      option(entry,Number(entry.parentElement.dataset.index));
    selected();
  }
  return {get index(){return index;},get image(){return image;}, refresh, mount,
    draw(ctx,x,y,s) {
      if (!image) return;
      ctx.save();
      ctx.imageSmoothingEnabled = s < 100;
      ctx.drawImage(image,x-3.2*s,y-1.8*s,6.4*s,3.6*s);
      ctx.restore();
    },
  };
}

function previewAreaMap(places,label,branch,backdrop,choose) {
  const room = model.scene.Room.value;
  const dialog = document.createElement("dialog");
  dialog.className = "special-dialog area-game";
  dialog.setAttribute("aria-label","游戏预览");
  dialog.innerHTML = '<header><strong>游戏预览 · 分支 '+branch+'</strong><select aria-label="预览地点范围"><option>含有条件的地点</option><option>仅无条件地点</option></select>' +
    '<button class="restart">重置预览</button><button class="back">返回编辑</button></header>' +
    '<div class="area-board"><div class="area-visual"><i aria-label="玩家位置"></i></div><aside><strong></strong><nav></nav><div class="desc"></div>' +
    '<button class="primary">前往</button></aside></div><div class="area-result"></div>' +
    '<footer><button>编辑此地点</button><small>只模拟行动力。未读取存档，不执行剧情。切换底图请返回编辑。</small></footer>';
  document.body.append(dialog);
  const q = s=>dialog.querySelector(s), stage = q(".area-visual"), marker = q("i");
  if (backdrop.image) stage.prepend(backdrop.image.cloneNode());
  const visible = () => places.filter(p=>p.object.node.active !== false &&
    (!q("select").selectedIndex || !p.c.DisplayChecks?.length));
  let current,trip;
  function render(log) {
    const view = visible(), c = current?.c;
    q("aside strong").textContent = "行动力　" + trip.remaining;
    q("nav").replaceChildren();
    for (const p of view) {
      const b = document.createElement("button");
      b.textContent = label(p) + (p.c.DisplayChecks?.length ? " · 有条件" : "") + (trip.cost(p) ? "　−"+trip.cost(p) : "");
      b.setAttribute("aria-pressed", p===current);
      b.onclick = () => {
        if (p === current) return;
        current = p;
        render("选中地点");
        describe(1);
      };
      q("nav").append(b);
    }
    const pos = current && areaCoords(current);
    marker.hidden = !pos;
    if (pos) {
      marker.style.left = pos.x/6.4+"%";
      marker.style.top = pos.y/3.6+"%";
    }
    const short = c?.NodeType === 2 ? "可购买物品" : c?.NodeType === 3 ?
      (c.NextMapKey ? "关联地图 · "+c.NextMapKey : "") : c?.IsRepeatedly ? "可重复进入" : "仅可进入一次";
    q(".desc").textContent = c ? [short,c.AddExtraTips?.InputText].filter(Boolean).join(" · ") : "请选择地点";
    const low = current && trip.cost(current) > trip.remaining;
    q(".primary").disabled = !current || low;
    q(".primary").textContent = low ? "行动力不足" : "前往";
    q("footer button").disabled = !current;
    q(".area-result").textContent = log;
  }
  function describe(type) {
    const host = q(".area-result"), c = current.c;
    for (const group of c.OptionsDatas ?? []) {
      if (group.EType !== type) continue;
      const row = {r:group,root:"event",title:"地点事件",check:"Checks",steps:"Options",group:"map"};
      const model = eventModel([row],eventReferences(),[]);
      const steps = document.createElement("p");
      steps.textContent = [...(group.Checks || []).map(k=>model.condition(k)),...row.node.children.map(n=>n.label)].join(" → ");
      host.append(steps);
    }
    if (type === 3) mountAreaLinks(host.appendChild(document.createElement("div")),current);
  }
  q(".primary").onclick = () => {
    const cost = trip.enter(current);
    if (cost == null) return;
    render("前往「"+label(current)+"」 · 消耗 "+cost+" 点行动力。以下是可能触发的内容。");
    describe(3);
  };
  function restart() {
    trip = areaTrip(project?.first("Module",room.ModuleKey)?.movePower ?? 5);
    current = visible().find(p=>p.c.IsStartNode);
    render(current ? "自动选中初始地点，不触发选中事件。" : "请选择要前往的地点。");
  }
  q("select").onchange = () => {
    if (!visible().includes(current)) current = null;
    render("按所选范围显示地点。");
  };
  q(".restart").onclick = restart;
  q(".back").onclick = () => dialog.close();
  q("footer button").onclick = () => { dialog.close(); choose(current); };
  dialog.onclose = () => dialog.remove();
  restart();
  dialog.showModal();
}
