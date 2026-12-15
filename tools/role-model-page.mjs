import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { modelKey, roomModel, visitRoomNpcs } from "../.pi/lib/role-model.ts";
import { tableFiles } from "./shipped-configs.ts";
import { characterArt } from "./list-character-art.mjs";

const esc = text => String(text ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const image = asset => asset?.previewFile ? "data:image/png;base64," + readFileSync(asset.previewFile).toString("base64") : "";
const source = asset => asset.source === "project" ? "工程" : "游戏";
const img = (asset, alt, attrs = "") => `<img alt="${alt}" ${attrs} ${asset?.previewFile ? `src="${image(asset)}"` : "hidden"}>`;
const read = file => parseEs3(readFileSync(file, "utf8"));

function usage(config) {
  const users = tableFiles(join(config, "Game/Charator")).map(file => {
    const row = read(file)?.Data?.value;
    return { id: row.CharacterId, name: row.CharacterName?.InputText || String(row.CharacterId), model: modelKey(row) };
  });
  const rooms = [];
  const modules = join(config, "GameModules");
  for (const folder of existsSync(modules) ? readdirSync(modules, { withFileTypes: true }) : []) {
    if (!folder.isDirectory()) continue;
    for (const file of tableFiles(join(modules, folder.name, "Room"))) {
      visitRoomNpcs(read(file)?.Design?.value, row => {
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
.rm-page .rm-box {min-width:0;padding:18px;border:1px solid #d2d6c8;background:#fffdf7;border-radius:6px}
.rm-page .rm-frame {display:grid;place-items:center;height:162px;border-radius:4px;background:#e7ece4;margin-bottom:12px}
.rm-page img,.rm-card img {object-fit:contain;image-rendering:pixelated}
.rm-page .rm-frame img {height:132px;width:100%;max-width:185px}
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
  const row = read(record)?.Data?.value;
  const config = resolve(dirname(record), "../..");
  const privateKey = "NPC_" + row?.CharacterId;
  const privateModels = tableFiles(join(config, "Game/RoleModel"))
    .map(file => read(file)?.Data?.value?.ModelName)
    .filter(key => key === privateKey || (typeof key === "string" && key.startsWith(privateKey + "_") &&
      /^(?:[2-9]|[1-9]\d+)$/.test(key.slice(privateKey.length + 1))));
  const copies = privateModels.includes(privateKey);
  const art = await characterArt(record, game, undefined, portraits, [...models, ...privateModels]);
  if (art.kind !== "npc") throw new Error("INVALID_NPC_RECORD");
  const id = art.id, field = `npc.${id}.model`, current = art.model.key || "";
  const filename = `role-model-${id}.modpage.html`;
  if (entry === filename) throw new Error("PAGE_PATH_INVALID");
  const { users, rooms } = usage(config);
  const options = art.modelOptions;
  // The card and its linked page share one snapshot of the project's appearance choices.
  const revision = createHash("sha256").update(JSON.stringify([id, current,
    options.map(o => [o.model.key, o.portrait.key])])).digest("hex").slice(0, 16);
  const choices = art.portraitOptions.map(p => `<option value="${esc(p.key)}" data-asset-preview="${image(p)}">${esc(p.key)}（${source(p)}）</option>`).join("");
  const currentKnown = options.some(o => o.model.key === current);
  const different = rooms.filter(r => r.id === id && r.ref !== "" && r.ref !== current);
  const card = `<style>${cardStyles}</style><div class="rm-card" data-role-card="${field}" data-role-revision="${revision}">
    <div class="rm-pair"><div><div class="rm-thumb">${img(art.portrait, "默认头像", "data-role-head")}<span>暂无头像</span></div>默认头像</div>
    <div><div class="rm-thumb">${img(art.model, "场内形象", `data-asset-field="${field}"`)}<span>暂无预览</span></div>场内形象</div></div>
    <label>角色外观 <select name="${field}" data-field-binding>
    ${currentKnown ? "" : `<option selected disabled value="${esc(current)}">${esc(current || "未配置")}</option>`}
    ${options.map(o => `<option value="${esc(o.model.key)}" data-asset-preview="${image(o.model)}" data-role-portrait="${esc(o.field)}" data-head-preview="${image(o.portrait)}" ${o.model.key === current ? "selected" : ""}>${esc(o.model.key)}（${source(o.model)}）</option>`).join("")}
    ${copies ? "" : `<option value="${privateKey}" hidden disabled data-role-private>${privateKey}（独立外观）</option>`}
    </select></label>
    <template data-role-icons>${choices}</template>
    <div class="rm-links"><a href="${filename}">编辑角色外观 →</a>
    ${copies ? "" : `<button type="button" data-role-copy disabled>为当前人物创建独立外观</button>`}</div>
    ${different.length ? `<p>另有场内设置，保留原样 · ${different.map(r => esc(r.label)).join("、")}</p>` : ""}
  </div>`;

  function panel(o) {
    const { model, portrait, expressions, speaker } = o;
    const writable = model.source === "project";
    const people = users.filter(u => u.model === model.key).map(u => u.name);
    const uses = rooms.filter(r => r.model === model.key).map(r => r.label);
    const all = [portrait, ...art.portraitOptions.filter(p => p.key !== portrait.key)].filter(p => p.key);
    const picker = `<select data-role-picker aria-label="默认头像" name="${esc(o.field)}" data-field-binding>
      <option value="" data-asset-preview=""${portrait.key ? "" : " selected"}>未配置</option>
      ${all.map(p => `<option value="${esc(p.key)}" data-asset-preview="${image(p)}"${p.key === portrait.key ? " selected" : ""}>${esc(p.key)}（${source(p)}）</option>`).join("")}</select>`;
    return `<section data-role-view="${esc(model.key)}" ${model.key === current ? "" : "hidden"}>
      <header><small>角色外观　/　<span data-role-origin>${writable ? "工程" : "游戏 · 只读"}</span></small>
      <h1 data-role-name>${esc(art.name)}</h1><code data-role-code>${esc(model.key)}</code></header>
      <p>使用人物　<span data-role-users>${esc(people.join("、") || "暂无")}</span></p>
      <p><small>房间实例　<span data-role-rooms>${esc(uses.join("、") || "暂无")}</span></small></p>
      <p class="rm-note" data-role-warning ${people.length < 2 || !writable ? "hidden" : ""}>此外观由多人共用。保存头像时会自动为当前人物创建独立外观，其他人保持不变。</p>
      ${writable ? "" : '<p class="rm-note" data-role-readonly>保存头像时会自动为当前人物创建独立外观，保留原来的场内形象。</p>'}
      <div class="rm-grid"><section class="rm-box"><h2>默认头像</h2>
        <div class="rm-frame">${img(portrait,"人物头像",`data-asset-field="${esc(o.field)}"`)}<span>${portrait.key ? "暂无预览" : "未配置"}</span></div>
        ${writable ? picker : `<template data-role-readonly-picker>${picker}</template>`}
      </section><section class="rm-box"><h2>场内形象</h2>
        <div class="rm-frame">${img(model,"场内形象")}<span>暂无预览</span></div>
        <p>语音　${esc(speaker || "未配置")}</p><small>待机首帧　${esc(model.idleFrame || "未配置")}</small>
      </section></div><section class="rm-box"><h2>表情头像</h2>
        ${expressions.map(e=>`<div class="rm-expression">${img(e.image,"表情头像")}<small>表情 ${esc(e.type)} · ${esc(e.image.key)}</small></div>`).join("") || "暂无其他表情"}
      </section></section>`;
  }
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(art.name)} · 角色外观</title><style>${styles}</style></head>
    <body><main class="rm-page" data-role-id="${id}" data-role-revision="${revision}" data-role-copy-field="roleModel.${privateKey}.portrait" data-role-current="${esc(current)}" data-role-usage="${esc(JSON.stringify({ users, rooms }))}">
    <a href="${esc(encodeURIComponent(entry))}">← 返回人物资料</a>
    ${options.map(panel).join("")}<p data-role-missing ${currentKnown ? "hidden" : ""}>无法读取当前外观。请返回人物资料，选择已有外观并保存。</p>
    </main></body></html>`;
  return { card, filename, html };
}
