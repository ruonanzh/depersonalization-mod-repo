import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { object } from "../.pi/lib/room-design.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { isPrivateRoleModel, modelKey, roomModel, visitRoomNpcs } from "../.pi/lib/role-model.ts";
import { tableFiles } from "./shipped-configs.ts";
import { readRgbaPng, writeRgbaApng } from "../.pi/lib/mod-asset-image.ts";
import { animationDefaults, combatActions, combatLabels, videoActions } from "../.pi/lib/movement-defaults.ts";
import { characterArt } from "./list-character-art.mjs";

const esc = text => String(text ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const image = asset => asset?.previewFile ? "data:image/png;base64," + readFileSync(asset.previewFile).toString("base64") : "";
const source = asset => asset.source === "project" ? "工程" : "游戏";
const img = (asset, alt, attrs = "") => `<img alt="${alt}" ${attrs} ${asset?.previewFile ? `src="${image(asset)}"` : "hidden"}>`;
function readValue(file, key = "Data") {
  const record = parseCompatibleEs3(readFileSync(file, "utf8"));
  return object(object(record?.[key])?.value);
}

function usage(config) {
  const users = tableFiles(join(config, "Game/Charator")).map(file => {
    const row = readValue(file);
    return { id: row.CharacterId, name: object(row.CharacterName)?.InputText || String(row.CharacterId), model: modelKey(row) };
  });
  const rooms = [];
  const modules = join(config, "GameModules");
  for (const folder of existsSync(modules) ? readdirSync(modules, { withFileTypes: true }) : []) {
    if (!folder.isDirectory()) continue;
    for (const file of tableFiles(join(modules, folder.name, "Room"))) {
      visitRoomNpcs(readValue(file, "Design"), row => {
        const ref = roomModel(row);
        const owner = users.find(user => user.id === row.RoleConfigId);
        const label = basename(file, ".txt") + " · " + (row.RoleKey || row.RoleConfigId);
        rooms.push({ label, id: row.RoleConfigId, ref, model: ref === "" ? owner?.model : ref });
      });
    }
  }
  return { users, rooms };
}

const styles = `
main.rm-page {background:#f7f4ea;color:#243b39;padding:clamp(16px,4vw,42px);max-width:960px;margin:auto;
 font:15px/1.65 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere;border-radius:6px}
.rm-page * {box-sizing:border-box}
.rm-page a,.rm-card a {color:#23685d;text-decoration:underline;text-underline-offset:4px}
.rm-page header {border-bottom:1px solid #b7c5b8;margin:18px 0;padding-bottom:14px}
.rm-page h1,.rm-page h2 {color:#163f39;font-family:Georgia,"Songti SC",SimSun,serif;margin:0}
.rm-page h1 {font-size:28px;line-height:1.4}
.rm-page h2 {font-size:19px;margin-bottom:10px}
.rm-page p {margin:8px 0}
.rm-page small,.rm-page code {color:#536964;font-size:13px}
.rm-page .rm-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:14px;margin:16px 0}
.rm-page .rm-combat {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(268px,100%),1fr));gap:12px;margin:14px 0}
.rm-page .rm-combat .rm-box {padding:12px}
.rm-page .rm-combat .rm-frame {height:210px;grid-template-columns:minmax(0,1fr)}
.rm-page .rm-combat .rm-frame img {height:192px;max-width:256px}
.rm-page .rm-combat label {display:block;margin-top:8px}
.rm-page .rm-combat textarea {width:100%;display:block}
.rm-page .rm-box {min-width:0;padding:18px;border:1px solid #d2d6c8;background:#fffdf7;border-radius:6px}
.rm-page .rm-frame {display:grid;place-items:center;height:162px;border-radius:4px;background:#e7ece4;margin-bottom:12px}
.rm-page img,.rm-card img {object-fit:contain;image-rendering:pixelated}
.rm-page .rm-frame img {height:132px;width:100%;max-width:185px}
.rm-page :is(.rm-motion,.rm-model,[data-approved-starting-frame] .rm-frame) {height:312px;grid-template-columns:minmax(0,1fr)}
.rm-page :is(.rm-motion,.rm-model,[data-approved-starting-frame] .rm-frame) img {height:288px;max-width:384px}
.rm-page select {width:100%;max-width:100%;padding:8px}
.rm-page .rm-note {padding:10px 14px;background:#f2e4ca;border-left:3px solid #b27c38}
.rm-page .rm-expression {display:inline-grid;justify-items:center;margin:0 14px 8px 0}
.rm-page .rm-expression img {width:70px;height:70px}
.rm-page [hidden],.rm-card [hidden]{display:none!important}
.rm-frame img:not([hidden])+span,.rm-thumb img:not([hidden])+span {display:none}
`;
const cardStyles = `.rm-card{padding:16px;background:#f7f4ea;color:#243b39;border:1px solid #c1cfc4;border-radius:6px;
 font:14px/1.6 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.rm-card .rm-pair {display:grid;grid-template-columns:1fr 1fr;gap:12px;text-align:center;margin:0 0 12px}
.rm-card .rm-thumb {background:#e7ece4;height:112px;display:grid;place-items:center;border-radius:4px;margin-bottom:4px}
.rm-card img {height:96px;width:100%;object-fit:contain;image-rendering:pixelated}
.rm-card select {max-width:100%;padding:6px}
.rm-card .rm-links {display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:12px}
.rm-card a {color:#23685d;text-underline-offset:4px}
.rm-card [hidden],.rm-thumb img:not([hidden])+span {display:none!important}`;

export async function roleModelPage(record, game, { entry = "index.modpage.html", models = [], portraits = [] } = {}) {
  if (!/^[^/\\:?#%\x00-\x1f]+\.modpage\.html$/.test(entry)) throw new Error("PAGE_PATH_INVALID");
  const row = readValue(record);
  const config = resolve(dirname(record), "../..");
  const privateKey = "NPC_" + row?.CharacterId;
  const privateModels = tableFiles(join(config, "Game/RoleModel"))
    .map(file => readValue(file)?.ModelName)
    .filter(key => isPrivateRoleModel(key, privateKey));
  const art = await characterArt(record, game, undefined, portraits, [...models, ...privateModels], true);
  if (art.kind !== "npc") throw new Error("INVALID_NPC_RECORD");
  const id = art.id, field = `npc.${id}.model`, current = art.model.key || "";
  const filename = `role-model-${id}.modpage.html`;
  if (entry === filename) throw new Error("PAGE_PATH_INVALID");
  const { users, rooms } = usage(config);
  const options = art.modelOptions;
  const selected = options.find(o => o.model.key === current);
  const different = rooms.filter(r => r.id === id && r.ref !== "" && r.ref !== current);
  const card = `<style>${cardStyles}</style><div class="rm-card" data-role-card="${field}">
    <div class="rm-pair"><div><div class="rm-thumb">${img(art.portrait, "默认头像", "data-role-head")}<span>暂无头像</span></div>默认头像</div>
    <div><div class="rm-thumb">${img(art.model, "场内形象", `data-asset-field="${field}"`)}<span>暂无预览</span></div>场内形象</div></div>
    <label>角色外观 <select name="${field}" data-field-binding>
    ${selected ? "" : `<option selected disabled value="${esc(current)}">${esc(current || "未配置")}</option>`}
    ${options.map(o => `<option value="${esc(o.model.key)}" data-asset-preview="${image(o.model)}" data-head-preview="${image(o.portrait)}"${o === selected ? " selected" : ""}>${esc(o.model.key)}（${source(o.model)}）</option>`).join("")}
    </select></label>
    <div class="rm-links"><a href="${filename}">编辑角色外观 →</a></div>
    ${different.length ? `<p>另有场内设置，保留原样 · ${different.map(r => esc(r.label)).join("、")}</p>` : ""}
  </div>`;

  function animationPanel(model, field, kind) {
    const combat = combatActions.includes(kind);
    const title = combat ? combatLabels[kind] : { idle: "待机", move: "通用移动", walk: "行走", run: "奔跑" }[kind];
    const target = esc(field.replace(/\.portrait$/, "." + kind));
    const { frames = [], delays = [], loop } = model.animations?.[kind] ?? {};
    const total = delays.reduce((sum, ms) => sum + ms, 0);
    const { frameCount: count, frameDuration: duration } = animationDefaults(kind);

    let preview = combat ? "暂无动作预览" : "暂无动画预览";
    try {
      const files = frames.map(f => f.previewFile && readFileSync(f.previewFile));
      const images = files.map(file => file && readRgbaPng(file));
      if (images.length && images.every(Boolean)) {
        const bytes = images.length === 1 && combat ? files[0] : writeRgbaApng(images, delays, loop);
        preview = `<img alt="当前${title}${combat ? "动作" : "动画"}" src="data:image/png;base64,${bytes.toString("base64")}">`;
      }
    } catch { /* Preserve the static frame when a legacy sequence is incomplete. */ }
    const prompt = `<label>动作描述<textarea rows="3" name="assetPrompt.${target}" data-asset-prompt-for="${target}"></textarea></label>`;
    if (combat) return `<section class="rm-box"><h2>${title}</h2>
      <div class="rm-frame">${preview}</div>
      <small>${frames.length ? frames.length + " 帧 · " + total / 1000 + " 秒" : "未配置"} · 生成单帧</small>
      ${prompt}</section>`;
    return `<section class="rm-box"><h2>${title}动画</h2>
      ${kind === "walk" || kind === "run" ? `<p>未配置${title}动画且未另行指定动作时，会使用通用移动动画。</p>` : ""}
      <div class="rm-grid"><div><div class="rm-frame${preview.startsWith("<img") ? " rm-motion" : ""}">${preview}</div>
      <small>${frames.length ? frames.length + " 帧 · " + total / 1000 + " 秒" : "未配置"}</small></div>
      <div>
      ${prompt}
      <label>帧数 <input type="number" min="2" max="256" name="frameCount.${target}" value="${count}"></label>
      <label>每帧秒数 <input type="number" min="0.001" max="65.535" step="0.001" name="frameDuration.${target}" value="${duration}"></label>
      </div></div></section>`;
  }

  function panel({ model, portrait, expressions, speaker, field }) {
    const people = users.filter(u => u.model === model.key).map(u => u.name);
    const uses = rooms.filter(r => r.model === model.key);
    const shared = people.length > 1 || uses.some(r => r.id !== id);
    return `<section>
      <header><small>角色外观　/　${source(model)}</small>
      <h1 data-role-name>${esc(art.name)}</h1><code data-role-code>${esc(model.key)}</code></header>
      <p>使用人物　<span data-role-users>${esc(people.join("、") || "暂无")}</span></p>
      <p><small>房间实例　<span data-role-rooms>${esc(uses.map(r => r.label).join("、") || "暂无")}</span></small></p>
      ${shared || model.source !== "project" ? '<p class="rm-note">保存头像时会自动为当前人物创建独立外观，保留原来的场内形象，其他人保持不变。</p>' : ""}
      <div class="rm-grid"><section class="rm-box"><h2>默认头像</h2>
        <div class="rm-frame">${img(portrait,"人物头像",`data-asset-field="${esc(field)}"`)}<span>${portrait.key ? "暂无预览" : "未配置"}</span></div>
        <select data-role-picker aria-label="默认头像" name="${esc(field)}" data-field-binding>
          <option value="" data-asset-preview=""${portrait.key ? "" : " selected"}>未配置</option>
          ${art.portraitOptions.map(p => `<option value="${esc(p.key)}" data-asset-preview="${image(p)}"${p.key === portrait.key ? " selected" : ""}>${esc(p.key)}（${source(p)}）</option>`).join("")}
        </select>
      </section><section class="rm-box"><h2>场内形象</h2>
        <div class="rm-frame rm-model">${img(model,"场内形象")}<span>暂无预览</span></div>
        <p>语音　${esc(speaker || "未配置")}</p><small>待机首帧　${esc(model.idleFrame || "未配置")}</small>
      </section></div>
      <section class="rm-box"><h2>起始帧设计</h2>
        <span data-idle-candidate>暂无已确认起始帧</span>
        <label>角色描述<textarea rows="3" name="assetPrompt.${esc(field.replace(/\.portrait$/, ".idleFrame"))}" data-asset-prompt-for="${esc(field.replace(/\.portrait$/, ".idleFrame"))}"></textarea></label>
      </section>
      <p>通用移动可供行走和奔跑共用。对应状态指定了动作时优先播放指定动作，否则优先播放已有的行走或奔跑动画。</p>
      ${videoActions.map(kind => animationPanel(model, field, kind)).join("")}
      <h2>战斗动作</h2><div class="rm-combat">${combatActions.map(kind => animationPanel(model, field, kind)).join("")}</div>
      <section class="rm-box"><h2>表情头像</h2>
        ${expressions.map(e=>`<div class="rm-expression">${img(e.image,"表情头像")}<small>表情 ${esc(e.type)} · ${esc(e.image.key)}</small></div>`).join("") || "暂无其他表情"}
      </section></section>`;
  }
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(art.name)} · 角色外观</title><style>${styles}.rm-box textarea{display:block;width:100%;box-sizing:border-box;resize:vertical}.rm-box label{display:block;margin:10px 0}.rm-box input{width:7em}</style></head>
    <body><main class="rm-page" data-role-id="${id}">
    <a href="${esc(encodeURIComponent(entry))}">← 返回人物资料</a>
    ${selected ? panel(selected) : "<p>无法读取当前外观。请返回人物资料，选择已有外观并保存。</p>"}
    </main></body></html>`;
  return { card, filename, html };
}
