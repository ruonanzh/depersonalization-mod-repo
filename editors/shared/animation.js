"use strict";
// Only the two frame editors include this module. Keep the ordinary fields available.
(() => {
  const role =
    typeof sheetDefinition !== "undefined" &&
    sheetDefinition.id === "role_model";
  const listKey = role ? "SpriteDatas" : "ExtraAnims",
    nameKey = role ? "Key" : "AnimName";
  const path = "AnimationList[]." + listKey;
  const labels = {
    idle: "待机",
    walk: "行走",
    run: "奔跑",
    move: "移动",
    attack: "攻击",
    shoot: "射击",
    death: "倒地",
    battle_idle: "战斗待机",
    magic: "施法",
  };
  let action = -1,
    pos = 0,
    zoom = 1,
    light = false,
    onion = false,
    points = true,
    shadows = true,
    collision = false,
    defaults = false;
  let stop = () => {},
    editing = false;
  const { mount, report } = sheetPanel;
  sheetPanel.mount = () => {
    mount();
    build();
  };
  sheetPanel.report = () => {
    report();
    if (!editing && !(role && roleStudio.syncing) && ($("#clip") || $("#extraStudio"))) build();
  };
  const thumbnail = f => frameThumbnail(f, role, sheetBook);
  function showSavedPanel(panel, button) {
    panel.hidden = false;
    if (changed) {
      panel.innerHTML =
        "<p>先保存当前修改，再继续。</p><button>保存并继续</button><button>取消</button>";
      panel.querySelector("button").onclick = async () => {
        if (await save()) $(button)?.click();
      };
      panel.lastElementChild.onclick = () => (panel.hidden = true);
      return;
    }
    return panel;
  }
  async function sendAnimation(send, status, text) {
    if (changed) return (status.textContent = "请先保存当前修改，再发送。");
    send.disabled = true;
    status.textContent = "正在发送…";
    try {
      await request("sendPrompt", { text });
      status.textContent = "已发送，请在聊天中查看结果。";
    } catch {
      status.textContent = "发送失败，内容已保留，请重试。";
    } finally {
      send.disabled = false;
    }
  }
  function rolePrompt(v, key, input) {
    const target = "当前模组 Game/RoleModel/" + $("#filename").textContent +
      " 中的「" + (v.ModelName || "未命名") + "」";
    const task = key === undefined
      ? "使用 animation-art-design。请为" + target + "设计起始帧。"
      : "使用 2d-animation-design。请为" + target + "制作「" + roleActions.name(key) + "」（动作键 " + key + "）动画。";
    return task + (input ? "\n\n我的要求：" + input : "");
  }
  function startFrame(v) {
    const box = $(".role-start-tools");
    const trigger = document.createElement("button");
    trigger.id = "roleStartAsk";
    trigger.textContent = "设计起始帧";
    trigger.disabled = !writable;
    const panel = document.createElement("div");
    panel.id = "roleStartPrompt";
    panel.hidden = true;
    box.append(trigger, panel);
    trigger.onclick = () => {
      if (!showSavedPanel(panel, "#roleStartAsk")) return;
      panel.innerHTML = '<textarea rows="3" aria-label="起始帧描述" placeholder="留空由 AI 设计"></textarea><button>发送到聊天</button><button>取消</button><output role="status"></output>';
      const [send,cancel] = panel.querySelectorAll("button");
      cancel.onclick = () => panel.hidden = true;
      send.onclick = () => sendAnimation(send, panel.querySelector("output"),
        rolePrompt(v, undefined, panel.querySelector("textarea").value.trim()));
    };
  }
  function build() {
    stop();
    const profile = $("#profile"),
      v = doc.Data.value,
      clips = v.AnimationList;
    $("#clip")?.remove();
    if (!profile) return;
    if (role) {
      const sprites = roleStudio.prepare(profile, v, (i, refresh = true) => {
        action = i;
        defaults = false;
        pos = 0;
        if (refresh) build();
      });
      if (!sprites) return;
      startFrame(v);
    }
    if (!clips?.[action]) {
      action = Math.max(
        0,
        (clips || []).findIndex(
          (c) => c?.[nameKey] === (role ? v.DefaultName : v.DefaultPlayAnim),
        ),
      );
      pos = 0;
    }
    const studio = !role && extraStudio(profile, v, action, (i, change) => {
      if (showInvalidRow()) return;
      action = i;
      pos = 0;
      if (!change) return build();
      change();
      editing = true;
      try { sync(); render(); } finally { editing = false; }
    });
    const a = clips?.[action];
    if (!a) return;
    const title = a[nameKey],
      legacy = role && a.IsUseOldMode;
    const frames = Array.isArray(a[listKey]) && !legacy ? a[listKey] : [],
      n = frames.length;
    const speed = () => v.AnimSpeed ?? 1;
    const duration = (f) => clipRules.seconds(f?.ShowCount, speed());
    pos = Math.min(Math.max(0, pos), Math.max(n - 1, 0));
    const group = role ? clipRules.group(v, title) : v,
      owner = defaults ? v : group;
    const box = document.createElement("section");
    box.id = "clip";
    box.setAttribute("aria-label", "动画预览");
    if (role) profile.after(box);
    else studio.append(box);
    const q = (s) => box.querySelector(s);
    const check = (id, label, on) =>
      `<label><input type="checkbox" id="${id}" ${on ? "checked" : ""}>${label}</label>`;
    const edit = !writable || legacy ? "disabled" : "";
    const names = clips
      .map((c, i) => {
        const key = c?.[nameKey];
        return `<option value="${i}" ${i === action ? "selected" : ""}>${esc((role && Object.hasOwn(labels, key) ? labels[key] + " · " : "") + (key || "动作 " + (i + 1)))}</option>`;
      })
      .join("");
    box.innerHTML = `<div class="clipbar"><strong>${role ? "角色动作" : "动态特效"}</strong>
    <select aria-label="选择动作">${names}</select><small id="clipDuration"></small><label>全部动作倍速<input id="clipSpeed" type="number" step="any" value="${esc(speed())}" ${edit}></label>
    ${check("clipLoop", "循环播放", a.IsLoop)}</div>
    <div class="clipwork"><div class="clipstage"><svg viewBox="0 0 540 310" aria-label="动画画布"></svg>
    <div class="clipbar"><button id="clipPrev" aria-label="上一帧">◀</button><button id="clipPlay">播放</button><button id="clipNext" aria-label="下一帧">▶</button>
    <span id="clipIndex"></span><button id="clipMinus" aria-label="缩小">−</button><button id="clipPlus" aria-label="放大">＋</button><button id="clipBg">切换底色</button></div></div>
    <div class="clipsettings">${check("clipGhost", role ? "叠看上一帧" : "叠看参考帧", onion)}
    ${
      role
        ? check("clipPoints", "显示定位点", points) +
          check("clipShadow", "显示阴影", shadows) +
          check("clipBox", "显示碰撞框", collision) +
          (group !== v ? check("clipDefaults", "调整默认位置", defaults) : "") +
          `<small>${owner === v ? "正在调整人物的默认位置" : "正在调整本组的位置"}。圆点用于调整头顶、脚底等位置，方块用于改变阴影或碰撞框大小。只想改当前动作时，先让它单独使用一组定位点。</small>`
        : '<label>参考帧<select id="clipRef" aria-label="参考帧"><option value="">上一帧</option>' +
          frames.map((_, i) => '<option value="' + i + '">第 ' + (i + 1) + ' 帧</option>').join("") +
          '</select></label><small>选一帧作为半透明底图，方便对齐。参考图不会保存到动画中。</small>'
    }
    <label>当前帧秒数<input id="clipTime" aria-label="当前帧秒数" type="number" step="any" min="0" ${edit}></label>
    <button id="clipAll" ${edit}>整段使用这个时长</button>
    <small>倍速填 1 为原速，填 2 播得快一倍。整段套用只改变当前${role ? "动作" : "动画段"}的每一帧。</small><small id="clipStatus" role="status"></small></div></div>
    <div class="cliprail">${frames.map((f, i) => `<button data-frame="${i}" draggable="${!!writable}" aria-label="第 ${i + 1} 帧"><span>${i + 1}</span>${thumbnail(f) || "暂无预览"}<small>${duration(f) ?? "—"} 秒</small></button>`).join("")}</div>
    ${legacy ? "<p>旧版内嵌动画保留原有图片和节奏，请在下方查看。</p>" : `<div class="clipbar" id="clipTools"><button id="clipEarlier">前移</button><button id="clipLater">后移</button><button id="clipCopy">复制帧</button><button id="clipDelete">删除帧</button><button id="clipAdd">添加帧</button><button id="clipSwap">更换帧图片</button><button id="clipBatch">批量导入</button><button id="clipAsk">${role ? "AI 生成动画" : "AI 生成或替换"}</button></div><div id="clipPick" hidden></div>`}`;
    const rail = q(".cliprail"),
      buttons = [...rail.children],
      svg = q("svg"),
      time = q("#clipTime"),
      say = (t) => (q("#clipStatus").textContent = t);
    const loading = buttons.map((b, i) => loadFrame(b.querySelector(".thumbnail"), frames[i]));
    const ref = q("#clipRef");
    const reference = () => ref?.value ? Number(ref.value) : pos ? pos - 1 : n - 1;
    if (ref) {
      q("select").hidden = true;
      ref.disabled = n < 2;
      ref.onchange = () => {
        onion = q("#clipGhost").checked = true;
        stage();
      };
    }
    const loop = q("#clipLoop");
    loop.disabled = !!edit;
    const rate = q("#clipSpeed");
    rate.onchange = () => {
      const next = rate.valueAsNumber;
      if (!Number.isFinite(next)) {
        rate.value = speed();
        say("请填写播放倍速，已恢复原值。");
        return;
      }
      changeValues(() => {
        v.AnimSpeed = next;
        rowsFor(v).AnimSpeed?.refresh();
      });
    };
    const stage = (delta) =>
      draw(
        svg,
        buttons,
        pos,
        owner,
        v,
        role,
        { points, shadows, collision, onion, light, zoom, reference: reference(), positioning: role && roleStudio.positioning },
        delta,
      );
    const images = new MutationObserver(() => stage());
    images.observe(rail, { subtree: true, childList: true });
    let playing = false, ready = false,
      timer;
    Promise.all(loading).then(() => {
      ready = true;
      if (playing && box.isConnected) start();
    });
    function pause() {
      playing = false;
      clearTimeout(timer);
      q("#clipPlay").textContent = "播放";
    }
    stop = () => {
      pause();
      images.disconnect();
    };
    function changeValues(fn) {
      commit(fn, false);
    }
    function commit(fn, structural = true) {
      pause();
      if (!writable || showInvalidRow()) return;
      editing = true;
      try {
        fn();
        sync();
        if (structural) render();
        else {
          timing();
          show(pos);
        }
      } finally {
        editing = false;
      }
    }
    function timing() {
      const total = frames.reduce((sum, f) => sum + duration(f), 0);
      q("#clipDuration").textContent =
        n +
        " 帧 · " +
        (speed() ? Number(total.toFixed(4)) + " 秒" : "速度为零");
      buttons.forEach((button, i) => {
        button.lastElementChild.textContent =
          (duration(frames[i]) ?? "—") + " 秒";
      });
    }
    function show(i) {
      pos = n ? (i + n) % n : 0;
      buttons.forEach((b, j) => b.setAttribute("aria-pressed", j === pos));
      const b = buttons[pos];
      if (
        b &&
        (b.offsetLeft < rail.scrollLeft ||
          b.offsetLeft + b.offsetWidth > rail.scrollLeft + rail.clientWidth)
      )
        rail.scrollLeft = b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2;
      q("#clipIndex").textContent = n ? pos + 1 + " / " + n : "暂无帧";
      time.value = n ? (duration(frames[pos]) ?? "") : "";
      time.disabled = q("#clipAll").disabled = !!edit || !n || !speed();
      q("#clipPlay").disabled = !n || !speed();
      q("#clipPrev").disabled = q("#clipNext").disabled = n < 2;
      if (!legacy) {
        for (const el of q("#clipTools").children)
          el.disabled =
            !writable ||
            (!n && !["clipAdd", "clipBatch", "clipAsk"].includes(el.id));
        q("#clipEarlier").disabled = !writable || !pos;
        q("#clipLater").disabled = !writable || pos >= n - 1;
        q("#clipPick").hidden = true;
      }
      stage();
    }
    function start() {
      const reverse = speed() < 0;
      if (!a.IsLoop && pos === (reverse ? 0 : n - 1)) show(reverse ? n - 1 : 0);
      q("#clipPlay").textContent = "暂停";
      const delay = clipRules.clock();
      function schedule() {
        timer = setTimeout(tick, delay(duration(frames[pos]) * 1000));
      }
      function tick() {
        if (!box.isConnected) return stop();
        const next = pos + (reverse ? -1 : 1);
        if (!a.IsLoop && (next < 0 || next >= n)) return pause();
        show(next);
        schedule();
      }
      schedule();
    }
    q("#clipPlay").onclick = () => {
      if (playing) return pause();
      playing = true;
      if (ready) start();
      else q("#clipPlay").textContent = "加载中，点击取消";
    };
    q("#clipPrev").onclick = () => {
      pause();
      show(pos - 1);
    };
    q("#clipNext").onclick = () => {
      pause();
      show(pos + 1);
    };
    q("#clipMinus").onclick = () => {
      zoom = Math.max(0.125, zoom / 1.25);
      stage();
    };
    q("#clipPlus").onclick = () => {
      zoom = Math.min(8, zoom * 1.25);
      stage();
    };
    q("#clipBg").onclick = () => {
      light = !light;
      stage();
    };
    q("#clipGhost").onchange = (e) => {
      onion = e.target.checked;
      stage();
    };
    if (role) {
      q("#clipPoints").onchange = (e) => {
        points = e.target.checked;
        stage();
      };
      q("#clipShadow").onchange = (e) => {
        shadows = e.target.checked;
        stage();
      };
      q("#clipBox").onchange = (e) => {
        collision = e.target.checked;
        stage();
      };
      if (q("#clipDefaults"))
        q("#clipDefaults").onchange = (e) => {
          defaults = e.target.checked;
          build();
        };
      bindPoints(svg, owner, stage, pause, changeValues);
    }
    q("select").onchange = (e) => {
      action = Number(e.target.value);
      pos = 0;
      defaults = false;
      build();
    };
    loop.onchange = () =>
      changeValues(() => {
        a.IsLoop = loop.checked;
        rowsFor(a).IsLoop?.refresh();
      });
    time.onfocus = pause;
    function setTime(all) {
      const count = clipRules.hold(Number(time.value), speed());
      if (count == null) {
        time.value = duration(frames[pos]);
        say("请输入大于零的秒数，已恢复原值。");
        return;
      }
      changeValues(() => {
        for (const f of all ? frames : [frames[pos]]) {
          f.ShowCount = count;
          rowsFor(f).ShowCount?.refresh();
        }
      });
    }
    time.onchange = () => setTime(false);
    q("#clipAll").onmousedown = (e) => e.preventDefault();
    q("#clipAll").onclick = () => setTime(true);
    timing();
    const idleReady = role && roleStudio.decorate({ box, v, a, action, group, thumbnail, commit, build });
    if (!legacy) {
      const adjust = document.createElement("button");
      adjust.id = "clipAdjust";
      adjust.textContent = "调整大小和位置";
      q("#clipSwap").after(adjust);
      adjust.onclick = async () => {
        pause();
        q("#clipPick").hidden = true;
        const i = pos, other = reference();
        await Promise.all([loading[i], role ? idleReady : loading[other]]);
        if (!box.isConnected || i !== pos || playing || q("#frameAdjust")) return;
        const img = buttons[i]?.querySelector("img");
        const savePng = sheetArt.pictureWriter(frameAddress(), role ? undefined : replaceSprite);
        if (!img || !savePng) return say("这帧没有可用的图片，请先更换帧图片。");
        if (role) roleStudio.adjustFrame(box, img, a.Key, i, savePng);
        else adjustFrame(box, img, title, i, savePng, {
          reference: other !== i && buttons[other]?.querySelector("img"),
        });
      };
    }
    show(pos);
    if (legacy) return;
    function move(i, j) {
      if (i === j || !frames[i] || !frames[j]) return;
      commit(() => {
        frames.splice(j, 0, frames.splice(i, 1)[0]);
        pos = j;
      });
    }
    buttons.forEach((b, i) => {
      b.onclick = () => {
        pause();
        show(i);
      };
      if (!writable) return;
      b.ondragstart = (e) => {
        pause();
        e.dataTransfer.setData("application/x-dp-frame", String(i));
      };
      b.ondragover = (e) => e.preventDefault();
      b.ondrop = (e) => {
        e.preventDefault();
        const x = e.dataTransfer.getData("application/x-dp-frame");
        if (x) move(Number(x), i);
      };
    });
    q("#clipEarlier").onclick = () => move(pos, pos - 1);
    q("#clipLater").onclick = () => move(pos, pos + 1);
    q("#clipCopy").onclick = () =>
      commit(() => {
        frames.splice(pos + 1, 0, structuredClone(frames[pos]));
        pos++;
      });
    q("#clipDelete").onclick = () => commit(() => frames.splice(pos, 1));
    function frameAddress() {
      return `AnimationList[${action}].${listKey}[${pos}].AnimSprite.Key`;
    }
    function replaceSprite(f, sprite) {
      Object.assign((f.AnimSprite ??= {}), sprite);
      if (!role) {
        f.IsInternal = false;
        f.UseAtals = false;
        f.ResLoadPath = null;
        f.SpriteName = null;
      }
    }
    function pick(add) {
      pause();
      const picker = q("#clipPick");
      picker.hidden = false;
      picker.innerHTML = `<input type="search" aria-label="搜索帧图片" placeholder="搜索已登记的图片"><select aria-label="可选帧图片"></select><button>${add ? "插入图片" : "使用这张图片"}</button><button>取消</button>`;
      const input = picker.querySelector("input"),
        select = picker.querySelector("select"),
        ok = picker.querySelector("button");
      let rows, owner = a;
      if (!role) {
        const kind = document.createElement("select");
        kind.setAttribute("aria-label", "图片分类");
        for (const [type, label] of [[1023, "动画图片"], [1021, "场景贴图"], [1013, "文字房图片"]])
          kind.add(new Option(label, type, false, !add && frames[pos]?.AnimSprite?.ReferenceType === type));
        input.before(kind);
        kind.onchange = () => {
          owner = { ReferenceType: Number(kind.value) };
          rows = sheetPanel.listOptions("effectFrame", owner, path);
          input.value = "";
          input.oninput?.();
        };
        kind.onchange();
      }
      const search = role ? roleStudio.frameSearch(input, select) : (term) =>
        rows.filter((row) => row.join(" ").toLowerCase().includes(term))
          .map(([v, n, s], i) => new Option(sheetArt.choice(v, n, s, i), v));
      input.oninput = () => {
        const term = input.value.toLowerCase().trim();
        select.replaceChildren(...search(term));
        const key = !add && frames[pos]?.AnimSprite?.Key;
        if (key && !term && Array.from(select.options).some(o => o.value === key)) select.value = key;
        if (role && !select.length)
          select.add(new Option(term ? "没有匹配的图片" : input.placeholder, ""));
        ok.disabled = !select.value;
      };
      input.oninput();
      input.focus();
      picker.lastElementChild.onclick = () => (picker.hidden = true);
      if (!add) {
        const i = pos;
        sheetArt.local(picker, frameAddress(), replaceSprite, role ? undefined : async img => {
          await loading[i];
          return fitEffectFrame(img, buttons[i].querySelector("img"));
        });
      }
      ok.onclick = () => {
        const fresh = sheetBook.newEntry(path, select.value, {
          owner,
          character: v,
          catalog: index,
        });
        if (!fresh) return say("请重新选择一张已登记的图片。");
        commit(() => {
          if (add) {
            pos = n ? pos + 1 : 0;
            (a[listKey] ??= []).splice(pos, 0, fresh);
          } else {
            const f = frames[pos];
            replaceSprite(f, fresh.AnimSprite);
            memory.delete(f);
          }
        });
      };
    }
    function openPanel(button) {
      pause();
      return showSavedPanel(q("#clipPick"), button);
    }
    function effectOptions(panel) {
      const seconds = duration(frames[0]);
      const uniform = n && seconds > 0 && frames.every(f => duration(f) === seconds);
      panel.insertAdjacentHTML("afterend", `<div id="effectOptions" class="clipbar">
        <label>画面类型<select aria-label="画面类型"><option>由 AI 判断</option><option>透明特效</option><option>完整背景</option></select></label>
        <label>宽度<input type="number" min="1" aria-label="图片宽度" placeholder="自动"></label>
        <label>高度<input type="number" min="1" aria-label="图片高度" placeholder="自动"></label>
        <label>帧数<input type="number" min="2" aria-label="帧数" value="${n >= 2 ? n : ""}" placeholder="自动"></label>
        <label>每帧时长<input type="number" min="0" step="any" aria-label="每帧时长" value="${uniform ? seconds : ""}" placeholder="${n ? "原节奏" : "自动"}">秒</label>
        <small>只保留火焰、烟雾等主体时选「透明特效」。保留整幅画面时选「完整背景」。播放方式沿用上方的「循环播放」设置。宽高按像素填写，留空由 AI 决定。</small>
      </div>`);
      const options = panel.nextElementSibling;
      const [kind, width, height, count, hold] = options.querySelectorAll("select, input");
      const fillSize = img => {
        if (!img || width.value || height.value) return;
        const size = frameLayout(img, false);
        width.value = size.width;
        height.value = size.height;
      };
      const img = rail.querySelector("img");
      if (img) fillSize(img);
      else loading[0]?.then(fillSize);
      return input => {
        const details = [
          "画面类型：" + kind.value,
          "播放方式：" + (a.IsLoop ? "循环播放" : "只播放一次"),
          width.value && height.value && `图片尺寸：${width.value} × ${height.value}`,
          count.value && "帧数：" + count.value,
          hold.value && `每帧时长：${hold.value} 秒`,
        ].filter(Boolean);
        const file = "Game/ExtraAnim/" + $("#filename").textContent;
        return [
          `使用 extra-animation-art-design。请为当前模组 ${file} 中「${v.EffectName || "未命名"}」的「${title || "未命名"}」（第${action + 1}段）生成贴图动画。`,
          details.join("\n"),
          "我的要求：" + input,
        ].filter(Boolean).join("\n\n");
      };
    }
    q("#clipAsk").onclick = () => {
      const panel = openPanel("#clipAsk");
      if (!panel) return;
      panel.innerHTML = `<div class="clipbar">
      <label>操作范围<select aria-label="操作范围"><option value="all">整段动画（${n} 帧）</option>${n ? '<option value="frame">当前帧（第 ' + (pos + 1) + " 帧）</option>" : ""}</select></label>
      <label>操作方式<select aria-label="操作方式"><option value="generate">AI 生成</option><option value="replace">使用已有素材替换</option></select></label></div>
      <textarea rows="3" aria-label="动画描述" placeholder="${role ? "描述动作，例如轻轻呼吸，双脚保持不动" : "描述特效，例如一道由亮变暗的蓝色闪电"}"></textarea>
      <div hidden><div class="clipbar"><input aria-label="素材来源"><button>选择图片</button></div></div>
      <p><strong>AI 生成是试验性功能，效果可能不稳定。</strong>指定已有成品时直接替换。生成或加工后，先在聊天中查看预览，确认后再应用。</p>
      <div class="clipbar"><button>发送到聊天</button><button>取消</button><output role="status"></output></div>`;
      const [scope, method] = panel.querySelectorAll("select"),
        [pickImage, send, cancel] = panel.querySelectorAll("button"),
        draft = panel.querySelector("textarea"),
        source = panel.querySelector("input"),
        status = panel.querySelector("output");
      const extraPrompt = !role && effectOptions(panel.firstElementChild);
      scope.onchange = method.onchange = () => {
        draft.hidden = method.value === "replace";
        panel.querySelector("p strong").hidden = draft.hidden;
        if (!role) q("#effectOptions").hidden = draft.hidden || scope.value !== "all";
        if (role) draft.placeholder = scope.value === "all" ? "留空由 AI 设计" : "描述这一帧的画面";
        source.parentElement.parentElement.hidden = !draft.hidden;
        source.placeholder =
          scope.value === "all"
            ? "粘贴图片文件夹、视频路径或素材链接"
            : "选择图片或粘贴路径、链接";
        status.textContent = "";
      };
      scope.onchange();
      cancel.onclick = () => (panel.hidden = true);
      pickImage.onclick = async () => {
        try {
          const picked = await request("pickImage");
          if (picked.path) source.value = picked.path;
        } catch (e) {
          if (e.code !== "CANCELLED")
            status.textContent = "无法选择图片，请粘贴路径或链接。";
        }
      };
      send.onclick = async () => {
        const replace = method.value === "replace",
          input = (replace ? source : draft).value.trim();
        if (role && !replace && scope.value === "all")
          return sendAnimation(send, status, rolePrompt(v, title || "未命名", input));
        if (!input)
          return (status.textContent = replace
            ? "请先选择图片或填写素材来源。"
            : "请先描述想要的画面。");
        if (extraPrompt && !replace && scope.value === "all")
          return sendAnimation(send, status, extraPrompt(input));
        const file =
          (role ? "Game/RoleModel/" : "Game/ExtraAnim/") +
          $("#filename").textContent;
        const name = (role ? v.ModelName : v.EffectName) || "未命名";
        const target = `当前 Mod 的${file}中「${name}」的${title || "未命名"}（第${action + 1}段）`;
        const skill = role ? "2d-animation-design" : "extra-animation-art-design";
        if (scope.value === "frame") {
          const task = replace ? `替换${target}的` : `为${target}生成`;
          return sendAnimation(send, status,
            `使用 ${skill}。请只${task}第${pos + 1}帧，保留其他帧和播放设置。\n\n${replace ? "素材来源" : "我的要求"}：${input}`);
        }
        await sendAnimation(send, status,
          `使用 ${skill}。请用我提供的素材替换${target}的整段动画，保留其他动作和定位点。\n\n素材来源：${input}`);
      };
    };
    q("#clipBatch").onclick = () => {
      const panel = openPanel("#clipBatch");
      if (!panel) return;
      panel.innerHTML = `<p>选择多张 PNG 图片。按文件名中的数字排序，例如第 2 张排在第 10 张前面。</p>
      <input type="file" aria-label="选择动画帧" accept="image/png,.png" multiple>
      <div class="cliprail"></div>
      <div class="clipbar"><select aria-label="导入方式"><option value="append">追加到末尾</option><option value="replace">替换整段（原有 ${n} 帧）</option></select>
      <label>每帧秒数<input type="number" min="0" step="any" value="${duration(frames[pos]) || 0.1}"></label></div>
      <p>导入会保存到当前 Mod，原图片文件会保留。</p>
      <div class="clipbar"><button disabled>导入并保存</button><button>取消</button><output role="status"></output></div>`;
      const input = panel.querySelector("input"),
        preview = panel.querySelector(".cliprail"),
        [apply, cancel] = panel.querySelectorAll("button"),
        output = panel.querySelector("output");
      cancel.onclick = () => {
        panel.hidden = true;
        panel.replaceChildren();
      };
      let images = [];
      input.onchange = async () => {
        const files = [...input.files].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true }),
        );
        apply.disabled = true;
        preview.replaceChildren();
        output.textContent = "正在读取图片…";
        if (files.reduce((sum, f) => sum + f.size, 0) > 64 * 1024 * 1024) {
          output.textContent = "一次最多导入 64 MB，请分批追加。";
          return;
        }
        input.disabled = true;
        try {
          images = [];
          for (const file of files) {
            const data = await sheetArt.imageData(file);
            const img = new Image();
            img.alt = img.title = file.name;
            img.src = data;
            preview.append(img);
            images.push(data.split(",")[1]);
          }
          apply.disabled = !images.length;
          output.textContent = "已选择 " + images.length + " 帧";
        } catch {
          output.textContent = "无法读取图片，请重新选择。";
        } finally {
          input.disabled = false;
        }
      };
      apply.onclick = async () => {
        const hold = clipRules.hold(
          panel.querySelector("input[type=number]").valueAsNumber,
          speed(),
        );
        if (!hold)
          return (output.textContent =
            "请填写正数秒数，并确保播放倍速不为零。");
        if (changed)
          return (output.textContent = "请先保存其他修改，再导入图片。");
        const mode = panel.querySelector("select").value;
        setBusy(true);
        try {
          const saved = await request("apply", {
            action: "import_frames",
            data: raw,
            baseRevision: revision,
            params: { action, mode, hold, images },
          });
          if (!saved.revision || typeof saved.data !== "string") throw Error();
          initial = raw = saved.data;
          revision = saved.revision;
          parse();
          dirty();
          pos = mode === "append" ? n : 0;
          await loadReferences();
          render();
          notice("已导入 " + images.length + " 帧并保存。");
        } catch (e) {
          output.textContent =
            e.code === "CONFLICT"
              ? "文件已被修改，请重新读取后再导入。"
              : "导入失败，请检查 PNG 图片和当前 Mod 的会话绑定。";
        } finally {
          setBusy(false);
        }
      };
    };
    q("#clipAdd").onclick = () => pick(true);
    q("#clipSwap").onclick = () => pick(false);
  }

  function draw(svg, buttons, pos, o, v, role, view, delta) {
    const { points, shadows, collision, onion, light, zoom } = view;
    svg.classList.toggle("dark", !light);
    const ground = role ? 245 : 155;
    const imageAt = (i) => buttons[i]?.querySelector("img");
    // All frames in the selected clip share a scale and origin.
    let fit = role ? 140 : 800;
    for (const b of buttons) {
      const img = b.querySelector("img");
      if (!img) continue;
      const g = img.geometry,
        r = clipRules.rect(img, role);
      const w = g?.ppu ? g.rectWidth / g.ppu : r.w,
        h = g?.ppu ? g.rectHeight / g.ppu : r.h;
      const px = g?.pivotX ?? 0.5,
        py = g?.pivotY ?? (role ? 0 : 0.5);
      fit = Math.min(
        fit,
        240 / (w * Math.max(px, 1 - px)),
        (ground - 22) / (h * (1 - py)),
        (288 - ground) / (h * py),
      );
    }
    const unit = fit * zoom;
    svg.dataset.unit = unit;
    const color = light ? "#274c4b" : "#ebf6ef";
    const p = (k) => (delta?.key === k ? delta : o[k]);
    const x = (k) => 270 + (p(k)?.x || 0) * unit,
      y = (k) => ground - (p(k)?.y || 0) * unit;
    const active = o !== v,
      shadow = active ? "Shadow_Pos" : "ShadowPos",
      size = active ? "Shadow_Size" : "ShadowSize";
    const center = active ? "Col_Center" : "ModelBoxColiderCenter",
      bounds = active ? "Col_Size" : "ModelBoxColiderSize";
    function image(i, alpha) {
      const img = imageAt(i);
      if (!img) return "";
      const r = clipRules.rect(img, role);
      const sx = role ? 1 : (v.AnimSize?.x ?? 1),
        sy = role ? 1 : (v.AnimSize?.y ?? 1);
      return `<image transform="translate(270 ${ground}) scale(${sx} ${sy})" x="${r.x * unit}" y="${r.y * unit}" width="${r.w * unit}" height="${r.h * unit}" opacity="${alpha}" href="${img.src}" preserveAspectRatio="none"/>`;
    }
    const half = (k, axis) => (Math.abs(p(k)?.[axis] || 0) * unit) / 2;
    const sx = half(size, "x"),
      sy = half(size, "y") * 0.2;
    let html = `<path d="M0 ${ground}H540 M270 0V310" stroke="${color}" opacity=".36" stroke-dasharray="4 5"/>`;
    if (role && shadows && p(shadow) && p(size))
      html += `<ellipse cx="${x(shadow)}" cy="${y(shadow)}" rx="${sx}" ry="${sy}" fill="#142425" opacity=".35"/>`;
    if (onion && buttons.length > 1 && view.reference !== pos)
      html += image(view.reference, 0.28);
    html +=
      image(pos, 1) ||
      `<text x="270" y="110" text-anchor="middle" fill="${color}">${buttons.length ? "暂无图片预览" : "添加图片帧后可在这里预览"}</text>`;
    const handles = [];
    function mark(
      k,
      label,
      xx = x(k),
      yy = y(k),
      tint = "#f7be50",
      factor = 0,
    ) {
      if (!p(k) || !Number.isFinite(p(k).x) || !Number.isFinite(p(k).y)) return;
      // Keep coincident handles selectable, with a leader back to the true point.
      const originalX = xx,
        originalY = yy;
      const left = xx > 400 || k === shadow || k === "BackPos";
      if (!delta?.key)
        while (
          handles.some(
            ([x, y]) => Math.abs(x - xx) < 19 && Math.abs(y - yy) < 20,
          )
        ) {
          xx += left ? -32 : 32;
          yy += originalY > 180 ? -22 : 22;
        }
      handles.push([xx, yy]);
      if (xx !== originalX)
        html += `<path d="M${originalX} ${originalY}L${xx} ${yy}" stroke="${tint}" stroke-width="1.5"/>`;
      html += `<g transform="translate(${xx} ${yy})"><rect data-handle="${k}" data-size="${factor}" x="-7" y="-7" width="14" height="14" rx="${factor ? 2 : 7}" fill="${tint}" stroke="#123f40" stroke-width="1.7"><title>${label}</title></rect><text class="cliptag" x="${left ? -11 : 11}" text-anchor="${left ? "end" : "start"}" y="-9">${label}</text></g>`;
    }
    if (role && view.positioning && points) {
      mark("HeadPos", "头顶");
      mark("CenterPos", "中心");
      mark("BasePos", "脚底");
      if (!active) {
        mark("FrontPos", "前方");
        mark("BackPos", "后方");
      }
    }
    if (role && view.positioning && shadows) {
      mark(shadow, "阴影", x(shadow), y(shadow), "#b9aafb");
      if (p(shadow))
        mark(size, "阴影大小", x(shadow) + sx, y(shadow) + sy, "#b9aafb", 0.2);
    }
    if (role && view.positioning && collision && p(center) && p(bounds)) {
      const w = half(bounds, "x"),
        h = half(bounds, "y");
      html += `<rect x="${x(center) - w}" y="${y(center) - h}" width="${w * 2}" height="${h * 2}" fill="#53e6d01a" stroke="#0dad97" stroke-dasharray="6 3" pointer-events="none"/>`;
      mark(center, "碰撞中心", x(center), y(center), "#55dfc1");
      mark(bounds, "碰撞大小", x(center) + w, y(center) + h, "#55dfc1", 1);
    }
    svg.innerHTML = html;
  }
  function bindPoints(svg, owner, stage, pause, commit) {
    let drag;
    const local = (e) =>
      new DOMPoint(e.clientX, e.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
    svg.onpointerdown = (e) => {
      const handle = e.target.closest("[data-handle]");
      if (!writable || !handle || e.button !== 0) return;
      e.preventDefault();
      pause();
      drag = {
        key: handle.dataset.handle,
        size: +handle.dataset.size,
        start: local(e),
        unit: +svg.dataset.unit,
      };
      svg.setPointerCapture(e.pointerId);
    };
    function value(e) {
      const { key, size, start, unit } = drag,
        m = local(e),
        origin = owner[key];
      const round = (x) => Number(x.toFixed(4));
      const change = (axis, factor) => {
        const v = origin[axis] + ((m[axis] - start[axis]) / unit) * factor;
        return round(size ? Math.max(0, v) : v);
      };
      return {
        key,
        x: change("x", size ? 2 : 1),
        y: change("y", size ? 2 / size : -1),
      };
    }
    svg.onpointermove = (e) => {
      if (drag) stage(value(e));
    };
    svg.onpointercancel = () => {
      drag = null;
      stage();
    };
    svg.onpointerup = (e) => {
      if (!drag) return;
      const { key, x, y } = value(e),
        p = owner[key];
      drag = null;
      if (x === p.x && y === p.y) return stage();
      commit(() => {
        p.x = x;
        p.y = y;
        rowsFor(p).x?.refresh();
        rowsFor(p).y?.refresh();
      });
    };
  }
})();
