const sceneLightLayers = {
  Default: 0,
  BG: 1679819639,
  Chara: -311234991,
  Front: -662981373,
};
function activeLights(lights, mode, trial) {
  const enabled = lights.filter((l) =>
    mode === "on" && trial?.size && l.switches?.length
      ? l.switches.every((s) => trial.get(s.trail) ?? s.active)
      : l[mode],
  );
  return enabled.filter(
    (l) =>
      !l.backup ||
      mode === "off" ||
      !enabled.some((b) => b.root === l.root && b.type === 4 && !b.backup),
  );
}
function lightCanvas(width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
// URP 2D lookup curve. The middle 128 rows of the 192-row ramp are retained.
const clamp = (x) => Math.max(0, Math.min(1, x)),
  pictures = new WeakMap();
function falloff(f) {
  const row = clamp(f) * 128 - 0.5,
    lo = Math.floor(row),
    k = row - lo;
  function power(i) {
    const b = (64 + Math.min(127, Math.max(0, i))) / 256;
    return Math.log(1 - b) / Math.log(b);
  }
  const a = power(lo),
    b = power(lo + 1),
    table = new Float32Array(2049);
  for (let i = 0; i <= 2048; i++)
    table[i] = (1 - k) * (i / 2048) ** a + k * (i / 2048) ** b;
  return table;
}
function polygonStrength(shape, x, y, edge) {
  let inside = false,
    d = Infinity;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const a = shape[j],
      b = shape[i],
      u = b[0] - a[0],
      v = b[1] - a[1],
      dx = x - a[0],
      dy = y - a[1];
    if (a[1] > y !== b[1] > y && dx < (u * dy) / v) inside = !inside;
    const t = clamp((dx * u + dy * v) / (u * u + v * v || 1));
    d = Math.min(d, (dx - u * t) ** 2 + (dy - v * t) ** 2);
  }
  return inside ? 1 : edge > 0 ? clamp(1 - Math.sqrt(d) / edge) : 0;
}
function texels(img) {
  if (!pictures.has(img)) {
    const g = lightCanvas(img.width, img.height).getContext("2d");
    g.drawImage(img, 0, 0);
    pictures.set(img, g.getImageData(0, 0, img.width, img.height).data);
  }
  return pictures.get(img);
}
// Rasterize only the affected rectangle, independent of intensity, RGB, order and target layers.
function sceneLightField(active, W, H, images, { w, h, scale, tx, ty }) {
  function texture(l, W, H) {
    const img = images.get(l.cookie);
    const [a, b, c, d] = l.basis,
      det = a * d - b * c,
      px = (W / w) * scale,
      py = (H / h) * scale;
    const cx = (W / w) * tx + l.x * px,
      cy = (H / h) * ty - l.y * py,
      rx = l.type === 2 ? img.width / 128 : l.r,
      ry = l.type === 2 ? img.height / 128 : l.r;
    const spread = l.type === 1 ? l.edge : 0;
    let bounds =
      l.type === 1
        ? l.shape.map(([x, y]) => [x, y])
        : [
            [-rx, -ry],
            [rx, -ry],
            [-rx, ry],
            [rx, ry],
          ];
    const X = bounds.map(([x, y]) => cx + px * (a * x + c * y)),
      Y = bounds.map(([x, y]) => cy - py * (b * x + d * y)),
      ex = px * spread * Math.hypot(a, c),
      ey = py * spread * Math.hypot(b, d);
    const left = Math.max(0, Math.floor(Math.min(...X) - ex)),
      right = Math.min(W, Math.ceil(Math.max(...X) + ex)),
      top = Math.max(0, Math.floor(Math.min(...Y) - ey)),
      bottom = Math.min(H, Math.ceil(Math.max(...Y) + ey));
    let n = Math.max(0, right - left) * Math.max(0, bottom - top),
      weights = new Float32Array(n),
      rgbMap = img ? new Uint8Array(n * 3) : null,
      src = img && texels(img),
      lut = falloff(l.fall);
    let pos = 0;
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++, pos++) {
        const u = (x + 0.5 - cx) / px,
          v = (cy - y - 0.5) / py,
          xx = (d * u - c * v) / det,
          yy = (a * v - b * u) / det;
        let strength = 1;
        if (l.type === 3) {
          const dist = Math.hypot(xx, yy);
          if (dist >= l.r) continue;
          let t = clamp((l.r - dist) / Math.max(0.00001, l.r - l.inner));
          if (l.angle < 360) {
            const angle = (Math.abs(Math.atan2(xx, yy)) * 360) / Math.PI;
            t *= clamp(
              (l.angle - angle) / Math.max(0.00001, l.angle - l.innerAngle),
            );
          }
          strength = lut[Math.round(t * 2048)];
        } else if (l.type === 1)
          strength =
            lut[Math.round(2048 * polygonStrength(l.shape, xx, yy, l.edge))];
        if (img) {
          const ix = Math.floor((0.5 + xx / (2 * rx)) * img.width),
            iy = Math.floor((0.5 - yy / (2 * ry)) * img.height);
          if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) continue;
          const j = (ix + iy * img.width) * 4;
          if (l.type === 2) strength *= src[j + 3] / 255;
          for (let k = 0; k < 3; k++) rgbMap[3 * pos + k] = src[j + k];
        }
        weights[pos] = strength;
      }
    return { W, H, img, left, right, top, bottom, weights, rgbMap };
  }

  let dst = new Float32Array(W * H * 3);
  for (const style of new Set(active.map((l) => l.style))) {
    const list = active.filter((l) => l.style === style),
      base = list.find((l) => l.type === 4);
    const field =
      style === active[0].style ? dst : new Float32Array(dst.length);
    if (base) {
      const [r, g, b] = base.color.map((v) => v * base.power);
      for (let i = 0; i < field.length; i += 3) {
        field[i] = r;
        field[i + 1] = g;
        field[i + 2] = b;
      }
    }
    for (const l of list
      .filter((l) => l.type !== 4)
      .sort((a, b) => a.order - b.order)) {
      const { left, right, top, bottom, weights, rgbMap } = texture(l, W, H),
        [red, green, blue] = l.color.map(
          (v) => (v * l.power * l.alpha) / (rgbMap ? 255 : 1),
        );
      for (let y = top, j = 0; y < bottom; y++)
        for (let x = left; x < right; x++, j++) {
          const f = weights[j];
          if (!f) continue;
          const i = (y * W + x) * 3,
            keep = l.over === 1 ? 1 - f : 1;
          field[i] = field[i] * keep + red * f * (rgbMap ? rgbMap[j * 3] : 1);
          field[i + 1] =
            field[i + 1] * keep + green * f * (rgbMap ? rgbMap[j * 3 + 1] : 1);
          field[i + 2] =
            field[i + 2] * keep + blue * f * (rgbMap ? rgbMap[j * 3 + 2] : 1);
        }
    }
    // The game's two used styles (0 and 3) both modulate sprite color.
    if (dst !== field) for (let i = 0; i < dst.length; i++) dst[i] += field[i];
  }
  return dst;
}
function modulate(src, dst, light, W, H, worldW, worldH) {
  if (W === worldW && H === worldH) {
    for (let i = 0, j = 0; i < src.length; i += 4, j += 3) {
      dst[i + 3] = src[i + 3];
      if (!src[i + 3]) continue;
      for (let c = 0; c < 3; c++) dst[i + c] = src[i + c] * light[j + c];
    }
    return;
  }
  const xs = new Float32Array(worldW);
  for (let x = 0; x < worldW; x++)
    xs[x] = Math.max(0, Math.min(W - 1, ((x + 0.5) * W) / worldW - 0.5));
  for (let y = 0, i = 0; y < worldH; y++) {
    const fy = Math.max(0, Math.min(H - 1, ((y + 0.5) * H) / worldH - 0.5)),
      y0 = Math.floor(fy),
      dy = fy - y0,
      drow = y0 === H - 1 ? 0 : 3 * W;
    for (let x = 0; x < worldW; x++, i += 4) {
      dst[i + 3] = src[i + 3];
      if (!src[i + 3]) continue;
      const fx = xs[x],
        x0 = Math.floor(fx),
        dx = fx - x0,
        dc = x0 === W - 1 ? 0 : 3;
      for (let c = 0; c < 3; c++) {
        const a = (y0 * W + x0) * 3 + c,
          b = a + drow;
        dst[i + c] =
          src[i + c] *
          ((light[a] * (1 - dx) + light[a + dc] * dx) * (1 - dy) +
            (light[b] * (1 - dx) + light[b + dc] * dx) * dy);
      }
    }
  }
}

// Batch consecutive sprites with the same lights so depth and alpha order stay intact.
function drawLitScene(ctx, sprites, drawSprite, lights, images, view) {
  const { w, h, scale } = view,
    ratio = ctx.getTransform().a;
  const density = Math.min(ratio * 0.5, 64 / scale);
  const W = Math.max(1, Math.round(w * density)),
    H = Math.max(1, Math.round(h * density));
  const width = ctx.canvas.width,
    height = ctx.canvas.height;
  const g = lightCanvas(width, height).getContext("2d", {
    willReadFrequently: true,
  });
  g.scale(ratio, ratio);
  const maps = new Map();
  for (let start = 0; start < sprites.length;) {
    const group = sprites[start].depth.group;
    let end = start + 1;
    while (end < sprites.length && sprites[end].depth.group === group) end++;
    const affected = lights.filter((l) =>
      l.ids.includes(sceneLightLayers[group] ?? 0),
    );
    const key = affected.map((l) => lights.indexOf(l)).join(",");
    if (!maps.has(key))
      maps.set(key, sceneLightField(affected, W, H, images, view));
    g.clearRect(0, 0, w, h);
    for (let i = start; i < end; i++) drawSprite(g, sprites[i]);
    const pixels = g.getImageData(0, 0, width, height);
    modulate(pixels.data, pixels.data, maps.get(key), W, H, width, height);
    g.putImageData(pixels, 0, 0);
    ctx.drawImage(g.canvas, 0, 0, width / ratio, height / ratio);
    start = end;
  }
}
