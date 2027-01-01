// Pair by slot, then follow the reference into the editable tree. SceneList and
// NodeList can both contain embedded copies with different names.
function visualRoomButtons(scene, nodes) {
  const objects = sceneObjects({Design:scene.Design}, 0);
  const byId = new Map(objects.filter(o => o.node._ES3Ref).map(o => [o.node._ES3Ref, o]));
  const controls = [];
  for (const {parts} of objects) for (const link of parts) {
    if (!link.__type?.startsWith("SceneObjectBindComponent,")) continue;
    for (const [i, ref] of (link.NodeList || []).entries()) {
      const node = ref?._ES3Ref && nodes.find(n => n.c._ES3Ref === ref._ES3Ref);
      if (!node) continue;
      const frame = byId.get(link.SceneList?.[i]?._ES3Ref);
      const object = objects.find(o => o.parts.includes(node.c));
      const sprite = frame?.parts.find(p => p.__type?.startsWith("UnityEngine.SpriteRenderer,"));
      const collider = node.parts.find(p => p.__type?.startsWith("UnityEngine.BoxCollider,"));
      const rowIndex = roomEventRows(node.c, node.path).findIndex(r => r.group === "Triggers" && r.r.Type === 3);
      controls.push({
        ...node, label:node.name, binding:frame?.node.name || link.SceneList?.[i]?.name || "未找到绑定框",
        rowIndex:Math.max(0,rowIndex), box:visualBounds(frame,sprite) || visualBounds(object,collider),
      });
    }
  }
  return controls;
}

function visualBounds(object, shape) {
  if (!object || !shape?.size) return;
  const size = shape.size, center = shape.center || {x:0,y:0};
  const corners = [-1,1].flatMap(dx => [-1,1].map(dy => positionInRoot({
    x:center.x + dx*size.x/2, y:center.y + dy*size.y/2, z:0,
  }, object.ancestors)));
  if (corners.some(p => !p)) return;
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  return {x:(Math.max(...xs)+Math.min(...xs))/2, y:(Math.max(...ys)+Math.min(...ys))/2,
    width:Math.max(...xs)-Math.min(...xs), height:Math.max(...ys)-Math.min(...ys)};
}

function visualRecord(row) {
  if (row.group !== "Triggers" || row.r.Type !== 3) return;
  const check = row.r[row.check]?.find(c=>c.__type?.startsWith("RecordCheck,") && [0,1].includes(c.State));
  if (!check) return;
  const key = check.Type===0 ? check.ElementKey : check.Type===2 ? check.PlayerRecordKey :
    (check.UseCustomWorldKey && check.CustomWorldKey) || check.WorldKey;
  if (!key) return;
  const action = key.endsWith("成功") ? key.slice(0,-2) : "";
  return {key,state:check.State,label:action ? (check.State?"未":"已")+action : key+(check.State?"未记录":"已记录")};
}

function visualTriggerTitle(row) {
  if (row.group!=="Triggers" || row.r.Type!==3) return row.title;
  const record=visualRecord(row);
  return "点击按钮时" + (record ? " · " + record.label : "");
}

function visualRoomPreview(node,rowIndex) {
  const rows = roomEventRows(node.c,node.path);
  const row = rows[rowIndex];
  if (!row) return {choices:[],conditions:[],variants:[]};
  const {nodes} = eventModel([row],eventReferences(),[]);
  const conditions = nodes.filter(n => n.kind==="cond" && n.par.kind==="root").map(n=>n.label);
  const choices = nodes.filter(n=>n.kind==="branch" && n.par.kind==="choice");
  // Only offer a preview toggle for real click triggers with complementary record checks.
  const variants = rows.flatMap((r,i)=>{
    const record=visualRecord(r);
    return record?[{i,...record}]:[];
  });
  const pair = variants.length===2 && variants[0].key===variants[1].key && variants[0].state!==variants[1].state;
  const first = nodes.find(n=>["line","test","choice","dice"].includes(n.kind));
  const line = first?.kind === "line" ? first.detail : undefined;
  return {line,choices,conditions,variants:pair?variants:[]};
}

// A visual room may switch between two pictures through Trans_Nodes.
// Include the dormant sprite in a private preview, never enable it in the ES3.
function visualSceneDraft(scene, buttons) {
  const objects=sceneObjects({Design:scene.Design},0);
  const at=ref=>ref?._ES3Ref && objects.find(o=>o.node._ES3Ref===ref._ES3Ref);
  for(const {c} of buttons){
    if(c.Trans_Nodes?.length!==2) continue;
    const pictures=c.Trans_Nodes.map(at);
    if(!pictures.every(o=>o?.parts.some(p=>p.__type?.startsWith("UnityEngine.SpriteRenderer,")))) continue;
    const base=pictures.find(o=>o.on), alt=pictures.find(o=>o.node.active===false);
    if(!base||!alt) continue;
    const copy=structuredClone(scene);
    sceneObjects({Design:copy.Design},0).find(o=>o.trail===alt.trail).node.active=true;
    return {source:JSON.stringify(copy),base:base.trail,alt:alt.trail};
  }
  return {};
}

function mountVisualRoom(host,{scene,buttons,select,state,route}) {
  const room=scene.Room.value;
  const targets=buttons.slice();
  // An exit can have its own click trigger and collider without a frame binding.
  for(const node of roomStoryNodes(scene.Design?.value)){
    if(buttons.some(b=>b.c===node.c))continue;
    const rowIndex=roomEventRows(node.c,node.path).findIndex(r=>r.group==="Triggers" && r.r.Type===3);
    if(rowIndex<0)continue;
    const obj=sceneObjects(scene,0).find(o=>o.parts.includes(node.c));
    const box=visualBounds(obj,node.parts.find(c=>c.__type?.startsWith("UnityEngine.BoxCollider,")));
    if(box)targets.push({...node,rowIndex,box,label:node.name.replace(/^Node_/,"")});
  }
  host.innerHTML=`<section class="visual-room">
    <div class="visual-title"><strong>互动预览</strong><button class="visual-mark" aria-pressed="true">显示范围</button>
    <button class="visual-picture" title="查看互动切换的另一张图片。只改变预览。" hidden>切换画面</button><button class="visual-zoom">放大</button></div>
    <div class="visual-frame"><canvas width="1280" height="720" aria-label="房间画面"></canvas>
      <span class="visual-status">正在读取房间画面…</span>
      ${targets.map((b,i)=>b.box?`<button class="visual-hit" data-target="${i}" title="${esc(b.label)}" aria-label="${esc(b.label)}"><span>${i<buttons.length?i+1:esc(b.label)}</span></button>`:"").join("")}
    </div>
    <nav>${buttons.map((b,i)=>`<button data-target="${i}"><span>${i+1}</span>${esc(b.label)}</button>`).join("")}</nav>
    </section><section class="visual-condition"></section><dialog class="visual-large"></dialog>`;
  const q=s=>host.querySelector(s), frame=q(".visual-frame"), dialog=q(".visual-large"),
    canvas=q("canvas"), status=q(".visual-status"), panel=q(".visual-condition"),
    mark=q(".visual-mark"), picture=q(".visual-picture"), section=q(".visual-room");
  const images=new Map(), draft=visualSceneDraft(scene,buttons);
  let sprites=[], alternate=false, disposed=false, activeVariant;
  const alive=()=>!disposed && host.isConnected;
  const controls=Array.from(host.querySelectorAll("[data-target]"));
  for(const el of controls)el.onclick=()=>{
    const b=targets[el.dataset.target];
    select(b,activeVariant?.c===b.c ? activeVariant.index : b.rowIndex);
  };
  mark.onclick=()=>{
    const hidden=frame.classList.toggle("visual-clear");
    mark.setAttribute("aria-pressed",String(!hidden));
  };
  picture.onclick=()=>{
    alternate=!alternate;
    picture.setAttribute("aria-pressed",String(alternate));
    picture.textContent=alternate?"还原画面":"切换画面";
    draw();
  };
  const zoom=q(".visual-zoom");
  zoom.onclick=()=>{
    if(dialog.open)return dialog.close();
    dialog.append(section);
    zoom.textContent="缩小";
    dialog.showModal();
  };
  dialog.onclose=()=>{host.prepend(section);zoom.textContent="放大"};
  function draw(){
    const ctx=canvas.getContext("2d");
    const w=canvas.width,h=canvas.height,scale=h/((room.CameraSize>0?room.CameraSize:3)*2);
    const x=w/2-(room.CameraPos?.x||0)*scale, y=h/2+(room.CameraPos?.y||0)*scale;
    ctx.clearRect(0,0,w,h);
    for(const l of sprites){
      if(l.trail===(alternate?draft.base:draft.alt) && draft.alt)continue;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(scale,-scale);
      ctx.transform(...l.matrix);
      ctx.globalAlpha=l.alpha;
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(images.get(l.image),0,0,l.width,l.height);
      ctx.restore();
    }
    for(const el of frame.querySelectorAll("[data-target]")){
      const b=targets[el.dataset.target].box;
      Object.assign(el.style,{left:(x+b.x*scale)*100/w+"%",top:(y-b.y*scale)*100/h+"%",
        width:b.width*scale*100/w+"%",height:b.height*scale*100/h+"%"});
    }
  }
  async function load(){
    try{
      if(!canApply)return;
      const result=await query("room_scene",{branch:0,source:draft.source??raw});
      if(!alive()||!result)return;
      const layers=result.layers.filter(l=>l.image && l.matrix);
      await fetchScenePictures(layers,images,alive);
      if(!alive())return;
      sprites=layers.filter(l=>images.has(l.image)).sort((a,b)=>compareSceneDepth(a.depth,b.depth,a.y,b.y));
      picture.hidden=!draft.alt || !sprites.some(l=>l.trail===draft.alt);
      draw();
    }catch{
      // Button bindings and events are still available offline.
    }finally{
      status.hidden=sprites.length>0;
      status.textContent="暂无房间画面，可继续查看节点和事件。";
    }
  }
  function refresh(){
    const {node,rowIndex=0}=state();
    for(const el of controls)
      el.setAttribute("aria-pressed",String(targets[el.dataset.target].c===node?.c));
    draw();
    if(!node?.c?.EventData){
      panel.textContent=buttons.length?"点选画面中的按钮，查看触发条件和剧情。":"这间房没有绑定互动按钮。可在左侧选择已有事件。";
      return;
    }
    const {line,choices,conditions,variants}=visualRoomPreview(node,rowIndex);
    if(variants.length)activeVariant={c:node.c,index:rowIndex};
    const label=node.label||node.name;
    const summary=line || (choices.length ? "点击回答可定位到对应分支。" : "在右侧查看完整事件。");
    const branches=choices.map(({label,par},i)=>{
      const parent=par.par;
      let title="";
      if(parent.kind==="branch" && choices[i-1]?.par!==par){
        const checks=parent.par?.checks??[];
        title="<small>"+esc([parent.label,...checks.map(n=>n.label)].join(" · "))+"</small>";
      }
      return title+'<button class="visual-option">'+esc(label)+'</button>';
    }).join("");
    panel.innerHTML=`<div><strong>条件预览</strong>${variants.map(v=>`<button class="visual-variant" data-row="${v.i}" aria-pressed="${rowIndex===v.i}">${esc(v.label)}</button>`).join("")}</div>
      <article><b>${esc(label)}</b>${conditions.length?`<small>${esc(conditions.join("、"))}</small>`:""}
      <p>${esc(summary)}</p>${branches}</article>
      <small>只预览事件内容，不执行步骤，也不改变游戏记录。</small>`;
    for(const el of panel.querySelectorAll(".visual-variant"))
      el.onclick=()=>select(node,Number(el.dataset.row));
    panel.querySelectorAll(".visual-option").forEach((el,i)=>{el.onclick=()=>route(choices[i].raw)});
  }
  refresh();
  load();
  return {refresh,dispose(){disposed=true;images.clear();}};
}
