import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ArkConfig } from "./ark.ts";
import { requestArkImage } from "./ark-image.ts";
import { readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";
import { nearest } from "./mod-asset-fit.ts";
import { cleanIdleAlpha, idleActionPalette, idleKeyColor } from "./idle-animation-color.ts";
import { bottomGap, groundedFrame } from "./idle-frame.ts";
import { parseStartingPalette } from "./starting-palette.ts";
import { runUnfake } from "./static-asset-unfake.ts";
import { combatActions, combatLabels, type SinglePose } from "./movement-defaults.ts";
import { escapeHtml } from "./idle-animation-page.ts";
import {
  animationJobName,
  checksum,
  ensurePreview,
  IdleAnimationError,
  jsonBytes,
  portablePath,
} from "./idle-animation-job.ts";
import type { readIdleAnimationTiming } from "./idle-animation-input.ts";

function center(first: Buffer, game: Buffer, chromaKey: string) {
  const frame = readRgbaPng(first),
    sprite = readRgbaPng(game);
  if (!frame || !sprite) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  const { isBackground } = idleKeyColor(chromaKey, sprite);
  const { width, height, rgba } = frame;
  let l = width,
    t = height,
    r = -1,
    b = -1;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3] || isBackground(rgba[i], rgba[i + 1], rgba[i + 2])) {
      rgba.fill(0, i, i + 4);
      continue;
    }
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    l = Math.min(l, x);
    t = Math.min(t, y);
    r = Math.max(r, x);
    b = Math.max(b, y);
  }
  if (r < l) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  const x = Math.round((width - r + l - 1) / 2),
    y = Math.round((height - b + t - 1) / 2);
  const pixels = Buffer.alloc(rgba.length);
  for (let row = t; row <= b; row++) {
    rgba.copy(pixels, ((row - t + y) * width + x) * 4, (row * width + l) * 4, (row * width + r + 1) * 4);
  }
  return { bytes: writeRgbaPng({ width, height, rgba: pixels }), width, height };
}

type Timing = Awaited<ReturnType<typeof readIdleAnimationTiming>>;
type Inputs = {
  first: Buffer;
  game: Buffer;
  palette: Buffer;
  info: { gameWidth: number; gameHeight: number; scale: number; chromaKey: string };
};

export async function combatPose(
  workspace: string,
  mod: string,
  type: SinglePose,
  words: string,
  timing: Timing,
  inputs: Inputs,
  command: string,
  config: ArkConfig,
  trace: { job: string },
  generate = requestArkImage,
  unfake = runUnfake,
  signal?: AbortSignal,
) {
  const { first, game, palette, info } = inputs;
  const { gameWidth: width, gameHeight: height, scale: factor } = info;
  const centered = center(first, game, info.chromaKey);
  const prompt = posePrompt(type, words);
  const recipe = { ...info, version: 1, mode: "combat", type, prompt, timing, id: randomUUID() };
  const name = animationJobName(type, recipe);
  const dir = join(await ensurePreview(mod), name);
  const save = (file: string, bytes: Buffer) => writeFile(join(dir, file), bytes, { flag: "wx", signal });
  const relative = (file: string) => portablePath(workspace, join(dir, file));
  await mkdir(dir);
  trace.job = portablePath(workspace, dir);
  await save("recipe.json", jsonBytes(recipe));
  await save("first-frame.png", first);
  await save("game-frame.png", game);
  await save("palette.gpl", palette);
  await save("centered.png", centered.bytes);
  const plan = {
    source: { width: centered.width, height: centered.height },
    output: { width, height },
    factor,
    background: "transparent" as const,
  };
  await save(
    "request.json",
    jsonBytes({
      model: config.models.image,
      prompt,
      plan,
      references: ["centered.png"],
      sha256: checksum(centered.bytes),
    }),
  );
  const raw = await generate(
    { baseUrl: config.baseUrl, model: config.models.image, apiKey: config.apiKey },
    { prompt, plan, references: [centered.bytes] },
    signal,
  );
  await save("raw.png", raw);
  const original = readRgbaPng(raw);
  if (!original || original.width !== centered.width || original.height !== centered.height)
    throw new IdleAnimationError("ARK_IMAGE_SIZE_MISMATCH");
  // Sample the pixels Unfake will keep. A transparent pose can use the video key color for effects.
  const sample = { width, height, rgba: nearest(original, width, height) };
  cleanIdleAlpha(sample);
  const actionPalette = await idleActionPalette(command, parseStartingPalette(palette), [sample], signal);
  const reduced = await unfake(
    command,
    raw,
    { factor, palette: actionPalette, maxOutputBytes: 16 * 1024 * 1024 },
    signal,
  );
  await save("unfake.png", reduced);
  const image = readRgbaPng(reduced);
  if (!image || image.width !== width || image.height !== height || !cleanIdleAlpha(image))
    throw new IdleAnimationError("UNFAKE_FAILED");
  const gap = bottomGap(image);
  const final = groundedFrame(image, gap);
  await mkdir(join(dir, "result"));
  await save("result/frame-01.png", final);
  await save(
    "result/manifest.json",
    jsonBytes({
      version: 1,
      type,
      width,
      height,
      timing,
      frameFiles: ["frame-01.png"],
      sourceSha256: checksum(raw),
      frameSha256: checksum(final),
      gap,
    }),
  );
  const page = join(mod, ".preview", name + ".modpage.html");
  const label = timing.actionKey ? escapeHtml(timing.actionKey) : type === "pose" ? "自定义姿势" : combatLabels[type];
  const card = (label: string, bytes: Buffer) =>
    `<figure><figcaption>${label}</figcaption><img alt="${label}" src="data:image/png;base64,${bytes.toString("base64")}"></figure>`;
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${label} · 单帧候选</title><style>body{background:#101922;color:#e6eff3;font:16px system-ui;margin:4%}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:16px}figure{margin:0}img{display:block;width:100%;background:#475969;image-rendering:pixelated;border-bottom:2px solid #8dc7bd;margin-top:10px}</style>
<h1>${label} · 单帧候选</h1><p>${width} × ${height} px　·　${timing.durationsMs[0]} ms　·　向下平移 ${gap} px</p>
<main>${card("已确认起始帧", game)}${card("Unfake 成图", reduced)}${card("贴底候选", final)}</main></html>`;
  await writeFile(page, html, { flag: "wx", signal });
  const framePath = relative("result/frame-01.png");
  return {
    ok: true as const,
    job: trace.job,
    pagePath: portablePath(workspace, page),
    framePaths: [framePath],
    timing,
    manifestPath: relative("result/manifest.json"),
    rawPath: relative("raw.png"),
    centeredPath: relative("centered.png"),
    unfakePath: relative("unfake.png"),
  };
}
const actions = [
  "近战攻击动作，角色向右挥动武器，身体略微前倾，双腿分开支撑，表现挥击瞬间。",
  "射击动作，角色双手持枪向右瞄准，手臂伸直，表现射击瞬间。",
  "施法动作，角色向右伸出双手，掌心朝前，表现施放魔法的瞬间。",
  "投掷动作，角色向右投掷物品，身体前倾，手臂向前甩出，后腿抬起。",
  "徒手攻击动作，角色握拳向右出拳，身体略微前倾，另一只手自然收回。",
  "倒地动作，角色双膝跪地，身体向右前方俯倒，低头，双手撑地。",
];
const common = `基于图1中的同一个角色，只改变动作姿势。

角色必须面向画面右侧。
保持原角色的外观、服装、配色、头身比例和像素风格。
保持原图的镜头距离、人物比例、像素颗粒大小和画布尺寸。
以图1中人物的头部大小为基准，严格保持头部大小、肩宽、躯干长度和四肢长度。姿势改变导致人物占用画面空间变小时，保留自然产生的留白，不要放大人物来填充画面。
人物躯干的中心要保持在画面的垂直中轴线上。手臂、武器或特效向一侧延伸时，不要为了平衡构图而左右移动人物。
保持人物的水平中心和脚底基线位置。
不要放大或缩小角色，不要移动镜头，不要改变构图。

完整保留角色及随身物件。
背景完全透明，不要地面、阴影、文字、UI、边框或额外角色。
只绘制一个动作瞬间。`;
function posePrompt(type: SinglePose, words: string) {
  if (type === "pose") return [words, common].join("\n\n");
  return [words, actions[combatActions.indexOf(type)], common].join("\n\n");
}
