// Career, trait and exploration cards share nested native checks and effects.
const growthTypes = new Map(eventCatalog.nativeTypes.map(t => [t.id, t]));
const growthTargetChecks = eventCatalog.nativeTypes.filter(t => t.id.startsWith("ChooseRole_")).map(t => t.id);
const growthChecks = eventCatalog.nativeTypes.filter(t => !t.k && !growthTargetChecks.includes(t.id)).map(t => t.id);

function growthEventRow(row, path, title, key) {
  const condition = (raw, p) => node("cond", raw, p);
  const effect = (raw, p) => node("action", raw, p);
  function lists(n, layout) {
    nativeEventLists(n, layout, condition, effect);
    if (n.addCheck) {
      const target = layout.checks === "TargetChecks";
      n.addCheck.title = target ? "可以选谁作为目标" : "判断条件";
      n.addCheck.only = target ? growthTargetChecks : growthChecks;
    }
    return n;
  }
  function results(n, field, initiative) {
    const raw = n.raw[field] || {};
    const legacy = field === "ResultFuncs";
    const routes = legacy
      ? {1:"大成功",2:"成功",3:"大失败",4:"失败",5:"困难成功",6:"极难成功"}
      : {
          ...(raw.IgnoreGreatResult ? { GreatSuccessOpts: "大成功" } : {}),
          ...(initiative ? { DiffSuccessOpts: "困难成功" } : {}),
          SuccessOpts: "成功", FailOpts: "失败",
          ...(raw.IgnoreGreatResult ? { GreatFailOpts: "大失败" } : {}),
        };
    n.branches = lists({ raw, path: n.path + "." + field }, {branches:routes}).branches;
    if (!n.raw[field]) for (const b of n.branches)
      b.addEffect.attach = () => { n.raw[field] = raw; };
  }
  function node(kind, raw, p) {
    const type = gameTypeName(raw?.__type), spec = growthTypes.get(type);
    const n = { kind, path:p, raw, label:spec?.name || (kind === "cond" ? "其他条件" : "其他效果"),
      detail:spec?.hint || "保留文件里的原有内容。",
      spec:eventCatalog.structs[type]?.length ? spec : undefined };
    switch (type) {
      case "MOD.TraitEvent.TraitToGameOption":
      case "Initiative_ConvertToGameOption":
        n.scenario = "steps"; break;
      case "Initiative_ConvertToGameBranchCheck":
        n.scenario = "check"; n.removeWithCheck = true; break;
      case "MOD.Career_CheckListCheck":
      case "MOD.Career_CheckOption":
        n.detail = raw.SatisfyAny ? "满足任意一项即可" : "需要满足全部条件";
        if (kind === "cond") return lists(n,{checks:"Checks"});
        // Both career and trait branches use the same native arrays.
      case "MOD.TraitEvent.CheckOption":
        return lists(n,{checks:"Checks",branches:{SuccessOpts:"满足时",FailOpts:"不满足时"}});
      case "CheckInitiativeOption":
        return lists(n,{checks:"Checks",branches:{SucOpts:"满足时",FailOpts:"不满足时"}});
      case "CheckSelectInitiativeOption":
        if (!raw.IsOnlyHero) lists(n,{checks:"TargetChecks"});
        results(n,"ResultData",true); break;
      case "MOD.TraitEvent.DiceResultCheckOption":
        results(n,raw.ConfigResultFuncs || !raw.ResultFuncs ? "ConfigResultFuncs" : "ResultFuncs",false);
        break;
      case "MOD.TraitEvent.GrowUpOption":
        return lists(n,{branches:{SuccessOptions:"成长成功",FailureOptions:"成长失败"}});
      case "MOD.TraitEvent.RoleAttrResultOption": return lists(n,{steps:"Funcs"});
      case "MOD.TraitEvent.BuffTriggerCheckOption": return lists(n,{steps:"Effects"});
      case "MOD.TraitEvent.AddConceptTraitOverrideEffectOption": {
        const data = raw.OverrideData || {}, base = p + ".OverrideData";
        const edge = lists({raw:data,path:base},{steps:"Inherent"});
        if (!raw.OverrideData) edge.addEffect.attach = () => { raw.OverrideData = data; };
        n.children = edge.children;
        n.addEffect = edge.addEffect;
        break;
      }
    }
    return n;
  }
  const root = path + "." + key;
  const nodeRoot = lists({kind:"root",raw:row,path,label:title},
    key === "DisplayChecks" || key === "Checks" ? {checks:key} : {steps:key});
  nodeRoot.path = root;
  nodeRoot.raw = row[key];
  return { root, title, node:nodeRoot };
}

function growthInsert(slot, value) {
  slot.attach?.();
  const type = gameTypeName(value.__type);
  const children = {
    "MOD.Career_CheckListCheck": ["Checks"],
    "MOD.Career_CheckOption": ["Checks","SuccessOpts","FailOpts"],
    "MOD.TraitEvent.CheckOption": ["Checks","SuccessOpts","FailOpts"],
    "MOD.TraitEvent.GrowUpOption": ["SuccessOptions","FailureOptions"],
    "MOD.TraitEvent.RoleAttrResultOption": ["Funcs"],
    "MOD.TraitEvent.BuffTriggerCheckOption": ["Effects"],
    "MOD.TraitEvent.TraitToGameOption": ["Opts"],
    Initiative_ConvertToGameOption:["Opts"],
    CheckInitiativeOption:["Checks","SucOpts","FailOpts"],
    CheckSelectInitiativeOption:["TargetChecks"],
  };
  for (const k of children[type] || []) value[k] ??= [];
  if (type === "CheckSelectInitiativeOption") value.Data ??= emptyCheckSelection();
  if (type === "CheckSelectInitiativeOption" || type === "MOD.TraitEvent.DiceResultCheckOption") {
    const field = type === "CheckSelectInitiativeOption" ? "ResultData" : "ConfigResultFuncs";
    const data = value[field] ??= {IgnoreGreatResult:false};
    for (const k of ["SuccessOpts","FailOpts","GreatSuccessOpts","GreatFailOpts"]) data[k] ??= [];
    if (field === "ResultData") data.DiffSuccessOpts ??= [];
  }
  (slot.owner[slot.key] ??= []).push(value);
}

const growthList = path => path === "DisplayChecks" || path === "Opts" ||
  /^FocusSkill(CheckData\d+\.CheckData\.Checks|EffectData\d+\.(BaseOpts|AdvanceOpts))$/.test(path) ||
  path.endsWith(".Inherent") || path.endsWith(".Triggers[].Options");

function growthEventField({path, parent, r, optionList, listOptions}) {
  if (path.endsWith(".Triggers[].TriggerType")) {
    const selected = parent.TriggerType || parent.RoleTriggerType || parent.TimeTriggerType || 0;
    const opts = listOptions(r.lookup, parent, path);
    if (!opts.some(([v]) => v === selected)) opts.unshift([selected,"保留原来的触发时机"]);
    const action = actions.push(el => {
      Object.assign(parent, traitTriggerFields(Number(el.value)));
      sync();
    });
    return '<div class="field"><span><strong>触发时机</strong><small>' + esc(r.help) +
      '</small></span><select aria-label="触发时机" data-field="' + action + '">' +
      optionList(opts, selected) + '</select></div>';
  }
  if (growthList(path)) return "";
}

const mountGrowthSheet = sheetPanel.mount;
sheetPanel.mount = () => {
  mountGrowthSheet();
  if (!main.querySelector("nav.jump")) return;
  const data = doc.Data.value;
  for (const parent of main.querySelectorAll("[data-path]")) {
    const path = parent.dataset.path;
    if (!growthList(path)) continue;
    const at = path.replace("[]", "[" + parent.closest(".entry")?.dataset.index + "]");
    const keys = at.split(/[.\[\]]/).filter(Boolean), key = keys.pop();
    const owner = keys.reduce((o,k)=>o[k],data);
    const field = sheetBook.field(path), root = "Data.value." + at;
    const details = document.createElement("details"), header = document.createElement("summary");
    details.className = "module-event";
    details.dataset.eventRoot = root;
    header.textContent = field.name;
    const host = document.createElement("div");
    details.append(header,host);
    parent.append(details);
    const focus = project?.eventFocus?.path;
    const target = focus === root || focus?.startsWith(root + "[");
    details.ontoggle = () => {
      if (!details.open || host.eventState) return;
      const readRows = () => [growthEventRow(owner,root.slice(0,-key.length-1),field.name,key)];
      mountEventCard(host,{
        name:data.Localization_Name?.InputText || data.Name?.InputText || field.name,
        path:root, focusPath:target ? focus : undefined,
        rows:readRows(), readRows, insert:growthInsert,
        edit(change) { change(); sync(); },
      });
    };
    if (target) {
      for (let el=details; el; el=el.parentElement) if (el.tagName==="DETAILS") el.open = true;
      delete project.eventFocus;
    }
  }
};
