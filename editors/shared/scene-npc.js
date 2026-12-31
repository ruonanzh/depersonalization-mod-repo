// Re-read just the linked records after switching back from the appearance editor.
async function npcAppearance(npc) {
  const shipped = (table, key) => {
    for (const catalog of [sheetSnapshot.MDJX, sheetSnapshot.base])
      if (Object.hasOwn(catalog[table], key)) return catalog[table][key];
  };
  async function record(path) {
    return parseCompatibleEs3((await read(path)).data)?.Data?.value;
  }
  let name = roomModel(npc);
  if (name === null) return {};
  if (!name) {
    const table = npc.IsPartner ? "PartnerData" : "Charator";
    const person = project?.first(table, npc.RoleConfigId);
    name = person ? modelKey((await record(person.file)) || {}) : shipped(table, npc.RoleConfigId);
  }
  if (!name) return {};
  const local = project?.first("RoleModel", name);
  if (local) {
    const role = await record(local.file);
    if (role?.ModelName !== name) return { name };
    return { name, file: local.file, clips: role.AnimationList || [], role };
  }
  return { name, clips: shipped("actions", name)?.map((Key) => ({ Key })) };
}

// Use the frame picker’s image lookup, so local PNGs and game references follow the same path.
function previewNpcAction(body, role, init, clip, redraw) {
  const trigger = document.createElement("button");
  trigger.textContent = "预览初始动作";
  body.append(trigger);
  const stage = document.createElement("div");
  stage.className = "npc-playback";
  body.append(stage);
  let timer;
  function stop() {
    clearTimeout(timer);
    stage.replaceChildren();
    trigger.textContent = "预览初始动作";
    redraw();
  }
  trigger.onclick = () => {
    if (stage.childElementCount) return stop();
    const book = profileBook("role_model");
    const mode = roleActions.mode(init);
    const after = mode === "return" && role.AnimationList.find((a) => a.Key === role.DefaultName);
    const sequence = (a) =>
      (a?.SpriteDatas || []).map((frame) => {
        const ref = frame.AnimSprite;
        const item = document.createElement("div");
        if (a === after) item.className = "default-pose";
        item.hidden = true;
        if (ref?.Key)
          item.innerHTML = sheetArt.slot(
            "AnimationList[].SpriteDatas[].AnimSprite.Key",
            book,
            ref,
            ref.Key,
          );
        stage.append(item);
        const thumb = item.querySelector(".thumbnail");
        return { item, hold: frame.ShowCount ?? 1, ready: thumb && sheetArt.preload(thumb) };
      });
    let frames = sequence(clip),
      next = sequence(after);
    let repeat = mode === "repeat" || (mode === "inherit" && clip.IsLoop);
    const speed = init.AnimSpeed ?? 1;
    const delay = clipRules.clock();
    if (speed < 0) frames.reverse();
    trigger.textContent = "停止预览";
    const status = document.createTextNode("正在加载动画…");
    stage.append(status);
    let current;
    async function tick(i) {
      const { item, hold, ready } = frames[i];
      // Keep the previous frame visible until the next image has decoded.
      await ready;
      if (!item.isConnected) return;
      if (item.querySelector("img")) {
        if (current) current.hidden = true;
        else status.remove();
        current = item;
        item.hidden = false;
        redraw();
      } else if (!current) status.data = "暂无预览";
      if (!speed) return;
      timer = setTimeout(
        () => {
          if (i + 1 < frames.length) tick(i + 1);
          else if (repeat && frames.length > 1) tick(0);
          else if (next.length) {
            frames = next;
            next = [];
            repeat = after.IsLoop;
            tick(0);
          }
        },
        delay(1000 * clipRules.seconds(hold, speed)),
      );
    }
    tick(0);
  };
  return stop;
}

function npcActions(container, npc, edit, redraw) {
  let stopPreview;
  const body = document.createElement("div");
  container.append(body);
  function append(tag, text) {
    const el = document.createElement(tag);
    if (tag === "small") el.className = "scene-help";
    el.textContent = text;
    body.append(el);
    return el;
  }
  function select(title, rows, key, change) {
    const label = append("label", title),
      input = document.createElement("select");
    label.append(input);
    input.setAttribute("aria-label", title);
    for (const [value, name] of rows) input.add(new Option(name, value));
    input.value = key;
    input.disabled = !writable;
    input.onchange = () => change(input.value);
    return input;
  }
  const refresh = document.createElement("button");
  refresh.dataset.npcRefresh = "";
  refresh.textContent = "刷新动作";
  container.append(refresh);
  refresh.onclick = load;
  async function load() {
    if (!container.isConnected || refresh.disabled) return;
    refresh.disabled = true;
    let info;
    try {
      info = await npcAppearance(npc);
    } catch {
      info = {};
    } finally {
      refresh.disabled = false;
    }
    if (container.isConnected) show(info);
  }
  function show(info) {
    const { name, file, clips, role } = info;
    stopPreview?.();
    body.replaceChildren();
    append("small", name ? "当前外观 · " + name : "未找到独立的人物外观。");
    if (file) append("button", "编辑外观 ↗").onclick = () => go("model", name, file);
    const init = npc.InitAnim,
      key = init?.SpriteAnimName || "";
    const rows = [["", "使用默认设置"]];
    const seen = new Set([""]);
    for (const clip of clips || []) {
      if (!clip?.Key || seen.has(clip.Key)) continue;
      rows.push([clip.Key, roleActions.name(clip.Key)]);
      seen.add(clip.Key);
    }
    if (key && !seen.has(key)) rows.push([key, roleActions.name(key) + "（原设置）"]);
    const pick = (next) => {
      edit(() => roleActions.select(npc, next), undefined, "pose");
      // The clips are already available. Don't wait for the room bitmap to change.
      show(info);
    };
    const choice = select("初始动作", rows, key, pick);
    append("small", "选择人物出场时播放的动作。需要新动作时，先在人物外观中添加并保存。").id =
      "npc-initial-help";
    choice.setAttribute("aria-describedby", "npc-initial-help");
    if (!key && rows.length === 1) choice.disabled = true;
    if (!clips?.length) append("small", "没有可选动作。请先在人物外观里添加并保存动作。");
    if (key && !seen.has(key))
      append("small", "当前外观下未找到原动作。已保留原设置，请重新选择或恢复默认设置。");
    const clip = clips?.find((a) => a?.Key === key);
    if (clip && role && !clip.SpriteDatas?.length && !clip.IsUseOldMode)
      append("small", "此动作还没有图片。请到人物外观中添加动画帧。");
    if (!init || !key) {
      append("small", "不指定出场姿势。人物通常会进入待机。剧情和创建时的效果也可能改变姿势。");
      return;
    }
    append("small", "仅在本房间生效。停止预览后，画布显示人物的出场姿势。");
    if (clip?.SpriteDatas?.length && !clip.IsUseOldMode)
      stopPreview = previewNpcAction(body, role, init, clip, redraw);
    const speed = document.createElement("input");
    speed.type = "number";
    speed.step = "any";
    speed.setAttribute("aria-label", "初始动作倍速");
    speed.value = init.AnimSpeed ?? 1;
    speed.disabled = !writable;
    append("label", "播放倍速").append(speed);
    speed.onchange = () => {
      stopPreview?.();
      if (!Number.isFinite(speed.valueAsNumber)) speed.value = init.AnimSpeed ?? 1;
      else
        edit(() => {
          init.AnimSpeed = speed.valueAsNumber;
        });
    };
    append("small", "1 按原速播放，0.5 放慢一半，2 加快一倍。").id = "npc-speed-help";
    speed.setAttribute("aria-describedby", "npc-speed-help");
    const mode = select(
      "播放方式",
      [
        ["inherit", "沿用动作原有设置"],
        ["repeat", "持续循环播放"],
        ["return", "播放一次后恢复默认动作"],
      ],
      roleActions.mode(init),
      (next) => {
        stopPreview?.();
        edit(() => roleActions.playback(init, next));
        explain();
      },
    );
    const help = append("small", "");
    help.id = "npc-mode-help";
    mode.setAttribute("aria-describedby", help.id);
    help.setAttribute("aria-live", "polite");
    function explain() {
      help.textContent = {
        inherit:
          clip?.IsLoop == null
            ? "是否循环取决于人物外观中这个动作的设置。"
            : clip.IsLoop
              ? "这个动作在人物外观中已开启循环，会反复播放。"
              : "这个动作只播放一次，结束后停在最后一帧。",
        repeat: "反复播放这个动作，直到移动、剧情或其他效果切换动作。适合一直缝衣服或喝酒。",
        return:
          "播完一次后恢复" +
          (role?.DefaultName
            ? "「" + roleActions.name(role.DefaultName) + "」"
            : "人物外观中的默认动作") +
          "。适合挥手、点头等短动作。",
      }[mode.value];
    }
    explain();
    const battle = document.createElement("input");
    battle.type = "checkbox";
    battle.checked = !!init.UseDefaultAnimInBattle;
    battle.disabled = !writable;
    append("label", "战斗时沿用此动作").prepend(battle);
    append("small", "进入战斗时也尝试播放这个动作。").id = "npc-battle-help";
    battle.setAttribute("aria-describedby", "npc-battle-help");
    battle.onchange = () =>
      edit(() => {
        init.UseDefaultAnimInBattle = battle.checked;
      });
    const reset = append("button", "恢复默认设置");
    reset.disabled = !writable;
    reset.onclick = () => pick("");
  }
  load();
}
window.addEventListener("focus", () => {
  if (document.activeElement?.matches("input,textarea,select")) return;
  document.querySelector("[data-npc-refresh]")?.click();
});
