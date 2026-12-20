import { readFileSync } from "node:fs";
import { characterArt } from "./list-character-art.mjs";
import { targetPreference } from "./battle-target-preference.ts";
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

const description = item => esc(item.description || "暂无说明");
const battleKey = item => item.kind + ":" + item.id;

function icon(item, field) {
  return `<div class="cb-icon">
    <img alt="招式图标"${field ? ` data-battle-icon-for="${field}"` : ""}${item.icon ? ` src="${esc(item.icon)}"` : " hidden"}>
    <span${field ? ` data-battle-empty-for="${field}"` : ""}${item.icon ? " hidden" : ""}>暂无图</span>
  </div>`;
}

function skill(item) {
  const kind = item.throwItem ? "投掷道具" : item.item ? "使用道具" : kinds[item.kind] ?? "行动";
  return `<span>${kind} · ${esc(item.id)}</span>
    <strong>${esc(item.name || item.label || "名称未核实")}</strong><small>${sources[item.source] ?? "来源未核实"}</small>`;
}

function target(item, field) {
  if (item.item || item.throwItem) return "";
  return `<div class="cb-target">技能目标 · <strong${field ? ` data-battle-target-for="${field}"` : ""}>${esc(item.targetLabel || "未核实")}</strong></div>`;
}

const basicPreferences = [0,1,2,3,4].map(Type=>[String(Type),targetPreference({ Type })]);

function preference(action, id, slot, field) {
  const original = esc(action.preference || "未配置");
  const status = action.preferenceApplicable === false ? "不适用 · 原配置 " :
    action.preferenceApplicable === true || action.item || action.throwItem ? "" : "适用范围未核实 · 原配置 ";
  const editable = slot && Number.isInteger(action.prefer) && basicPreferences[action.prefer];
  const attr = field ? ` data-battle-prefer-for="${field}"` : "";
  const control = editable ? `<fieldset${status ? " hidden disabled" : ""}>${select(id,slot+"preference","目标偏好",String(action.prefer),basicPreferences)}</fieldset>` : "";
  return target(action,field) + `<div class="cb-prefer"${attr}>${control}<div${editable && !status ? " hidden" : ""}>${editable ? "偏好 · " : "目标偏好 · "}<span>${status}</span><strong>${original}</strong></div></div>`;
}

function references(refs) {
  const scope = {character:"指定本角色", all:"全场统一设置", dynamic:"目标待核实"};
  const rows = refs.map(ref => {
    const check = ref.action === "check";
    return `<div class="cb-ref">
      <div><span class="${check ? "cb-check" : "cb-switch"}">${check ? "检查策略" : "切换策略"}</span>
        <small>${scope[ref.target] ?? "目标待核实"} · ${sources[ref.source]}</small></div>
      <div>${esc(ref.file)}<code>${esc(ref.path)}</code></div></div>`;
  });
  return `<div class="cb-refs"><strong>阶段切换引用</strong>
    ${refs.some(ref => ref.action === "switch") ? "" : "<p>已查配置中未找到切换引用。</p>"}
    ${rows.length ? "<p>检查只读取策略。切换能否生效还取决于战斗中的触发条件和目标。</p>" : ""}
    ${rows.join("")}</div>`;
}

function group(data, title, special = false) {
  const mode = data.random ? "随机选择" : data.fixed ? "固定顺序" : "优先级";
  return `<article><h3>${esc(title)}</h3><small>${mode} · ${data.reserve ? "选取后保留" : "选取后移出本轮行动池"}</small>
    ${data.actions.length ? `<ol>${data.actions.map(a =>
      `<li><div class="cb-with-icon">${icon(a)}<div>${skill(a)}<small>${a.hasPriority ? "优先级 " + esc(a.priority) : "未配置优先级"}${data.fixed || data.random ? "（当前模式不使用）" : ""}</small>${preference(a)}</div></div></li>`
    ).join("")}</ol>` : "<p>行动列表为空</p>"}${special ? references(data.references ?? []) : ""}</article>`;
}

function select(id, slot, title, current, options) {
  return `<label>${title}<select name="characterBattle.${id}.${slot}" data-field-binding>${options.map(([value,name,ref]) =>
    `<option value="${esc(value)}"${value === current ? " selected" : ""}${ref ? ` data-battle-ref="${esc(ref)}"` : ""}>${esc(name)}</option>`).join("")}</select></label>`;
}

function skillSlot(data, item) {
  const list = data.skillOptions[item.kind];
  const label = kinds[item.kind] + " · " + (item.index + 1);
  if (item.locked || !list.some(s=>s.id === item.id))
    return `<article><div class="cb-with-icon">${icon(item)}<div>${skill(item)}<br><small>${item.locked ? "AI 正在使用" : "当前记录无法核实"}</small></div></div>${target(item)}<p>${description(item)}</p></article>`;
  const options = list.map(s=>[String(s.id), `${s.name || "未命名"} · ${s.id} · ${sources[s.source]}`,battleKey(s)]);
  const slot = "skills."+item.kind+"."+item.index;
  const field = "characterBattle."+data.id+"."+slot;
  return `<article><div class="cb-with-icon">${icon(item,field)}${select(data.id,slot,label,String(item.id),options)}</div>${target(item,field)}<p data-battle-description-for="${field}">${description(item)}</p></article>`;
}

function commonActions({id, ai, aiOptions}) {
  const pool = ai.common;
  if (!pool.actions.length) return group(pool, "常规行动");
  const mode = pool.random ? "random" : pool.fixed ? "fixed" : "priority";
  const choices = [...new Map(aiOptions.map(s => [s.kind + ":" + s.id, kinds[s.kind]+" · "+s.name+" · "+s.id]))];
  return `<article><h3>常规行动</h3><section>
    ${select(id,"ai.mode","行动模式",mode,[["priority","优先级"],["fixed","固定顺序"],["random","随机选择"]])}
    ${select(id,"ai.reserve","选取后保留",String(pool.reserve),[["false","否，移出本轮行动池"],["true","是，可再次选取"]])}
    </section><p><strong data-battle-priority-for="characterBattle.${id}.ai.mode">${mode === "priority" ? "优先级生效" : "当前模式不使用优先级"}</strong> · 按优先级选招时，数值越大越优先。</p>
    <ol>${pool.actions.map(a=>{
      if (a.item || a.throwItem) return `<li>${skill(a)} · 只读${preference(a)}</li>`;
      const slot = "ai."+a.index+".", value = a.kind+":"+a.id;
      const options = choices.some(([v])=>v===value) ? choices : [[value,kinds[a.kind]+" · "+(a.name || a.label || "名称未核实")+" · "+a.id], ...choices];
      const pick = choices.length ? select(id,slot+"skill","招式",value,options.map(([v,n])=>[v,n,v])) : skill(a);
      const priority = a.hasPriority ? `<label>优先级<input type="number" step="1" name="characterBattle.${id}.${slot}priority" data-field-binding value="${a.priority}"></label>` : "<small>未配置优先级</small>";
      return `<li><div class="cb-with-icon">${icon(a,choices.length ? "characterBattle."+id+"."+slot+"skill" : "")}<div><section>${pick}${priority}</section>${preference(a,id,slot,choices.length ? "characterBattle."+id+"."+slot+"skill" : "")}</div></div></li>`;
    }).join("")}</ol></article>`;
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
.cb-page .cb-skills {grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))}
.cb-page .cb-skills p {white-space:pre-line;margin:10px 0 0}
.cb-page .cb-with-icon {display:grid;grid-template-columns:48px minmax(0,1fr);gap:12px;align-items:center}
.cb-page .cb-icon {width:48px;height:48px;border-radius:6px;background:#243b3c;display:grid;place-items:center}
.cb-page .cb-icon img {width:44px;height:44px;object-fit:contain;image-rendering:pixelated}
.cb-page .cb-icon span {font-size:12px;color:#f2ede2}
.cb-page [hidden] {display:none}
.cb-page li section {grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
.cb-page li>span,.cb-page strong {margin-right:14px}
.cb-page article section {margin-top:8px}
.cb-page li span {color:#825023;font-size:13px}
.cb-page .cb-prefer {margin:5px 0;font-size:14px}
.cb-page .cb-target {font-size:14px;margin-top:8px;color:#345952}
.cb-page .cb-prefer fieldset {padding:0;border:0;margin:0;min-width:0}
.cb-page .cb-refs {margin-top:14px;padding:14px;background:#f0f3ea;border-radius:6px}
.cb-page .cb-refs p {margin:5px 0}
.cb-page .cb-ref {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:6px 12px;padding:10px 0;border-top:1px solid #c9d4c9;font-size:14px}
.cb-page .cb-ref span {display:inline-block;padding:2px 8px;border-radius:4px;font-size:13px;margin-right:6px}
.cb-page .cb-switch {background:#215a4e;color:white}
.cb-page .cb-check {background:#f6e3c4;color:#673b12}
.cb-page .cb-ref code {display:block;font-size:12px;color:#465d57;white-space:normal}
`;

export function renderBattleSections(data) {
  const { skills, ai, aiOptions, skillOptions } = data;
  const catalog = new Map();
  function include(items) {
    for (const item of items) catalog.set(battleKey(item), item);
  }
  for (const kind of new Set(skills.filter(s=>!s.locked).map(s=>s.kind))) include(skillOptions[kind]);
  if (ai) {
    include(ai.common.actions.filter(a=>!a.item && !a.throwItem));
    include(aiOptions);
  }
  const bank = [...catalog].map(([key,item]) =>
    `<span hidden data-battle-key="${esc(key)}" data-battle-target="${esc(item.targetLabel || "未核实")}" data-battle-applicable="${item.preferenceApplicable ?? ""}" data-battle-description="${description(item)}"${item.icon ? ` data-battle-icon="${esc(item.icon)}"` : ""}></span>`
  ).join("");
  return `${bank}
<h2>战技与魔法</h2>
<p>仅列出角色配置中指定的技能。角色类型还会影响游戏自动提供的战技。</p>
<p>AI 正在使用的技能请让助手一起调整，或先更换引用它的行动，保存后请助手更新页面。增删、重排和修改特殊策略也可告诉助手。</p>
${skills.length ? `<section class="cb-skills">${skills.map(item=>skillSlot(data,item)).join("")}</section>` : "<p>未单独指定技能</p>"}
<h2>战斗 AI</h2>
${ai ? commonActions(data) + ai.strategies.map(s=>group(s,`特殊策略 · ${s.key} · 只读`,true)).join("") : "<p>未配置战斗 AI，使用默认徒手攻击。</p>"}`;
}

export async function characterBattlePage(record, game, { entry = "index.modpage.html", rolePage } = {}) {
  for (const link of rolePage === undefined ? [entry] : [entry, rolePage]) {
    if (!/^[^/\\:?#%\x00-\x1f]+\.modpage\.html$/.test(link)) throw new Error("PAGE_PATH_INVALID");
  }
  const data = await characterBattleData(record, game);
  const { id, name, base } = data;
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
${renderBattleSections(data)}
</main></body></html>`;
  return { filename, html };
}
