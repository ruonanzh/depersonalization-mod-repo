import { readFileSync } from "node:fs";
import { characterArt } from "./list-character-art.mjs";
import { characterBattleData } from "./character-battle-data.ts";
import { battleFieldKeys, battleFieldValue } from "../.pi/lib/character-battle-fields.ts";

const esc = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const labels = {
  CharacterType: "角色类型", CanControlInBattle: "战斗中可操作", Strength: "力量", Dexterity: "敏捷",
  Intelligence: "智力", WillPower: "意志", Constitution: "体质", Luck: "幸运",
  HP_Extra: "生命加值", MP_Extra: "魔法加值", Dodge_Extra: "闪避加值", Speed_Extra: "速度加值",
  DB_Extra: "伤害公式覆盖", Armor: "护甲", AutoRecoverHp: "每回合生命回复", AutoRecoverMp: "每回合魔法回复",
};
const choices = {
  CharacterType: ["人类","怪物","神话生物","旧日支配者","调查员","伙伴"].map((name, i) => [String(i), name]),
  CanControlInBattle: [["true","是"],["false","否"]],
};
const computed = { HP: "生命上限", MP: "魔法上限", SV: "精神", DB: "徒手伤害", Dodge: "闪避", Speed: "速度" };
const kinds = { monster: "怪物战技", character: "角色战技", magic: "魔法" };
const sources = { game: "原版", project: "工程", unknown: "来源未核实" };

function field({ row, id }, key) {
  const value = battleFieldValue(row, key);
  if (value === undefined) return `<div>${labels[key]}<br>未配置</div>`;
  const attrs = `name="characterBattle.${id}.${key}" data-field-binding`;
  const options = choices[key];
  if (options && !options.some(([v]) => v === value)) return `<div>${labels[key]}<br>未知值 ${esc(value)}</div>`;
  const control = options
    ? `<select ${attrs}>${options.map(([v, name]) => `<option value="${v}"${v === value ? " selected" : ""}>${name}</option>`).join("")}</select>`
    : `<input ${attrs} type="${key === "DB_Extra" ? "text" : "number"}" value="${esc(value)}"${key === "DB_Extra" ? ' placeholder="留空按力量计算"' : ""}>`;
  return `<label>${labels[key]}${control}</label>`;
}

function picture(asset, title) {
  return `<figure>${asset?.previewFile
    ? `<img alt="${title}" src="data:image/png;base64,${readFileSync(asset.previewFile).toString("base64")}">`
    : "<small>暂无预览</small>"}<figcaption>${title}</figcaption></figure>`;
}

function skill(item) {
  const kind = item.throwItem ? "投掷道具" : item.item ? "使用道具" : kinds[item.kind] ?? "行动";
  return `<span>${kind} · ${esc(item.id)}</span>
    <strong>${esc(item.name || item.label || "名称未核实")}</strong><small>${sources[item.source] ?? "来源未核实"}</small>`;
}

function group(data, title) {
  const mode = data.random ? "随机选择" : data.fixed ? "固定顺序" : "优先级";
  return `<article><h3>${esc(title)}</h3><small>${mode} · ${data.reserve ? "选取后保留" : "选取后移出本轮行动池"}</small>
    ${data.actions.length ? `<ol>${data.actions.map(a =>
      `<li>${skill(a)}<small>优先级 ${esc(a.priority)}${data.fixed || data.random ? "（当前模式不使用）" : ""}</small></li>`
    ).join("")}</ol>` : "<p>行动列表为空</p>"}</article>`;
}

const css = `
main.cb-page {color:#203938;background:#f7f5ec;max-width:1024px;margin:auto;padding:clamp(14px,3vw,32px);font:15px/1.65 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.cb-page * {box-sizing:border-box;min-width:0}
.cb-page a {color:#155f55;text-underline-offset:4px}
.cb-page nav,.cb-page header {display:flex;align-items:center;flex-wrap:wrap;gap:12px}
.cb-page nav {justify-content:space-between}
.cb-page header {margin:18px 0;background:#183d39;color:#fdfbee;padding:20px;border-radius:8px}
.cb-page header div {flex:auto}
.cb-page header small {color:#e8cf9a;letter-spacing:2px}
.cb-page figure {margin:0;text-align:center;width:100px;font-size:13px}
.cb-page figure img,.cb-page figure small {display:block;width:100%;height:96px;object-fit:contain;background:#e3e8da;color:#425954;border-radius:5px;line-height:96px;image-rendering:pixelated}
.cb-page h1,.cb-page h2,.cb-page h3 {font-family:Georgia,"Songti SC",SimSun,serif;margin:0}
.cb-page h1 {font-size:32px;color:#fffaf0}
.cb-page h2 {font-size:21px;color:#183d39;margin:22px 0 10px;border-bottom:1px solid #b9cabb;padding-bottom:6px}
.cb-page section,.cb-page aside {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px}
.cb-page aside {grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));margin:16px 0}
.cb-page aside div {padding:10px 14px;background:#e4ebe1;border-left:3px solid #588579}
.cb-page b {display:block;color:#163e3a;font: bold 24px/1.45 Georgia,serif}
.cb-page input,.cb-page select {display:block;width:100%;padding:7px;margin:4px 0;color:#203938;background:#fffcf4;border:1px solid #849b8a;border-radius:5px;font:inherit}
.cb-page small,.cb-page p {font-size:13px;color:#465d57}
.cb-page article {margin-top:10px;padding:16px;border-radius:6px;background:#fffdf7;border:1px solid #d7dbc9}
.cb-page ol,.cb-page ul {margin:8px 0 0;padding-left:24px}
.cb-page li {padding:8px 0;border-top:1px solid #d7dbc9}
.cb-page li>* {display:inline-block;max-width:100%;margin-right:14px}
.cb-page li span {color:#825023;font-size:13px}
`;

export async function characterBattlePage(record, game, { entry = "index.modpage.html", rolePage } = {}) {
  for (const link of rolePage === undefined ? [entry] : [entry, rolePage]) {
    if (!/^[^/\\:?#%\x00-\x1f]+\.modpage\.html$/.test(link)) throw new Error("PAGE_PATH_INVALID");
  }
  const data = await characterBattleData(record, game);
  const { id, name, base, skills, ai } = data;
  const art = await characterArt(record, game);
  const filename = `character-battle-${id}.modpage.html`;
  if (entry === filename || rolePage === filename) throw new Error("PAGE_PATH_INVALID");
  function fields(...keys) {
    return `<section>${keys.filter(key => battleFieldKeys.includes(key)).map(key => field(data, key)).join("")}</section>`;
  }
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(name)} · 战斗能力</title><style>${css}</style></head>
<body><main class="cb-page" data-role-id="${id}">
<nav><a href="${esc(encodeURIComponent(entry))}">← 返回人物资料</a>${rolePage ? `<a href="${esc(encodeURIComponent(rolePage))}">查看角色外观 →</a>` : ""}</nav>
<header><div><small>战斗能力　/　编号 ${id}</small><h1>${esc(name || "未命名角色")}</h1></div>
${picture(art.portrait,"头像")}${picture(art.model,"场内形象")}</header>
${fields("CharacterType","CanControlInBattle")}
<h2>基础属性</h2>${fields("Strength","Dexterity","Intelligence","WillPower","Constitution","Luck")}
<h2>战斗属性</h2>
<aside>${Object.entries(computed).map(([key,label]) => `<div>${label}<b>${esc(base[key] ?? "—")}</b></div>`).join("")}</aside>
<p>以上为生成页面时的基础估算，生命和魔法按默认系数 0.2 计算，未计入战斗中的临时修正。保存后可请助手更新页面。</p>
${fields("HP_Extra","MP_Extra","Dodge_Extra","Speed_Extra","DB_Extra","Armor","AutoRecoverHp","AutoRecoverMp")}
<h2>战技与魔法 · 只读</h2>
<p>仅列出角色配置中指定的技能。角色类型还会影响游戏自动提供的战技。</p>
${skills.length ? `<ul>${skills.map(item=>`<li>${skill(item)}</li>`).join("")}</ul>` : "<p>未单独指定技能</p>"}
<h2>战斗 AI · 只读</h2>
${ai ? group(ai.common,"常规行动") + ai.strategies.map(s=>group(s,`特殊策略 · ${s.key}`)).join("") : "<p>未配置战斗 AI，使用默认徒手攻击。</p>"}
</main></body></html>`;
  return { filename, html };
}
