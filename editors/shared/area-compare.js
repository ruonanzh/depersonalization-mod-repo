function areaCompareData(scene, branch) {
  const room = scene.Room.value;
  const { places } = transferNodes(sceneObjects({ Design:scene.Design }, branch), undefined, true);
  const rows = places.filter(p => p.object.node.active !== false);
  for (const [i,p] of rows.entries()) {
    p.name = p.c.NodeName?.InputText || p.c.Key || "";
    p.number = i + 1;
  }
  const stacks = transferStacks(rows, true).map(group => group.map(({object,c,name,number}) =>
    ({ ...areaPoint(object,c), name, number })));
  const pins = mapPinLayout(stacks).filter(p => p.x >= 0 && p.x <= 640 && p.y >= 0 && p.y <= 360);
  return { room, ref:areaBackground(room), rows, pins };
}

async function openAreaCompare(branch, backgroundImage) {
  const draft = areaCompareData(model.scene, branch);
  const saved = changed && sheetDefinition.open(initial).scene;
  const previous = saved && transferBranches(saved).some(b => b.BranchId === branch) && areaCompareData(saved,branch);
  const panels = previous ? [previous,draft] : [draft];
  const dialog = document.createElement("dialog");
  dialog.className = "special-dialog area-compare" + (previous ? "" : " single");
  dialog.setAttribute("aria-label","Agent 预览");
  const title = p => p === previous ? "上次保存" : changed ? "当前草稿" : "已保存的地图";
  dialog.innerHTML = '<header><strong>Agent 预览 · ' + esc(draft.room.RoomKey) + ' · 分支 ' + branch +
    '</strong><button>返回编辑</button></header><div class="compare-pair">' +
    panels.map(p => '<div><b>' + title(p) + '</b>　' + p.rows.length + ' 个地点 · 图内 ' + p.pins.length +
      ' 处位置<canvas width="640" height="360" aria-label="' + title(p) + '"></canvas><small></small></div>').join("") +
    '</div><p>只显示已启用的地点，包含有显示条件的地点。这里不读取存档。' +
    (changed ? "保存后，Agent 才能读到当前草稿。" : "") +
    '</p><table><thead><tr><th>地点</th><th>横坐标，纵坐标</th><th>定位方式</th><th>可前往的房间</th></tr></thead><tbody>' +
    draft.rows.map(p => {
      const at = areaCoords(p);
      const rooms = mapTravel({ components:[p.c] }).map(({ key }) => projectRows("room",key)[0]?.name || key);
      return '<tr><td>' + p.number + '　' + esc(p.name) + '</td><td>' + (at ? at.x + "，" + at.y : "—") +
        '</td><td>' + (p.c.UseCustomPoint ? "单独指定" : "跟随地点") + '</td><td>' +
        esc([...new Set(rooms)].join("、") || "—") + '</td></tr>';
    }).join("") + '</tbody></table>';
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  const current = backgroundImage || await areaImage(draft.ref).catch(() => null);
  for (const [i,canvas] of dialog.querySelectorAll("canvas").entries()) {
    const { room, ref, pins } = panels[i];
    const image = ref?.Key === draft.ref?.Key ? current : await areaImage(ref).catch(() => null);
    canvas.nextElementSibling.textContent = !image ? "未读到底图，仅显示地点。" :
      room.MapBgTrigger ? "默认背景" : "旧版底图，仅供参考。";
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#192f30";
    ctx.fillRect(0,0,640,360);
    if (image) ctx.drawImage(image,0,0,640,360);
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    for (const {x,y,label,labelWidth,center,labelTop} of pins) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(Math.PI/4);
      ctx.strokeStyle = "#ffefb8";
      ctx.lineWidth = 2;
      ctx.fillStyle = "#104c4b";
      ctx.fillRect(-9,-9,18,18);
      ctx.strokeRect(-9,-9,18,18);
      ctx.restore();
      ctx.fillStyle = "#171812e8";
      ctx.fillRect(center-labelWidth/2,labelTop,labelWidth,24);
      ctx.fillStyle = "#fff9e4";
      ctx.fillText(label,center,labelTop+17);
    }
  }
}
