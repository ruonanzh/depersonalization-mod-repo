// Game sprites carry their own pivot. Local role frames stand on the baseline.
function sceneFramePosition(l, img, matrix = l.basis) {
  const width = img.naturalWidth, height = img.naturalHeight;
  const geometry = {width, height, ppu:l.animation ? 100 : 64, rectWidth:width, rectHeight:height,
    pivotX:0.5, pivotY:l.animation ? 0.5 : 0, offsetX:0, offsetY:0, ...img.geometry};
  return placement({matrix, flipX:l.flipX, flipY:l.flipY}, {geometry, preview:{}});
}

// A scene owns the placement and clip selection. Frames belong to ExtraAnim.
function sceneAnimations(el, redraw, paint) {
  let book, cancel;
  async function config(name) {
    if (!name) return;
    const local = project?.first("ExtraAnim", name);
    const row = local ? parseCompatibleEs3((await read(local.file)).data)?.Data?.value
      : await query("scene_animation", {name});
    if (row?.EffectName === name) return row;
  }
  async function decode(frame) {
    const item = document.createElement("div");
    item.hidden = true;
    item.innerHTML = frameThumbnail(frame, false, book ??= profileBook("extra_anim"));
    el.append(item);
    try {
      return await loadFrame(item.querySelector(".thumbnail"), frame);
    } finally {
      item.remove();
    }
  }
  function display(l, img) {
    if (!img) return;
    const matrix = [...l.basis];
    if (!l.animation.UseSpriteSortConfig) {
      const {AnimSize, SortName, SortOrder} = l.sequence.row;
      matrix[0] *= AnimSize?.x ?? 1;
      matrix[1] *= AnimSize?.x ?? 1;
      matrix[2] *= AnimSize?.y ?? 1;
      matrix[3] *= AnimSize?.y ?? 1;
      l.depth.group = SortName ?? "Default";
      l.depth.order = SortOrder ?? 0;
    }
    const pos = sceneFramePosition(l, img, matrix);
    if (!pos) return;
    Object.assign(l, pos);
    paint(l, img);
    redraw();
  }
  function load(layers) {
    const configs = new Map();
    return Promise.all(layers.filter(l => l.animation).map(l => {
      const {ConfigName:name, PlayAnimName:key} = l.animation;
      if (!configs.has(name)) configs.set(name, config(name).catch(() => undefined));
      const seq = l.sequence = {};
      l.bitmap = undefined;
      return seq.ready = configs.get(name).then(async row => {
        if (!row || l.sequence !== seq || !el.isConnected) return;
        const clips = row.AnimationList || [];
        const fallback = row.DefaultPlayAnim ? clips.find(c => c.AnimName === row.DefaultPlayAnim)
          : clips.length === 1 ? clips[0] : undefined;
        const clip = (key && clips.find(c => c.AnimName === key)) || fallback;
        const frames = clip?.ExtraAnims || [], speed = row.AnimSpeed ?? 1;
        const cache = [];
        const frame = i => cache[i] ??= decode(frames[i]);
        const first = speed < 0 ? frames.length - 1 : 0;
        Object.assign(seq, {row, clips, fallback, clip, frames, speed, frame, first});
        if (frames.length) {
          seq.start = await frame(first);
          if (l.sequence === seq && el.isConnected) display(l, seq.start);
        }
      });
    }));
  }
  function stop() {
    cancel?.();
    cancel = null;
  }
  async function controls(body, l, edit, describe) {
    const seq = l.sequence;
    const status = document.createElement("small");
    status.textContent = "正在读取动画…";
    body.append(status);
    await seq.ready;
    if (!body.isConnected || seq !== l.sequence) return;
    const {clips, fallback, clip, frames, speed, frame, first} = seq;
    if (!clips) {
      status.textContent = "未能读取这段动画。请检查动画文件或游戏目录。";
      return;
    }
    const key = l.animation.PlayAnimName || "";
    const label = document.createElement("label");
    label.textContent = "播放动画段";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "播放动画段");
    select.add(new Option(fallback ? "默认 · " + fallback.AnimName : "默认 · 不自动播放", ""));
    for (const c of clips) select.add(new Option(c.AnimName, c.AnimName));
    if (key && clip?.AnimName !== key) select.add(new Option(key + "（未找到）", key));
    select.value = key;
    select.disabled = !l.object || !writable;
    select.onchange = () => edit(() => l.object.animation.PlayAnimName = select.value, undefined, "animation");
    label.append(select);
    body.prepend(label);
    describe(select, "选择这个物件出现时播放哪一段。选「默认」会跟随贴图动画里的设置。");
    const say = i => status.textContent = "第 " + (i + 1) + " 帧 / 共 " + frames.length + " 帧 · " +
      (clip.IsLoop ? "循环播放" : "播放一次");
    if (!clip) status.textContent = "没有可自动播放的动画段。请选择要播放的动画段。";
    else if (!frames.length) status.textContent = "这段动画还没有图片。";
    else if (!speed) status.textContent = "播放速度为零，画面保持静止。";
    else if (l.inactive || l.alpha === 0) status.textContent = "物件未启用或完全透明，场景中看不到动画。";
    else {
      if (seq.start) say(first);
      else status.textContent = "第一帧图片暂时无法显示。";
      if (frames.length === 1) return;
      const play = document.createElement("button");
      play.textContent = "播放预览";
      body.insertBefore(play, status);
      play.onclick = () => {
        if (cancel) return stop();
        const delay = clipRules.clock();
        let timer;
        const reset = () => {
          clearTimeout(timer);
          play.textContent = "播放预览";
          display(l, seq.start);
          say(first);
        };
        cancel = reset;
        play.textContent = "停止预览";
        async function tick(i) {
          const img = await frame(i);
          if (cancel !== reset || !play.isConnected) return;
          if (img) {
            display(l, img);
            say(i);
          } else status.textContent = "无法显示第 " + (i + 1) + " 帧。";
          let next = i + Math.sign(speed);
          if (!frames[next]) {
            if (!clip.IsLoop) {
              play.textContent = "播放预览";
              cancel = null;
              return;
            }
            next = first;
          }
          frame(next);
          timer = setTimeout(() => tick(next), delay(1000 * clipRules.seconds(frames[i].ShowCount, speed)));
        }
        tick(first);
      };
    }
  }
  return { load, controls, stop };
}
