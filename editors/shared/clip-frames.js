const clipRules = {
  clock() {
    // Accumulate fractional frame times. After a stall, restart instead of rushing through frames.
    let due;
    return (ms) => {
      const now = performance.now();
      due = (due ?? now) + ms;
      if (due <= now) due = now + ms;
      return Math.max(1, Math.round(due - now));
    };
  },
  seconds(count, speed) {
    return Math.abs(speed)
      ? Number(((count ?? 1) / 10 / Math.abs(speed)).toFixed(6))
      : null;
  },
  hold(seconds, speed) {
    const n = Number((seconds * 10 * Math.abs(speed)).toFixed(6));
    return Number.isFinite(n) && n > 0 ? n : null;
  },
  // Restore the cropped sprite relative to its original Unity pivot, in game units.
  rect(img, role) {
    const g = img.geometry;
    const ppu = g?.ppu || (role ? 64 : 100);
    const w = img.naturalWidth / ppu,
      h = img.naturalHeight / ppu;
    if (!g) return { x: -w / 2, y: role ? -h : -h / 2, w, h };
    return {
      x: (g.offsetX - g.pivotX * g.rectWidth) / ppu,
      y: (g.pivotY * g.rectHeight - g.offsetY - img.naturalHeight) / ppu,
      w,
      h,
    };
  },
  group(v, key) {
    return v.PointPosDatas?.find((g) => g?.AnimKeys?.includes(key)) ?? v;
  },
};
function frameThumbnail(f, role, book) {
  const ref = f?.AnimSprite;
  if (ref?.Key)
    return sheetArt.slot("AnimationList[]." + (role ? "SpriteDatas" : "ExtraAnims") + "[].AnimSprite.Key", book, ref, ref.Key);
  if (!role && canApply && f?.ResLoadPath && (!f.UseAtals || f.SpriteName)) {
    const request = {
      animation: f.ResLoadPath,
      sprite: f.UseAtals ? f.SpriteName : undefined,
    };
    return `<span class="thumbnail" data-image="" data-preview="${esc(JSON.stringify(request))}">暂无预览</span>`;
  }
  return "";
}
async function loadFrame(el, frame) {
  if (!el) return;
  await sheetArt.preload(el);
  const img = el.querySelector("img");
  if (img && !img.geometry && frame?.AnimSprite?.ReferenceType === 1021) {
    img.geometry = { ppu: 64, pivotX: 0.5, pivotY: 0.5, rectWidth: img.naturalWidth,
      rectHeight: img.naturalHeight, offsetX: 0, offsetY: 0 };
  }
  return img;
}
