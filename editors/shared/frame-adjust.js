"use strict";
function placeFrame(width, height, bounds, x, y, ground) {
  return [
    Math.max(-bounds.left, Math.min(width - bounds.right, Math.round(x))),
    ground ? height - bounds.bottom : Math.max(-bounds.top, Math.min(height - bounds.bottom, Math.round(y))),
  ];
}

// The PNG origin is bottom center at 64 PPU for roles, center at 100 PPU for effects.
function frameLayout(img, role, factor = 1, replacement) {
  const r = clipRules.rect(img, role), g = img.geometry;
  const pixels = n => Math.max(1, Math.round(n));
  let width = img.naturalWidth, height = img.naturalHeight;
  if (role) {
    if (g) {
      width = Math.max(128, 2 * Math.ceil(64 * Math.max(-r.x, r.x + r.w)));
      height = Math.max(96, Math.ceil(-r.y * 64), Math.ceil(r.h * 64));
    }
    const w = pixels(r.w * 64 * factor), h = pixels(r.h * 64 * factor);
    const x = g ? Math.round(width / 2 + r.x * 64 * factor) : Math.floor((width - w) / 2);
    const y = height - h + Math.round((r.y + r.h) * 64 * factor);
    return { width, height, x, y, w, h };
  }
  if (g) {
    // Pad the shorter side of an off-center sprite so its pivot lands at the PNG center.
    const rw = g.rectWidth / g.ppu, rh = g.rectHeight / g.ppu;
    width = pixels(200 * rw * Math.max(g.pivotX, 1 - g.pivotX));
    height = pixels(200 * rh * Math.max(g.pivotY, 1 - g.pivotY));
    if (replacement) {
      // A new local PNG represents the entire artwork, not the cropped atlas rectangle.
      const fit = Math.min(rw / replacement.naturalWidth, rh / replacement.naturalHeight);
      r.w = replacement.naturalWidth * fit;
      r.h = replacement.naturalHeight * fit;
      r.x = (0.5 - g.pivotX) * rw - r.w / 2;
      r.y = (g.pivotY - 0.5) * rh - r.h / 2;
    }
  }
  const scale = 100 * factor;
  const w = pixels(r.w * scale), h = pixels(r.h * scale);
  let x = Math.round(width / 2 + r.x * scale), y = Math.round(height / 2 + r.y * scale);
  // Rounding a trimmed atlas origin and size separately can overshoot an edge by one pixel.
  if (factor === 1) {
    x = Math.max(0, Math.min(width - w, x));
    y = Math.max(0, Math.min(height - h, y));
  }
  return { width, height, x, y, w, h };
}

function fitEffectFrame(img, original) {
  if (!original?.geometry) return img;
  const { width, height, x, y, w, h } = frameLayout(original, false, 1, img);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, w, h);
  return { src: canvas.toDataURL() };
}

function adjustFrame(box, img, title, index, savePng, { role = false, reference } = {}) {
  const dialog = document.createElement("dialog");
  box.append(dialog);
  dialog.id = "frameAdjust";
  dialog.classList.toggle("effect-frame", !role);
  dialog.setAttribute("aria-labelledby", "frameTitle");
  dialog.innerHTML = `
    <h3 id="frameTitle"></h3>
    <div class="frame-stage"><canvas tabindex="0" aria-label="拖动${role ? "人物" : "图片"}或按方向键移动"></canvas></div>
    <div class="frame-size"><label for="frameScale">${role ? "人物大小" : "图片大小"}</label><input type="range" min="25" max="200" id="frameScale" value="100"><output></output></div>
    <div class="frame-options">
      ${role ? '<label><input type="checkbox" id="frameGround">自动贴地</label>' : ""}
      <label><input type="checkbox" id="frameIdle">${role ? "显示待机姿势" : "显示参考帧"}</label>
    </div>
    <p></p><small role="status"></small>
    <div class="clipbar"><button>重置</button><button>取消</button><button class="primary">确认调整并保存</button></div>`;
  const q = s => dialog.querySelector(s);
  q("h3").textContent = title + " · 第 " + (index + 1) + " 帧";
  const canvas = q("canvas"), scale = q("#frameScale"), ground = q("#frameGround"), ghost = q("#frameIdle");
  const [reset, cancel, apply] = dialog.querySelectorAll("button");
  const status = q("small");
  const { width, height } = frameLayout(img, role);
  canvas.width = width;
  canvas.height = height;
  const stage = q(".frame-stage");
  stage.style.maxWidth = "min(100%, " + (width / height * 48) + "vh)";
  if (reference) {
    const r = clipRules.rect(reference, role);
    const ppu = role ? 64 : 100;
    const ref = reference.cloneNode();
    ref.alt = role ? "待机第一帧" : "参考帧";
    ref.style.left = 50 + r.x * ppu * 100 / width + "%";
    ref.style.top = (role ? 100 : 50) + r.y * ppu * 100 / height + "%";
    ref.style.width = r.w * ppu * 100 / width + "%";
    stage.prepend(ref);
    ghost.checked = true;
    ghost.onchange = () => ref.hidden = !ghost.checked;
  } else {
    ghost.disabled = true;
    ghost.parentElement.append(role ? "（暂无待机图）" : "（暂无参考图）");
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
    const [left, top] = placeFrame(width, height, bounds, x + dx, y + dy, ground?.checked);
    // Clipping and grounding affect this rendering, not the requested offset.
    shownX = left - x;
    shownY = top - y;
    ctx.clearRect(0, 0, width, height);
    ctx.putImageData(pixels, left, top);
    apply.disabled = (role && !bounds.right) || (+scale.value === 100 && !shownX && !shownY);
    q("p").textContent = !role
      ? "拖动图片或按方向键移动。十字线标出动画中心，播放时各帧的中心对齐。"
      : ground.checked
      ? "拖动人物或按方向键左右移动。取消自动贴地后，可以上下移动。"
      : "拖动人物或按方向键移动。开启自动贴地，让图片最低处落到地面。";
  }
  function resize(initial = false) {
    const factor = +scale.value / 100;
    q("output").textContent = scale.value + "%";
    const layout = frameLayout(img, role, factor);
    const { w, h } = layout;
    x = layout.x;
    y = layout.y;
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
      scale.max = bounds.right
        ? Math.floor(100 * Math.min(2, width / (bounds.right - bounds.left), height / (bounds.bottom - bounds.top)))
        : 200;
      if (ground) ground.checked = y + bounds.bottom === height;
      dx = dy = 0;
    }
    draw();
  }
  scale.oninput = () => resize();
  if (ground) ground.onchange = draw;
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
    if (!ground?.checked) dy = moved(drag.dy, drag.shownY, (e.clientY - drag.y) * height / r.height);
    draw();
  };
  canvas.onlostpointercapture = () => drag = null;
  canvas.onkeydown = e => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    dx = moved(dx, shownX, (e.key === "ArrowRight") - (e.key === "ArrowLeft"));
    if (!ground?.checked) dy = moved(dy, shownY, (e.key === "ArrowDown") - (e.key === "ArrowUp"));
    draw();
  };
  reset.onclick = () => {
    scale.value = 100;
    resize(true);
  };
  cancel.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  apply.onclick = () => savePng({ src: canvas.toDataURL() }, null, status);
  status.textContent = changed ? "确认后会先保存其他修改。"
    : role ? "只替换这一帧。保留原图和所有定位点。" : "只替换这一帧，保留原图和其他帧。";
  reset.onclick();
  dialog.showModal();
  canvas.focus();
}
