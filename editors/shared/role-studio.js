"use strict";
function placeRoleFrame(width, height, bounds, x, y, ground) {
  return [
    Math.max(-bounds.left, Math.min(width - bounds.right, Math.round(x))),
    ground ? height - bounds.bottom : Math.max(-bounds.top, Math.min(height - bounds.bottom, Math.round(y))),
  ];
}

const roleStudio = (() => {
  const notes = {
    idle: "人物停下时的常用姿势，比如站着呼吸、偶尔眨眼。战斗中如果没有「战斗待机」，也会用这个动作。",
    walk: "人物走路时播放。如果为行走指定了其他动作，游戏会先用指定的动作。没有指定且缺少「行走」时，游戏会尝试播放「通用移动」。",
    run: "人物跑步时播放。如果为奔跑指定了其他动作，游戏会先用指定的动作。没有指定且缺少「奔跑」时，游戏会尝试播放「通用移动」。",
    move: "走路和跑步先用各自指定的动作。没指定时，走路用「行走」，跑步用「奔跑」。缺少对应动作时，改用「通用移动」。",
    sit: "让人物坐下。可以把它设为房间里人物的初始动作，让玩家进门就看见他坐在椅子上。",
    sleep: "让人物做出睡着的样子。可以在房间里让人物一开始就睡着，也可以在剧情中指定何时入睡。",
    vertigo:
      "用摇晃、眼冒金星等表现眩晕。可以在剧情或战技中指定播放。眩晕持续多久、能否行动，由状态效果决定。",
    battle_idle:
      "人物在战斗中等待行动时，可以摆出戒备姿势。如果没有这个动作，游戏会改用普通「待机」。",
    attack: "人物近身攻击时的动作，比如挥剑或突刺。普通攻击可以用它。战技也可以指定其他动作。",
    shoot: "表现瞄准和射击。可以在远程战技里指定播放。实际射程和伤害由战技决定。",
    magic: "人物施法时的动作，比如举手念咒。法术可以调用这个动作。法术的效果和目标在法术里设置。",
    throw:
      "表现人物把东西扔出去的动作。可以在投掷类战技中指定播放。想表现不同的投掷姿势，可以另选投掷变体。",
    brawl:
      "表现出拳、踢腿等徒手攻击。可以在相应的战技中指定播放，让徒手动作和持武器的攻击看起来不同。",
    hit: "人物挨打时的短暂反应，比如向后仰。游戏播放受击效果时会尝试播放它。动作本身不会让人物掉血。",
    death:
      "人物死亡时播放的倒地动作。想让人物在剧情里暂时倒下，可以改用「特殊倒地」，保留原来的死亡动作。",
    sp_idle: "额外的待机姿势，比如低头看表。可以在剧情里指定播放，平时仍保留原来的「待机」。",
    sp_move:
      "额外的移动姿势，比如弯腰潜行。在行走或奔跑设置中指定它，人物才会在对应的移动中使用它。",
    sp_walk:
      "另一种走路姿势，比如踮脚走。可以在行走设置中指定它。只添加这个动作，人物仍按原来的方式走路。",
    sp_run: "另一种跑步姿势，比如负伤奔跑。可以在奔跑设置中指定它。只添加这个动作不会改变跑速。",
    sp_sit: "另一种坐姿，比如坐着看表。可以在房间或剧情里指定它，和普通「坐下」分开使用。",
    sp_death:
      "另一种倒地姿势，比如向侧面倒下。可以在剧情中指定播放。只添加它不会替换原来的「倒地」。",
    coma: "原版部分人物用它表现昏迷。它不在游戏预设表里。可以在房间或剧情中指定播放。",
  };
  let positioning = false,
    selectedTab = "动作制作",
    framesOpen = false;
  function node(parent, tag, text, css) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (css) el.className = css;
    parent.append(el);
    return el;
  }
  function button(parent, label, fn, write = false) {
    const b = node(parent, "button", label);
    b.onclick = fn;
    b.disabled = write && !writable;
    return b;
  }
  // Read the open appearance so newly added and unsaved frames are available too.
  function frameSearch(input, select) {
    let all = false;
    const toggle = document.createElement("button");
    input.before(toggle);
    function scope(global) {
      all = global;
      toggle.textContent = all ? "返回当前人物" : "搜索全游戏";
      input.placeholder = all ? "输入名称或编号搜索全游戏" : "搜索当前人物的动作或帧图片";
    }
    scope(false);
    toggle.onclick = () => {
      if (all) input.value = "";
      scope(!all);
      input.oninput();
      input.focus();
    };
    select.addEventListener("picked", () => scope(false));
    return (term) => {
      if (all) {
        if (!term) return [];
        return sheetPanel.listOptions("frame")
          .filter(row => row.join(" ").toLowerCase().includes(term))
          .map(([key, name, source], i) => new Option(sheetArt.choice(key, name, source, i), key));
      }
      const used = new Map();
      for (const clip of doc.Data.value.AnimationList ?? []) {
        for (const [i, frame] of (clip?.SpriteDatas ?? []).entries()) {
          const key = frame?.AnimSprite?.Key;
          if (!key || used.has(key)) continue;
          const hit = index.matches("frame", key)[0];
          if (!hit) continue;
          const label = roleActions.name(clip.Key) + " · 第 " + (i + 1) + " 帧";
          if ([label, key, hit.title].join(" ").toLowerCase().includes(term))
            used.set(key, new Option(label, key));
        }
      }
      return [...used.values()];
    };
  }
  function picker(parent, label, rows, current, change) {
    const el = node(node(parent, "label", label), "select");
    el.setAttribute("aria-label", label);
    for (const [value, text] of rows) el.add(new Option(text, value));
    el.value = current;
    el.disabled = !writable;
    el.onchange = () => change(el.value);
    return el;
  }
  function heading(box, text, help) {
    node(box, "h3", text);
    if (help) node(box, "p", help);
  }
  let syncing = false,
    pending = false;
  function update(change, structural = false) {
    if (!writable || showInvalidRow()) return;
    syncing = true;
    try {
      change();
      sync();
      // Keep inputs mounted. Refresh the other tabs when the player opens one.
      pending = !structural;
      if (structural) render();
    } finally {
      syncing = false;
    }
  }
  function addAction(parent, v, choose) {
    const list = v.AnimationList || [];
    const keys = new Set(list.map((a) => a?.Key));
    const menu = node(parent, "details", "", "role-add");
    node(menu, "summary", "＋ 添加动作");
    const available = Object.entries(roleActions.names).filter(([key]) => !keys.has(key));
    const select = picker(
      menu,
      "动作",
      [...available, ["", "自定义动作"]],
      available[0]?.[0] || "",
      () => {
        custom.hidden = !!select.value;
        error.textContent = "";
      },
    );
    const custom = node(menu, "input");
    custom.setAttribute("aria-label", "自定义动作名称");
    custom.placeholder = "例如，挥手告别";
    custom.hidden = !!select.value;
    node(
      menu,
      "small",
      "自定义动作直接使用你填写的名字。保存后可在探索房或剧情中选用。新动作先沿用待机的定位点。",
    );
    const error = node(menu, "output");
    button(
      menu,
      "确认添加",
      () => {
        const key = select.value || custom.value.trim();
        if (!key || keys.has(key)) {
          error.textContent = !key ? "请填写动作名称。" : "已有同名动作，请换一个名字。";
          return;
        }
        update(() => {
          const entry = sheetBook.newEntry("AnimationList", key, { character: v });
          roleActions.add(v, key, entry);
          positioning = false;
          choose(v.AnimationList.length - 1, false);
        }, true);
      },
      true,
    );
  }
  function prepare(profile, v, choose) {
    pending = false;
    $("#roleStudio")?.remove();
    for (const el of document.querySelectorAll("#group-0 [data-path]"))
      if (["DefaultName", "IsAwakePlay", "AnimSpeed", "IsRandomNoise"].includes(el.dataset.path))
        el.hidden = true;
    document.querySelector("#group-4 [data-path=DeathOpts]")?.setAttribute("hidden", "");
    const studio = document.createElement("section");
    studio.id = "roleStudio";
    profile.after(studio);
    const nav = node(studio, "nav", "", "role-tabs");
    const work = node(studio, "div", "", "role-work");
    const list = v.AnimationList || [];
    const spine = isSpineModel(v);
    if (spine) {
      node(work, "p", "这个外观使用骨骼动画，游戏不会播放这里添加的逐帧图片。", "role-section").style.gridColumn = "1 / -1";
    } else {
      actionList(work, v, list, choose);
    }
    const motion = node(studio, "div", "", "role-section");
    const special = node(studio, "div", "", "role-section");
    settings(motion, special, v, list);
    const sections = [
      ["基础信息", $("#group-0")],
      ["头像与表情", $("#group-1")],
      ["动作制作", work, $("#group-2")],
      ["动作设置", motion],
      ["特殊表现", special],
      ["位置与外观", $("#group-4"), $("#group-3")],
    ];
    const jump = document.querySelector("nav.jump");
    if (jump) jump.hidden = true;
    for (const [label, el, extra] of sections) {
      if (!el && !extra) continue;
      const b = button(nav, label, () => {
        selectedTab = label;
        if (pending) render();
        else tabs();
      });
      b.dataset.roleTab = label;
    }
    function tabs() {
      for (const b of nav.children)
        b.setAttribute("aria-pressed", b.dataset.roleTab === selectedTab);
      for (const [label, ...nodes] of sections) {
        for (const el of nodes)
          if (el) {
            el.hidden = selectedTab !== label || (spine && el.id === "group-2");
            if (el.tagName === "DETAILS" && !el.hidden && el !== $("#group-2")) el.open = true;
          }
      }
      const play = $("#clipPlay");
      if (work.hidden && play?.textContent === "暂停") play.click();
    }
    const advanced = $("#group-2 summary");
    if (advanced) advanced.textContent = "动作与帧的详细字段";
    tabs();
    return !spine;
  }
  function actionList(work, v, list, choose) {
    const side = node(work, "aside");
    heading(side, "起始帧", "起始帧是所有动作设计的基础。AI 会参考它，保持人物的服装和配色一致。");
    node(side, "div", "", "role-start");
    const start = node(side, "div", "", "role-start-tools");
    node(start, "small", "还没有可用的起始帧。");
    node(side, "div", "", "role-points");
    const main = node(work, "div", "", "role-main");
    const bar = node(main, "div", "", "role-list");
    for (let i = 0; i < list.length; i++) {
      const name = roleActions.name(list[i]?.Key) || "未命名";
      const b = button(bar, name, () => choose(i));
      b.dataset.clip = i;
    }
    addAction(main, v, choose);
    if (!list.length) node(main, "p", "还没有动作。先添加「待机」，再导入动画帧。");
  }
  function decorate({ box, v, a, action, group, thumbnail, commit, build }) {
    const main = $("#roleStudio .role-main");
    main.append(box);
    const title = roleActions.name(a.Key);
    const q = (s) => box.querySelector(s);
    const sel = q("select");
    sel.hidden = true;
    q("#clipSpeed").parentElement.hidden = true;
    q(".clipbar strong").textContent = title || "未命名动作";
    for (const b of main.querySelectorAll("[data-clip]")) {
      b.setAttribute("aria-pressed", Number(b.dataset.clip) === action);
    }
    const usage = Object.hasOwn(notes, a.Key)
      ? notes[a.Key]
      : /^throw_[012]$/.test(a.Key)
        ? "投掷时可指定这个姿势。添加变体不会自动替换普通投掷动作。"
        : /^anim_\d+$/.test(a.Key)
          ? "这是供剧情或房间指定的编号动作。添加后不会自动播放。"
          : "自定义动作。可在探索房选择为初始动作，或在剧情中按这个名字调用。";
    node(q(".clipsettings"), "p", usage, "role-note");
    const source = startingClip(v);
    const start = $("#roleStudio .role-start");
    start.innerHTML = thumbnail(source?.SpriteDatas[0]) || "暂无图片";
    if (source) {
      const name = source.Key === "idle" ? "待机" : "默认动作「" + roleActions.name(source.Key) + "」";
      $("#roleStudio .role-start-tools small").textContent = "这里显示" + name + "的第一帧。AI 制作新动作时，优先使用你在聊天中确认的起始帧。";
    }
    const thumb = start.querySelector(".thumbnail");
    const ready = thumb && sheetArt.preload(thumb);
    const points = $("#roleStudio .role-points");
    const used = v.AnimationList.filter((c) => c && clipRules.group(v, c.Key) === group);
    heading(
      points,
      "定位点",
      "同一动作的所有帧共用定位点。当前共用的动作有" +
        used.map((c) => roleActions.name(c.Key)).join("、") +
        "。",
    );
    button(points, positioning ? "完成调整" : "调整定位点", () => {
      positioning = !positioning;
      build();
    });
    box.classList.toggle("positioning", positioning);
    if (positioning) {
      const groups = v.PointPosDatas || [];
      const rows = groups.map((g, i) => [
        i,
        (roleActions.name(g.AnimKeys?.[0]) || "第 " + (i + 1) + " 组") + "定位点组",
      ]);
      rows.unshift([-1, "默认位置"]);
      if (group === v || used.length > 1) rows.push(["separate", "为本动作单独设置"]);
      picker(points, "定位点组", rows, groups.indexOf(group), (next) =>
        commit(() => roleActions.assign(v, a.Key, next)),
      );
    }
    const tools = q("#clipTools");
    const details = node(box, "details", "", "role-frames");
    node(details, "summary", "逐帧编辑");
    details.open = framesOpen;
    details.ontoggle = () => {
      if (details.isConnected) framesOpen = details.open;
    };
    const settings = q(".clipsettings");
    for (const id of ["#clipPoints", "#clipShadow", "#clipBox", "#clipDefaults"]) {
      const input = q(id);
      if (input) input.parentElement.hidden = !positioning;
    }
    settings.querySelector("small").hidden = !positioning;
    const all = q("#clipAll");
    details.append(q("#clipTime").parentElement, all, all.nextElementSibling);
    if (tools) {
      const bar = node(settings, "div", "", "clipbar role-generate");
      const ask = q("#clipAsk");
      bar.append(ask, q("#clipBatch"));
      ask.disabled = !writable;
      q("#clipBatch").disabled = !writable;
      details.append(tools);
      q(".clipwork").after(q("#clipPick"));
    }
    return ready;
  }
  function adjustFrame(box, img, key, index, savePng) {
    const dialog = node(box, "dialog");
    dialog.id = "frameAdjust";
    dialog.setAttribute("aria-labelledby", "frameTitle");
    dialog.innerHTML = `
      <h3 id="frameTitle"></h3>
      <div class="frame-stage"><canvas tabindex="0" aria-label="拖动人物或按方向键移动"></canvas></div>
      <div class="frame-size"><label for="frameScale">人物大小</label><input type="range" min="25" max="200" id="frameScale" value="100"><output></output></div>
      <div class="frame-options">
        <label><input type="checkbox" id="frameGround">自动贴地</label>
        <label><input type="checkbox" id="frameIdle">显示待机姿势</label>
      </div>
      <p></p><small role="status"></small>
      <div class="clipbar"><button>重置</button><button>取消</button><button class="primary">确认调整并保存</button></div>`;
    const q = s => dialog.querySelector(s);
    q("h3").textContent = roleActions.name(key) + " · 第 " + (index + 1) + " 帧";
    const canvas = q("canvas"), scale = q("#frameScale"), ground = q("#frameGround"), ghost = q("#frameIdle");
    const [reset, cancel, apply] = dialog.querySelectorAll("button");
    const status = q("small");
    const rect = clipRules.rect(img, true);
    // Local frames keep their canvas. Restore trimmed game sprites around the Unity origin.
    const width = canvas.width = img.geometry ? Math.max(128, 2 * Math.ceil(64 * Math.max(-rect.x, rect.x + rect.w))) : img.naturalWidth;
    const height = canvas.height = img.geometry ? Math.max(96, Math.ceil(-rect.y * 64), Math.ceil(rect.h * 64)) : img.naturalHeight;
    const stage = q(".frame-stage");
    stage.style.maxWidth = "min(100%, " + (width / height * 48) + "vh)";
    const idle = startingClip(doc.Data.value)?.Key === "idle" && $("#roleStudio .role-start img");
    if (idle) {
      const r = clipRules.rect(idle, true);
      const ref = idle.cloneNode();
      ref.alt = "待机第一帧";
      ref.style.left = 50 + r.x * 6400 / width + "%";
      ref.style.top = 100 + r.y * 6400 / height + "%";
      ref.style.width = r.w * 6400 / width + "%";
      stage.prepend(ref);
      ghost.checked = true;
      ghost.onchange = () => ref.hidden = !ghost.checked;
    } else {
      ghost.disabled = true;
      ghost.parentElement.append("（暂无待机图）");
    }
    const ctx = canvas.getContext("2d");
    const source = document.createElement("canvas");
    source.width = img.naturalWidth;
    source.height = img.naturalHeight;
    const reader = source.getContext("2d");
    reader.drawImage(img, 0, 0);
    const original = { width: source.width, height: source.height,
      rgba: reader.getImageData(0, 0, source.width, source.height).data };
    let pixels, bounds, x, y, dx, dy, shownX, shownY, drag;
    function draw() {
      const [left, top] = placeRoleFrame(width, height, bounds, x + dx, y + dy, ground.checked);
      // Clipping and grounding affect this rendering, not the requested offset.
      shownX = left - x;
      shownY = top - y;
      ctx.clearRect(0, 0, width, height);
      ctx.putImageData(pixels, left, top);
      apply.disabled = !bounds.right || (+scale.value === 100 && !shownX && !shownY);
      q("p").textContent = ground.checked
        ? "拖动人物或按方向键左右移动。取消自动贴地后，可以上下移动。"
        : "拖动人物或按方向键移动。开启自动贴地，让图片最低处落到地面。";
    }
    function resize(initial = false) {
      const factor = +scale.value / 100;
      q("output").textContent = scale.value + "%";
      const w = Math.max(1, Math.round(rect.w * 64 * factor));
      const h = Math.max(1, Math.round(rect.h * 64 * factor));
      x = img.geometry ? Math.round(width / 2 + rect.x * 64 * factor) : Math.floor((width - w) / 2);
      y = height - h + Math.round((rect.y + rect.h) * 64 * factor);
      pixels = ctx.createImageData(w, h);
      copyNearest(original, pixels.data, w, h);
      bounds = { left: w, right: 0, top: h, bottom: 0 };
      for (let i = 0; i < w * h; i++) {
        if (!pixels.data[4 * i + 3]) continue;
        const col = i % w, row = Math.floor(i / w);
        bounds.left = Math.min(bounds.left, col);
        bounds.right = Math.max(bounds.right, col + 1);
        bounds.top = Math.min(bounds.top, row);
        bounds.bottom = Math.max(bounds.bottom, row + 1);
      }
      if (initial) {
        scale.max = Math.floor(100 * Math.min(2, width / (bounds.right - bounds.left), height / (bounds.bottom - bounds.top)));
        ground.checked = y + bounds.bottom === height;
        dx = dy = 0;
      }
      draw();
    }
    scale.oninput = () => resize();
    ground.onchange = draw;
    function moved(requested, shown, delta) {
      // Moving back from an edge should take effect on the first pixel.
      const step = Math.round(delta);
      return (step * (requested - shown) < 0 ? shown : requested) + step;
    }
    canvas.onpointerdown = e => {
      canvas.setPointerCapture(e.pointerId);
      drag = { dx, dy, shownX, shownY, x: e.clientX, y: e.clientY };
    };
    canvas.onpointermove = e => {
      if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
      const r = canvas.getBoundingClientRect();
      dx = moved(drag.dx, drag.shownX, (e.clientX - drag.x) * width / r.width);
      if (!ground.checked) dy = moved(drag.dy, drag.shownY, (e.clientY - drag.y) * height / r.height);
      draw();
    };
    canvas.onlostpointercapture = () => drag = null;
    canvas.onkeydown = e => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      dx = moved(dx, shownX, (e.key === "ArrowRight") - (e.key === "ArrowLeft"));
      if (!ground.checked) dy = moved(dy, shownY, (e.key === "ArrowDown") - (e.key === "ArrowUp"));
      draw();
    };
    reset.onclick = () => {
      scale.value = 100;
      resize(true);
    };
    cancel.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    apply.onclick = () => savePng({ src: canvas.toDataURL() }, null, status);
    status.textContent = changed ? "确认后会先保存其他修改。" : "只替换这一帧。保留原图和所有定位点。";
    reset.onclick();
    dialog.showModal();
    canvas.focus();
  }
  function settings(motion, special, v, clips) {
    const actions = clips.filter((c) => c?.Key).map((c) => [c.Key, roleActions.name(c.Key)]);
    function choose(parent, title, current, set, blank = "使用默认设置") {
      const rows = [["", blank], ...actions];
      if (current && !actions.some(([key]) => key === current))
        rows.push([current, current + "（原设置）"]);
      picker(parent, title, rows, current || "", (key) => update(() => set(key || null)));
    }
    function number(parent, title, value, set) {
      const input = node(node(parent, "label", title), "input");
      input.type = "number";
      input.step = "any";
      input.value = value;
      input.disabled = !writable;
      input.onchange = () => {
        if (!Number.isFinite(input.valueAsNumber)) input.value = value;
        else update(() => set(input.valueAsNumber));
      };
    }
    function toggle(parent, title, key) {
      const b = node(node(parent, "label", title), "input");
      b.type = "checkbox";
      b.checked = !!v[key];
      b.disabled = !writable;
      b.onchange = () =>
        update(() => {
          v[key] = b.checked;
        });
    }
    heading(
      motion,
      "出场与待机",
      "人物出现时先按外观设置播放。探索房指定的初始动作可以接替它，创建时的效果还可能再次切换动作。没有创建效果时，不会额外再播一个动作。",
    );
    choose(motion, "默认动作", v.DefaultName, (key) => (v.DefaultName = key));
    toggle(motion, "人物出现时播放默认动作", "IsAwakePlay");
    node(motion, "p", "人物平时停下时通常会播放待机。默认动作还用于剧情要求恢复默认姿势时。");
    heading(
      motion,
      "移动",
      "没有指定动作时，先找对应的行走或奔跑动作，再尝试通用移动。选择其他动作不会改变移动速度。",
    );
    for (const [type, name] of [
      [1, "行走"],
      [2, "奔跑"],
    ]) {
      const state = v.MoveStates?.find((m) => m.MoveType === type);
      function movement() {
        if (state) return state;
        const existing = v.MoveStates?.find((m) => m.MoveType === type);
        if (existing) return existing;
        const row = { MoveType: type, Anim: null };
        (v.MoveStates ??= []).push(row);
        return row;
      }
      choose(motion, name + "动作", state?.Anim, (key) => (movement().Anim = key), "自动选择");
    }
    heading(
      motion,
      "播放节奏",
      "倍速填 1 为原速，2 加快一倍。随机起始帧可以让多个人物的动作错开。",
    );
    number(motion, "全部动作倍速", v.AnimSpeed ?? 1, (x) => (v.AnimSpeed = x));
    toggle(motion, "随机起始帧", "IsRandomNoise");
    for (const [key, title, help] of [
      ["CreateOpts", "创建时的效果", "人物出现时执行。播放动作可能改变房间指定的初始姿势。"],
      ["DeathOpts", "死亡时的效果", "列表为空时通常播放倒地。添加效果后，游戏执行这里的列表。"],
    ]) {
      const group = node(special, "details");
      group.open = true;
      const summary = node(group, "summary");
      const count = () => (summary.textContent = title + " · " + (v[key]?.length || 0));
      count();
      node(group, "p", help);
      const host = node(group, "div");
      host.dataset.roleEvent = key;
      const focus = project?.eventFocus?.path;
      const target = focus?.startsWith("Data.value." + key + "[") ? focus : undefined;
      if (target) {
        selectedTab = "特殊表现";
        delete project.eventFocus;
      }
      mountRoleEvent(host, v, key, title, (change) => {
        update(change);
        count();
      }, target);
    }
    function resource(line, label, kind, ref) {
      const initial = ref.Key ? [[ref.Key, ref.Key]] : [];
      const field = picker(line, label, [["", "未指定"], ...initial], ref.Key || "", (key) =>
        update(() => (ref.Key = key || null)),
      );
      field.onfocus = () => {
        field.onfocus = null;
        for (const [key, name] of index.options(kind, v, ref))
          if (key !== ref.Key) field.add(new Option(name || key, key));
      };
    }
    for (const state of v.MoveStates || []) {
      if (![1, 2].includes(state.MoveType)) continue;
      const sound = state.MoveSound;
      if (!sound) continue;
      const block = node(special, "details");
      node(block, "summary", (state.MoveType === 1 ? "行走" : "奔跑") + "脚步声");
      if (sound.AudioData?.AudioReference)
        resource(block, "声音", "footstep", sound.AudioData.AudioReference);
      number(block, "间隔（秒）", sound.IntervalTime ?? 0.6, (x) => (sound.IntervalTime = x));
      node(block, "small", "人物移动时，每隔这么多秒播放一次脚步声。");
    }
    const position = $("#group-4 > div");
    if (position) {
      position.querySelector(".role-scale")?.remove();
      const scale = node(position, "div", "", "role-section role-scale");
      heading(scale, "人物大小", "1 为原来的大小。横向和纵向填相同的数值可保持比例。");
      for (const [axis, title] of [
        ["x", "横向"],
        ["y", "纵向"],
      ])
        number(
          scale,
          title,
          v.ModelScale?.[axis] ?? 1,
          (x) => ((v.ModelScale ??= { x: 1, y: 1, z: 1 })[axis] = x),
        );
    }
  }
  return {
    prepare,
    decorate,
    adjustFrame,
    frameSearch,
    get syncing() {
      return syncing;
    },
    get positioning() {
      return positioning;
    },
  };
})();
