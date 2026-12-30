"use strict";

const battleOutcomes = { SuccessOptions: "成功时", FailOptions: "失败时" };
const stageOutcomes = { OnGreatSuccess: "大成功", OnExtremeSuccess: "极难成功", OnDifficultSuccess: "困难成功",
  OnSuccess: "成功", OnFail: "失败", OnGreatFail: "大失败" };

function battleLayout(type, row) {
  switch (type) {
    case "BattleSkillEvent.CheckListOption":
    case "BattleSkillEvent.ReselectTargetOption": return { checks: "Checks" };
    case "BattleSkillEvent.CheckOption":
      return { checks: "Check", singleCheck: true, branches: { Opts: "条件满足时", FailOpts: "条件不满足时" } };
    case "BattleSkillEvent.BattleProbabilityCheckOption":
    case "BattleSkillEvent.BattleVisibleDiceBranchOption": return { branches: battleOutcomes };
    case "BattleSkillEvent.DiceCheckOption":
      return { branches: { SuccessOptions: "成功时", DiffSuccessOptions: "困难成功时", GreatSuccessOptions: "大成功时",
        FailOptions: "失败时", GreatFailOptions: "大失败时" } };
    case "BattleSkillEvent.CthughaEmberSkillEffect":
      return { branches: { TargetCheckSuccessOpts: "成功时", TargetCheckFailOpts: "失败时" } };
    case "BattleSkillEvent.BattleTargetSequenceOption":
      return { ordered: true, branches: { BeforeTargets: "处理目标前", PerTarget: "对每个目标执行", AfterTargets: "处理全部目标后" } };
    case "BattleSkillEvent.ListOption": return { steps: "List" };
    case "BattleSkillEvent.RandomOption": return { steps: "RandomList", random: true };
    case "BattleSkillEvent.GetRoleValueCompareResultOption": return { steps: "Opts" };
    case "BattleSkillEvent.MoveToPlannedFormationOption": return { steps: "Effects" };
    case "BattleSkillEvent.NyarlathotepAvatarSkillOption": return { steps: "SuccessOpts" };
    case "BattleSkillEvent.RepeatBattleSkillEffectByCheckOption": return { steps: "PerRoundOptions" };
    case "BattleSkillEvent.TriggerSelectItemEffect": return row.UseItemEffect ? {} : { steps: "Effects" };
    case "BattleSkillEvent.SummonFireVampireSkillOption":
      return { branches: { Opt: "召唤多只炎之精时" }, single: true, empty: null };
    case "BattleSkillEvent.BattleSkillRandom":
      return { parts: "ConfigData", type: "BattleSkillEvent.BattleSkillRandomData", name: "随机组", stepsInPart: "SkillOpts" };
    case "BattleSkillEvent.SegmentedAvoidableDamageOption":
      return { parts: "Segments", name: "伤害段", stepsInPart: "Options" };
    case "BattleSkillEvent.BatchDiceSequenceOption":
      return { parts: "Stages", type: "BattleSkillEvent.BatchDiceStageData", name: "检定阶段" };
    default: return {};
  }
}

// BatchDiceSequenceOption accepts exactly one marker per stage in this slot only.
function syncBattleCues(sequence, oldKey, newKey) {
  const pending = new Set(sequence.ResolutionMode === 2 ? sequence.Stages?.map(s => s.StageKey) : []);
  let show = sequence.Presentation?.AfterDicePresented?.EffectShow;
  if (!pending.size && !show?.EffectShows?.length) return;
  if (!show) {
    const slot = (sequence.Presentation ??= {}).AfterDicePresented ??= {};
    show = slot.EffectShow = { Duration: 0 };
  }
  const clips = show.EffectShows ??= [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (gameTypeName(clip?.__type) !== "MOD.PlayBatchDiceStageData") continue;
    if (oldKey && clip.StageKey === oldKey) clip.StageKey = newKey;
    if (!pending.delete(clip.StageKey)) clips.splice(i--, 1);
  }
  for (const StageKey of pending)
    clips.push({
      __type: newGameType("MOD.PlayBatchDiceStageData", sequence.__type),
      StageKey, DelayTime: show.Duration ?? 0,
    });
}

function battleInsert(slot, value) {
  const type = gameTypeName(value.__type);
  const layout = battleLayout(type, value);
  if (type === "BattleSkillEvent.ConvertToGameOption") value.Opts ??= [];
  for (const key of [!layout.singleCheck && layout.checks, layout.steps, layout.parts,
    ...Object.keys(layout.branches || {})])
    if (key && !layout.single) value[key] ??= [];
  if (slot.steps) value[slot.steps] ??= [];
  if (slot.key === "Stages") {
    const used = new Set(slot.owner.Stages?.map(s => s.StageKey));
    let i = 1;
    while (used.has("stage_" + i)) i++;
    if (!value.StageKey || used.has(value.StageKey)) value.StageKey = "stage_" + i;
    value.ResultRouting ??= { Mode: 0 };
  }
  slot.attach?.();
  if (slot.single) slot.owner[slot.key] = value;
  else (slot.owner[slot.key] ??= []).push(value);
  if (slot.key === "Stages" && slot.owner.ResolutionMode === 2) syncBattleCues(slot.owner);
}

function battleEventRow(row, path, title, checkKey, names = {}) {
  const condition = (raw, p) => node("cond", raw, p);
  const effect = (raw, p) => node("action", raw, p);
  function parts(parent, layout) {
    const { parts: key, type, name, stepsInPart: steps } = layout;
    parent.ordered = key !== "ConfigData";
    const timed = key === "Stages" && parent.raw.ResolutionMode === 2;
    if (timed) parent.orderHint = "按演出时间结算。要调整时间，请编辑整组效果，展开「整组演出」里的「投骰展示后」。";
    parent.addGroup = { owner: parent.raw, key, type, steps, label: "＋ 添加" + name, hint: "按权重随机抽取一组" };
    parent.branches = nativeList(parent.raw, key, parent.path, (raw, p, index) => {
      const label = name + " " + (index + 1);
      const part = { kind: "branch", path: p, raw, group: true, label };
      if (type) part.spec = { id: type, k: 1, name: label, group: name, edit: true };
      if (steps) {
        if (key === "ConfigData") part.label += " · 权重 " + (raw.TarRandomValue ?? 1);
        return nativeEventLists(part, { steps }, condition, effect);
      }
      const route = raw.ResultRouting ?? { Mode: 0 };
      const branches = route.Mode === 1 ? stageOutcomes : { OnPass: "通过", OnFail: "未通过" };
      part.detail = raw.DisplayName || raw.StageKey;
      if (timed) {
        const cue = parent.raw.Presentation?.AfterDicePresented?.EffectShow?.EffectShows?.find(c =>
          gameTypeName(c?.__type) === "MOD.PlayBatchDiceStageData" && c.StageKey === raw.StageKey);
        part.detail += cue ? " · " + (cue.DelayTime ?? 0) + " 秒结算" : " · 尚未安排结算时间";
        part.spec.hint = parent.orderHint;
      }
      part.branches = nativeEventLists({ raw: route, path: p + ".ResultRouting" },
        { branches }, condition, effect).branches;
      if (!raw.ResultRouting)
        for (const child of part.branches) child.addEffect.attach = () => { raw.ResultRouting = route; };
      return part;
    });
  }
  function summary(type, raw) {
    switch (type) {
      case "BattleSkillEvent.CheckListOption":
        return raw.AnyReach ? "满足其中一项即可" : "需要满足所有条件";
      case "BattleSkillEvent.TargetRoleCheck":
        return (raw.Not ? "不包含" : "包含") + "「" + (names.Charator?.[raw.Target] || "人物 " + raw.Target) + "」";
      case "BattleSkillEvent.BuffCheck":
        return (raw.IsTarget ? "目标" : "使用者") + (raw.IsExit === false ? "没有" : "带有") +
          "「" + (names.Buff?.[raw.Id] || "状态 " + raw.Id) + "」";
      case "BattleSkillEvent.BuffChangeOption":
        if (!raw.RemoveByEffectType && raw.BuffId)
          return (["", "添加", "移除", "改变层数"][raw.ChangeType] || "") +
            "「" + (names.Buff?.[raw.BuffId] || "状态 " + raw.BuffId) + "」";
        break;
      case "BattleSkillEvent.DirectDamageOption":
        if (raw.Damage?.IsDirectDeath) return "直接死亡";
        if (raw.Damage?.Value != null) return "伤害值 " + raw.Damage.Value;
        break;
    }
  }
  function node(kind, raw, p) {
    const type = gameTypeName(raw?.__type), spec = battleTypes.get(type);
    const result = {
      kind, path: p, raw, label: spec?.name || (kind === "cond" ? "其他条件" : "其他效果"),
      detail: summary(type, raw) || spec?.hint || "保留文件里的原有内容。",
      spec: spec && eventCatalog.structs[type]?.length ? spec : undefined,
    };
    if (type === "BattleSkillEvent.ConvertToGameBranchCheck") {
      result.scenario = "check";
      result.removeWithCheck = true;
    }
    if (type === "BattleSkillEvent.ConvertToGameOption") result.scenario = "steps";
    const layout = battleLayout(type, raw);
    nativeEventLists(result, layout, condition, effect);
    if (layout.parts) parts(result, layout);
    return result;
  }
  const top = { kind: "root", raw: row, path, label: title };
  const layout = gameTypeName(row.__type) === "GamePlayEvent.Battle.ConvertToBattleSkillOption" ? { steps: "List" } :
    checkKey ? { checks: checkKey, singleCheck: checkKey === "Check" } :
    { checks: "EffectChecks", steps: "EffectOption" };
  nativeEventLists(top, layout, condition, effect);
  if (checkKey && !layout.singleCheck) {
    top.path += "." + checkKey;
    top.raw = row[checkKey];
  }
  return { root: top.path, title, node: top };
}

function battleEventField({ path, parent, k }) {
  if (path === "EffectShow" || path === "CustomDamage.EffectShow") {
    const name = path === "EffectShow" ? "法术演出" : "伤害演出";
    const spec = { id: "MOD.EffectShowData", edit: true, k: 1, name, group: "演出",
      hint: "从演出开始计时。开始时间相同的特效、动作和声音会一起播放。" };
    const count = "battle-show-" + actions.length;
    const title = () => name + " · " + (parent[k]?.EffectShows?.length || 0) + " 项";
    return '<div class="row"><strong id="' + count + '">' + title() + '</strong>' +
      btn("编辑" + name, () => openEventParameters(spec, parent[k] || { Duration: 0, EffectShows: [] }, next => {
        parent[k] = next;
        sync();
        document.getElementById(count).textContent = title();
      })) + "</div>";
  }
  if (["ShowCheck", "ShowCheckList", "CheckList", "TargetSelectDatas[].Checks"].includes(path) ||
      /^(Magic)?EffectList\[\]\.(EffectChecks|EffectOption)$/.test(path)) return "";
}

function mountBattleEvents() {
  const data = doc.Data.value;
  function card(parent, row, path, title, key, help) {
    if (!parent) return;
    const readRows = () => [battleEventRow(row, path, title, key, eventReferences())];
    const root = key && key !== "Check" ? path + "." + key : path;
    const details = document.createElement("details"), header = document.createElement("summary");
    details.className = "module-event";
    details.dataset.eventRoot = root;
    header.textContent = title;
    const note = document.createElement("small"), host = document.createElement("div");
    note.textContent = help;
    details.append(header, note, host);
    parent.append(details);
    const focus = project?.eventFocus?.path;
    const target = focus === root || focus?.startsWith(root + ".") || focus?.startsWith(root + "[");
    details.ontoggle = () => {
      if (details.open && !host.eventState)
        mountEventCard(host, {
          name: data.Name?.InputText || sheetBook.title, path: root, focusPath: target ? focus : undefined,
          rows: readRows(), readRows, insert: battleInsert,
          edit(change) { change(); sync(); },
        });
    };
    if (target) {
      for (let el = details; el; el = el.parentElement)
        if (el.tagName === "DETAILS") el.open = true;
      delete project.eventFocus;
    }
  }
  for (const key of ["ShowCheck", "ShowCheckList", "CheckList"]) {
    const cast = key === "CheckList";
    card(main.querySelector('[data-path="' + key + '"]'), data, "Data.value",
      cast ? "施放条件" : "显示条件", key,
      cast ? "决定角色现在能否施放这个法术。" : "决定玩家什么时候能看到这项行动。");
  }
  for (const key of ["TargetSelectDatas", "OverrideNames", "EffectList", "MagicEffectList"]) {
    for (const parent of main.querySelectorAll('[data-path="' + key + '[]"]')) {
      const i = Number(parent.parentElement.dataset.index);
      const row = data[key]?.[i], path = "Data.value." + key + "[" + i + "]";
      if (!row) continue;
      if (key === "OverrideNames") card(parent, row, path, "更名条件", "Check", "只能设置一个条件。需要同时判断多项时，选择组合条件。");
      else if (key === "TargetSelectDatas") card(parent, row, path, "适用条件", "Checks", "满足条件时，按这一条的设置选择目标。");
      else card(parent, row, path, "触发条件与效果", null, "到了上面选择的时机，先检查条件，再执行效果。没有条件时直接执行。");
    }
  }
}

function mountBattlePanel() {
  const mountBattleSheet = sheetPanel.mount;
  sheetPanel.mount = () => {
    mountBattleSheet();
    if (main.querySelector("nav.jump")) mountBattleEvents();
  };
}
