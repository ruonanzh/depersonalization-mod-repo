import type { VideoAnimationType } from "./idle-animation-job.ts";

type IdleAnimationPreview = {
  type?: VideoAnimationType;
  actionKey?: string;
  apng: Buffer;
  width: number;
  height: number;
  frameDurationsMs: readonly number[];
  replacementModel?: string;
  loop: boolean;
};

export function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function idleAnimationPage({ type = "idle", actionKey, apng, width, height, frameDurationsMs, replacementModel, loop }: IdleAnimationPreview) {
  const label = { idle: "待机", move: "通用移动", walk: "行走", run: "奔跑", once: "单次", loop: "原地循环" }[type];
  const seconds = (frameDurationsMs.reduce((total, delay) => total + delay, 0) / 1000).toLocaleString("zh-CN", {
    maximumFractionDigits: 3,
    useGrouping: false,
  });
  const target = replacementModel ? `替换候选 · <code>${escapeHtml(replacementModel)}</code>` : "新建候选";
  return Buffer.from(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${label}动画预览</title>
<style>
body:has(> .dp-idle-animation) {margin:0;background:#151422}
.dp-idle-animation {box-sizing:border-box;max-width:780px;margin:auto;padding:clamp(14px,4vw,32px);background:#151422;color:#f5eee6;font:15px/1.6 system-ui,sans-serif}
.dp-idle-animation h1 {margin:0;color:#fae9d2;font:700 27px/1.3 "Songti SC",SimSun,serif}
.dp-idle-animation p {margin:6px 0 16px;color:#d2c2cf;overflow-wrap:anywhere}
.dp-idle-animation figure {margin:0;border:1px solid #675269;border-radius:9px;overflow:hidden;background:#222138}
.dp-idle-animation-stage {display:grid;place-items:center;min-height:240px;padding:12px;background:repeating-conic-gradient(#35364a 0 25%,#2e2f43 0 50%) 0 0/24px 24px}
.dp-idle-animation-stage img {display:block;width:min(100%,var(--preview-width));height:auto;image-rendering:pixelated}
.dp-idle-animation figcaption {display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;padding:8px 12px;color:#ffd18c}
</style>
</head>
<body>
<main class="dp-idle-animation">
<h1>${actionKey ? escapeHtml(actionKey) + " · " : ""}${label}动画预览</h1>
<p>${target} · 尚未应用到模组</p>
<figure>
<div class="dp-idle-animation-stage"><img alt="${label}动画" width="${width}" height="${height}" style="--preview-width:${width * 3}px" src="data:image/png;base64,${apng.toString("base64")}"></div>
<figcaption><span>${width} × ${height} 像素</span><span>${frameDurationsMs.length} 帧</span><span>${seconds} 秒</span><span>${loop ? "循环播放" : "播放一次"}</span></figcaption>
</figure>
</main>
</body>
</html>`);
}
