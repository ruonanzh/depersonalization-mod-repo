import { basename } from "node:path";
import { pngInfo, readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";

type Picture = { file: string; bytes: Buffer };

// Keep the portable HTML small. Each link opens the complete, unchanged sibling PNG.
function thumbnail(bytes: Buffer, width: number, height: number) {
  const scale = Math.ceil(Math.max(width, height) / 480);
  if (scale <= 1) return bytes;
  const image = readRgbaPng(bytes);
  if (!image) return bytes;
  const w = Math.ceil(width / scale), h = Math.ceil(height / scale);
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y + 0.5) * height / h) * width;
    for (let x = 0; x < w; x++) {
      const i = (row + Math.floor((x + 0.5) * width / w)) * 4;
      rgba.writeUInt32LE(image.rgba.readUInt32LE(i), (y * w + x) * 4);
    }
  }
  return writeRgbaPng({ width: w, height: h, rgba });
}

export function idleFramePage(game: Picture, raw: Picture, reduced: Picture, hires: Picture, chromaKey: string, expand: boolean,
  palette: { file: string; colors: readonly (readonly number[])[] }, references: Buffer[], extracted: boolean) {
  const cards: string[] = [];
  function add(title: string, picture: Picture, use: string, narrow = false) {
    const { width, height } = pngInfo(picture.bytes);
    const src = thumbnail(picture.bytes, width, height).toString("base64");
    cards.push(`<a${picture.file ? ` href="${basename(picture.file)}"` : ""}>
      <div class="idle-caption"><strong>${title}</strong><span>${width} × ${height}</span></div>
      <div class="idle-stage"><img class="${narrow ? "idle-narrow" : "idle-full"}" alt="${title}" src="data:image/png;base64,${src}"></div>
      <div class="idle-use">${use}</div>
    </a>`);
  }
  for (const [index, bytes] of references.entries()) {
    add(index ? "玩家参考图" : "游戏风格参考", { bytes, file: "" }, index ? "角色外观" : "像素比例与画风");
  }
  const shared = extracted ? " / 已有形象" : game.file === raw.file ? " / Seedream 原图" : game.file === reduced.file ? " / Unfake 成图" : "";
  add("游戏尺寸起始帧" + shared, game, "游戏内使用 · 透明背景");
  add("高分辨率起始帧", hires, "视频生成用 · 抽帧时去除底色 " + chromaKey);
  if (reduced.file !== game.file && reduced.file !== raw.file)
    add("Unfake 成图", reduced, expand ? "像素化后，扩边前" : "像素化后，位置调整前", expand);
  if (raw.file !== game.file) add("Seedream 原图", raw, "保留生成时的尺寸和位置", expand);
  return Buffer.from(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>起始帧设计 · 候选图</title>
<style>
body:has(> .idle-page) {margin:0;background:#141422}
.idle-page {margin:auto;max-width:920px;padding:clamp(12px,3vw,32px);color:#f7f3ee;font:15px/1.6 system-ui,sans-serif;background:#141422;container-type:inline-size}
.idle-page header {display:flex;align-items:center;gap:12px;border-bottom:1px solid #5c4053;padding-bottom:14px}
.idle-page h1 {margin:0;color:#f5e7cf;font:700 26px/1.3 "Songti SC",SimSun,serif}
.idle-page small {color:#ffc069;border:1px solid #825238;padding:2px 9px;border-radius:4px;font-size:12px}
.idle-page p {color:#c4b8c6;margin:12px 0 18px;font-size:14px}
.idle-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.idle-grid a {display:block;color:#f5e7cf;border-radius:8px;padding:12px;background:#222137;border:1px solid #514258;text-decoration:none}
.idle-page .colors {display:grid;grid-template-columns:repeat(16,1fr);gap:3px;margin:12px 0}
.idle-page .colors span {aspect-ratio:1.6;border-radius:3px;border:1px solid #ffffff22}
.idle-caption a {color:#ffc069}
.idle-grid a[href]:hover,.idle-grid a:focus-visible {border-color:#e9783d;outline:1px solid #e9783d}
.idle-caption {display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;margin-bottom:10px}
.idle-caption span {color:#ffc069;font:13px monospace}
.idle-use {margin-top:9px;color:#c4b8c6;font-size:13px}
.idle-stage {position:relative;aspect-ratio:4/3;background:repeating-conic-gradient(#35364a 0 25%,#2e2f43 0 50%) 0 0/24px 24px;border-bottom:2px solid #ad785b}
.idle-stage img {position:absolute;inset:auto 0 0;margin:auto;object-fit:contain;object-position:center bottom;image-rendering:pixelated;height:100%;display:block}
.idle-stage .idle-full {width:100%}
.idle-stage .idle-narrow {width:37.5%;height:66.6667%}
@container (max-width:540px) {.idle-grid {grid-template-columns:1fr}}
</style>
</head>
<body>
<main class="idle-page">
<header><h1>起始帧设计</h1><small>设计对照</small></header>
<p>点击成图查看完整 PNG。${expand ? "两张扩边图保留人物比例，为其他动作预留空间。" : ""}</p>
<div class="idle-grid">
${cards.join("\n")}
</div>
<section style="margin-top:24px">
<div class="idle-caption"><strong>调色板 · ${palette.colors.length} 色</strong><a href="${basename(palette.file)}">下载 GPL</a></div>
<div class="colors">${palette.colors.map(rgb => {
    const hex = "#" + Buffer.from(rgb).toString("hex").toUpperCase();
    return `<span style="background:${hex}" title="${hex}" aria-label="${hex}"></span>`;
  }).join("")}</div>
<p>从透明游戏尺寸起始帧的人物像素中提取，供同一角色的各动作共用。</p>
</section>
</main>
</body>
</html>`);
}
