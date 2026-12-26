const projectionSize = { width: 166, height: 54 };

function mountProjection(panel, localBox, show, savePng) {
  const start = document.createElement("button");
  start.textContent = "从主图生成投影";
  const status = document.createElement("output");
  status.setAttribute("role", "status");
  panel.prepend(start, status);
  start.onclick = async () => {
    const key = doc.Data.value.IconReference?.Key;
    const thumb = document.querySelector('[data-art-toggle="IconReference.Key"]')
      ?.closest(".art").querySelector(".thumbnail");
    start.disabled = true;
    if (thumb && !thumb.querySelector("img") && (thumb.dataset.image || thumb.dataset.preview))
      await show(thumb);
    start.disabled = false;
    const img = thumb?.querySelector("img");
    if (!key || !img) {
      status.textContent = "无法读取条目主图。请先选择可预览的主图，或用本地 PNG 替换投影。";
      return;
    }
    status.textContent = "";
    start.hidden = localBox.hidden = true;
    const edit = document.createElement("div");
    edit.className = "art-row";
    edit.style.width = "100%";
    edit.innerHTML =
      '<small>拖动下方图片，选择要展示的部分。主图保持原大小。</small>' +
      '<canvas aria-label="投影预览" style="width:min(100%,498px);height:auto;image-rendering:pixelated;touch-action:none;cursor:grab;background:#394043"></canvas>' +
      '<button>恢复位置</button><button>取消生成</button><button>保存投影图</button>';
    panel.prepend(edit);
    const canvas = edit.querySelector("canvas");
    const [reset, cancel, apply] = edit.querySelectorAll("button");
    const { width, height } = projectionSize;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // Median opacity from the game's 166 × 54 projections, starting at x=72.
    const fade = [
      1,1,2,3,4,6,8,9,11,13,16,18,21,24,26,29,32,36,39,43,46,50,54,58,
      62,66,70,74,79,83,87,92,96,101,105,110,114,119,124,128,133,138,
      142,146,151,156,160,165,169,173,178,182,186,191,195,198,202,206,
      210,214,217,220,224,227,230,232,235,238,240,242,244,246,248,250,
      251,252,253,254,
    ];
    let x, y, drag;
    function draw(left, top) {
      x = Math.max(73 - img.naturalWidth, Math.min(width - 1, Math.round(left)));
      y = Math.max(1 - img.naturalHeight, Math.min(height - 1, Math.round(top)));
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, x, y);
      const frame = ctx.getImageData(0, 0, width, height);
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++)
          frame.data[(j * width + i) * 4 + 3] = i < 72 ? 0 : (fade[i - 72] ?? 255);
      }
      ctx.putImageData(frame, 0, 0);
      // Stepped corners on the right edge.
      ctx.clearRect(159, 0, 7, 8);
      ctx.clearRect(157, 3, 2, 6);
      ctx.clearRect(156, 7, 1, 3);
      ctx.clearRect(157, 9, 2, 1);
      ctx.clearRect(159, 8, 4, 1);
      for (let j = 46; j < height; j++) ctx.clearRect(Math.max(158, 209 - j), j, 8, 1);
    }
    reset.onclick = () => draw(133 - Math.round(img.naturalWidth / 2), 27 - Math.round(img.naturalHeight / 2));
    reset.onclick();
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      drag = { x, y, left: e.clientX, top: e.clientY };
    };
    canvas.onpointermove = (e) => {
      if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
      const rect = canvas.getBoundingClientRect();
      draw(drag.x + (e.clientX - drag.left) * width / rect.width,
           drag.y + (e.clientY - drag.top) * height / rect.height);
    };
    canvas.onlostpointercapture = () => { drag = null; };
    cancel.onclick = () => {
      edit.remove();
      start.hidden = localBox.hidden = false;
      status.textContent = "";
    };
    apply.onclick = () => {
      if (key !== doc.Data.value.IconReference?.Key) {
        cancel.onclick();
        status.textContent = "主图已更换，请重新生成投影。";
        return;
      }
      return savePng({ src: canvas.toDataURL() }, null, status);
    };
  };
}
