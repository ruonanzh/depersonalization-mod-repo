"use strict";

// Register only in the Buff editor, before profileBook creates its lists.
actionTemplates.buffCheck.push([
  "MOD.Buff_ConvertToGameBranchCheck",
  "检查剧情条件",
  { Check: null },
]);
actionTemplates.buffAction.push([
  "MOD.Buff_ConvertToGameOption",
  "执行剧情操作",
  { ModuleKey: null, Opts: [], SourceKey: null },
]);

// Only Buff slots belong here. The two conversions keep using the story editor.
function buffLayout(type, raw) {
  switch (type) {
    case "MOD.Buff_CheckOption":
      return {
        checks: "CheckList",
        branches: { SuccessList: "满足", FailList: "不满足" },
        detail: raw.SatisfyAny ? "满足任一项" : "满足全部",
      };
    case "MOD.Buff_NotCheck":
      return { checks: "NotChecks", detail: "只要有一项不满足就通过。先判断整组，再取反。" };
    case "MOD.Buff_UnionCheck":
      return { groups: "Checks", detail: "组内全部满足，任一组通过即可。" };
    case "MOD.Buff_AbsoluteDamageImmunityOption":
    case "MOD.Buff_CourtMarkerOption":
      return { checks: "ExcludedBattleSkills", only: "MOD.Buff_DamageCheck" };
    case "MOD.Buff_RandomOption":
      return { steps: "Opts", random: true, detail: "随机选一项执行" };
    case "MOD.Buff_TriggerBattleActionEffect":
    case "MOD.Buff_TriggerItemLastMagicOption":
    case "MOD.Buff_ClearActionTargetOption":
    case "MOD.Buff_UnBlockOption":
      return { steps: "Opts" };
    case "MOD.Buff_SummonAppearanceScopeOption":
      return { steps: "Effects" };
    case "MOD.Buff_WarApostleRoundStartOption":
      return { steps: "DeclarationOptions" };
    case "MOD.Buff_DiceCheckOption":
      return raw.DiceType === 2 && raw.UseCompareOutcomeBranches
        ? { branches: { CompareSuccessOptions: "胜出", CompareFailOptions: "落败" } }
        : { branches: {
            SuccessOptions: "成功", GreatSuccessOptions: "大成功",
            FailOptions: "失败", GreatFailOptions: "大失败",
          } };
    case "MOD.Buff_VisibleProbabilityCheckOption":
      return { branches: { SuccessOptions: "成功", FailOptions: "失败" } };
    case "MOD.Buff_ShowConfirmPopup":
      return raw.ShowConfirmButtons ? { branches: { ConfirmOpts: "确认", CancelOpts: "取消" } } : {};
    case "MOD.Buff_CauseAttrChangeEffect":
    case "MOD.Buff_CauseBuffChangeEffect":
      return { branches: { SuccessOpts: "符合", FailOpts: "不符合" } };
    case "MOD.Buff_DamageEffectOption":
      return {
        ordered: true,
        branches: raw.AttackerOptFirst
          ? { AttackerOptions: "攻击者", HitTargetOptions: "受击者" }
          : { HitTargetOptions: "受击者", AttackerOptions: "攻击者" },
      };
    case "MOD.Buff_VampirismBuff":
      return { ordered: true, single: true, branches: { SelfOption: "自身", TargetOption: "目标" } };
    case "MOD.Buff_TheKingInYellowSkillOption":
      return { single: true, branches: { FailTargetOpt: "没有找到目标" } };
    default:
      return {};
  }
}

function buffInsert(slot, value) {
  const type = gameTypeName(value.__type);
  // New containers start empty. Reading an existing event never creates fields.
  const shape = buffLayout(type, value);
  for (const key of [shape.checks, shape.steps, shape.groups, ...Object.keys(shape.branches || {})]) {
    if (key && !(key in value))
      value[key] = shape.single ? { __type: newGameType("MOD.EmptyBuffOption", value.__type) } : [];
  }
  if (slot.single) slot.owner[slot.key] = value;
  else (slot.key ? (slot.owner[slot.key] ??= []) : slot.owner).push(value);
}

function buffLegacyEntries(kind) {
  const list = kind ? actionTemplates.buffAction : actionTemplates.buffCheck;
  return list.map(([id, name]) => ({
    id, name, k: kind, group: "常用",
    hint: id.includes("ConvertToGame") ? "使用和探索房相同的剧情设置。" : name,
  }));
}
function buffLegacyCreate(id, kind) {
  return sheetBook.newEntry(kind ? "Events[].Funcs" : "Events[].Checks", id, {
    character: doc.Data.value,
  });
}

function buffActionNames() {
  return Object.entries(roleActions.names);
}

function buffSummary(type, raw, enums) {
  const compare = () => (enums.buffCheckCompareType[raw.CompareType] || "") + raw.CompareValue;
  switch (type) {
    case "MOD.Buff_RoleAttrOption": {
      const changes = [];
      for (const data of raw.Datas || []) {
        for (const key of ["RoleAttr", "RoleExAttr", "RoleSkill", "RoleSystemAttr"]) {
          for (const attr of [data[key], ...(data[key + "s"] || [])]) {
            const name = attr?.Type && enums[key][attr.Type];
            if (name) changes.push(name + (!attr.IsRatio && attr.Value ? " " + attr.Value : ""));
          }
        }
      }
      return changes.slice(0, 3).join("、") + (changes.length > 3 ? "等 " + changes.length + " 项" : "");
    }
    case "MOD.Buff_ChangeAddOrReducePercentOption": {
      const hit = raw.ChangeType === 1 ? "受到的伤害" : "造成的伤害";
      if (raw.IsRemove) return "移除对" + hit + "的调整";
      const v = raw.ChangeByValue ? raw.ChangeValue : raw.Percent;
      if (v == null) return;
      const amount = raw.ChangeByValue ? Math.abs(v) + " 点" : Number((Math.abs(v) * 100).toFixed(4)) + "%";
      return hit + (v < 0 ? "减少 " : "增加 ") + amount +
        (raw.ChangeByValue && raw.ChangeByBuff ? " · 按状态层数计算" : "");
    }
    case "MOD.Buff_BattleRecordCheck":
    case "MOD.BuffRecordCheck":
      if (raw.Key)
        return raw.IsCompareValue
          ? "「" + raw.Key + "」次数" + (raw.CompareWithBattleRound ? "与当前回合比较" : compare())
          : (raw.Not ? "没有" : "已有") + "「" + raw.Key + "」";
      break;
    case "MOD.Buff_BattleRecordOption":
    case "MOD.Buff_RemoveRecordOption":
    case "MOD.Buff_SaveRecordOption":
      return raw.RecordKey || raw.Key;
    case "MOD.Buff_ChanceCheck":
      return "通过概率 " + (raw.Value ?? 0) + "%";
    case "MOD.Buff_VisibleProbabilityCheckOption":
      if (raw.Check) return "通过概率 " + raw.Check.Chance + "%";
      break;
    case "MOD.Buff_DelayOption":
      return "等待 " + raw.DelayTime + " 秒";
    case "MOD.Buff_BattleBehaviorDamageAddDataOption":
      return "伤害变为原来的 " + (raw.DamageRatio === 1 ? raw.NewDamageRatio : raw.DamageRatio) + " 倍";
    case "MOD.Buff_DisableBuffOption":
      return (raw.IsRemove ? "恢复 " : "禁用 ") + (raw.Datas?.length || 0) + " 种状态";
    case "MOD.Buff_PlayEffectShowOption":
      return "演出 " + (raw.EffectShow?.EffectShows?.length || 0) + " 项";
    case "MOD.Buff_StableRoleAnimationOption":
      return raw.StableAnimationEffectShow?.EffectShows?.[0]?.SpriteAnimName || raw.AnimationName;
    case "MOD.Buff_ShowHUDTextOption":
      return raw.LocData?.InputText;
    case "MOD.Buff_ShowDialogOption":
      return raw.DialogData?.Localization_DesKey?.InputText;
    case "MOD.Buff_RuntimeRuleOption":
      return buffCatalog.enums["MOD.EquipmentRuleKind"].find(([i]) => i === raw.Rule?.Kind)?.[1];
    case "MOD.Buff_CensureJudgmentSettlementOption":
    case "MOD.Buff_WarApostleRoundEndOption":
      return raw.ExecutionSkillId > 0 ? "处决战技 " + raw.ExecutionSkillId : "直接伤害 " + raw.Damage;
  }
}

function buffEventRow(event, i = 0, fields = new Map()) {
  const root = "Data.value.Events[" + i + "]";
  const { enums } = sheetBook;
  const title = enums.trigger[event.EBuffTrigger] || "触发事件 " + (i + 1);
  const retained = "保留原有配置。点「源码」可查看完整内容。";
  const status = (id) => index.matches("buff", id)[0]?.title || "状态 " + id;
  function node(kind, path, raw, label, detail) {
    const type = gameTypeName(raw?.__type);
    const spec = buffTypes.get(type);
    const layout = kind === "root" ? { checks: "Checks", steps: "Funcs" } : buffLayout(type, raw);
    const result = {
      kind, path, raw, label: label || spec?.name || (kind === "cond" ? "其他条件" : "其他效果"),
      detail: layout.detail || detail || buffSummary(type, raw, enums) || spec?.hint || (!label && retained) || "",
      fields: fields.get(path),
      spec: (spec?.add || spec?.edit) && buffCatalog.structs[type]?.length ? spec : undefined,
    };
    if (layout.checks) {
      result.addCheck = { owner: raw, key: layout.checks, only: layout.only };
      result.checks = list(raw, layout.checks, path, condition);
    }
    if (layout.steps) {
      result.random = layout.random;
      result.addEffect = { owner: raw, key: layout.steps };
      result.children = list(raw, layout.steps, path, effect);
    }
    if (layout.groups) {
      result.addGroup = { owner: raw, key: layout.groups };
      result.branches = list(raw, layout.groups, path, (group, p, j) => ({
        ...node("branch", p, group, "第 " + (j + 1) + " 组"),
        group: true, addCheck: { owner: group },
        checks: group.map((c, k) => condition(c, p + "[" + k + "]")),
      }));
    }
    if (layout.branches) {
      result.ordered = layout.ordered;
      result.branches = Object.entries(layout.branches).map(([key, name]) => {
        const p = path + "." + key, slot = raw[key];
        return {
          kind: "branch", path: p, label: name, raw: slot, single: layout.single,
          addEffect: { owner: raw, key, single: layout.single },
          children: layout.single
            ? slot && gameTypeName(slot.__type) !== "MOD.EmptyBuffOption" ? [effect(slot, p)] : []
            : list(raw, key, path, effect),
        };
      });
    }
    return result;
  }
  function list(parent, key, path, make) {
    const rows = parent?.[key];
    return Array.isArray(rows)
      ? rows.map((raw, j) => make(raw, path + "." + key + "[" + j + "]", j))
      : [];
  }
  function condition(raw, path) {
    const type = gameTypeName(raw?.__type);
    const label = sheetBook.field("Events[].Checks").templates[type];
    if (type === "MOD.Buff_ConvertToGameBranchCheck")
      return { ...node("cond", path, raw, "检查剧情条件"), scenario: "check" };
    let detail;
    if (type === "MOD.Buff_InSceneCheck")
      detail = raw.IsInBattle ? "战斗中" : "战斗外";
    if (type === "MOD.Buff_LayerCheck" || type === "MOD.Buff_BattleRoundCheck")
      detail = (enums.buffCheckCompareType[raw.CompareType] || "") + raw.Value;
    if (type === "MOD.Buff_SelfBuffCheck")
      detail = (raw.Not ? "未携带" : "携带") + "「" + status(raw.BuffId) + "」";
    return node("cond", path, raw, label, detail);
  }
  function effect(raw, path) {
    const type = gameTypeName(raw?.__type);
    const step = (label, detail) => node("action", path, raw, label, detail);
    switch (type) {
      case "MOD.Buff_ConvertToGameOption":
        return {
          ...node("group", path, raw, "执行剧情操作", raw.ModuleKey),
          scenario: "steps",
        };
      case "MOD.Buff_CheckOption":
        return node("test", path, raw, "检查条件");
      case "MOD.Buff_BuffChangeOption":
        return step(
          (enums.buffActionChangeType[raw.ChangeType] || "修改状态") +
            "「" +
            (raw.ChangeType === 2 && raw.IsSelf
              ? "当前状态"
              : status(raw.BuffId)) +
            "」",
          enums.buffActionTargetType[raw.TargetType],
        );
      case "MOD.Buff_DamageOption":
      case "MOD.Buff_MultiSourceDamageOption":
        return step(
          raw.Damage?.IsDirectDeath
            ? "直接死亡"
            : "造成伤害" +
                (raw.Damage?.Value != null ? " · " + raw.Damage.Value : ""),
          [
            raw.TargetType === 8
              ? raw.TargetAddData?.CharacterIds?.map(
                  (id) => index.matches("person", id)[0]?.title || "人物 " + id,
                ).join("、")
              : enums.buffActionTargetType[raw.TargetType],
            raw.UseBuffLayer && "受层数影响",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      case "MOD.Buff_ClearDeathRoleImmediately":
        return step("立即清除死亡角色");
      case "MOD.Buff_SetRoleLifeState":
        return step(raw.State === 3 ? "自身倒下" : "设置生命状态");
      case "MOD.Buff_BuffLayerOption":
        return step(
          raw.BuffLayerChangeMode === 2
            ? "按实际损失的生命值增加层数"
            : raw.ChangeToSpecLayer
              ? "设置层数 · " + raw.SpecLayer
              : "调整层数" + (raw.LayerCount?.Value != null ? " · " + raw.LayerCount.Value : ""),
          raw.IsSelf ? "当前状态" : status(raw.BuffId),
        );
      case "MOD.Buff_PlaySoundOption":
        return step("播放音效", raw.Data?.AudioReference?.Key);
      default: {
        const label = sheetBook.field("Events[].Funcs").templates[type];
        return step(label || (!type ? "未指定效果" : undefined), !type ? "保留文件中的原有内容。" : undefined);
      }
    }
  }
  const top = node("root", root, event, title);
  top.checks.push(...list(event, "DiceCheckElements", root, (raw, path) =>
    node("cond", path, raw, "检定结果", enums.diceCheckResult[raw?.CheckResult]),
  ));
  return { root, title, node: top };
}

// Keep the sheet's existing controls on their original objects, even when
// nested in a new kind of branch. The card owns the lists, not a second form.
function buffInlineFields({ path, k, v, parent, edit }) {
  if (/^Events\[\]\.Funcs\[\]\.(CheckList|SuccessList|FailList)$/.test(path)) return "";
  if (path !== "Events[].Checks" && path !== "Events[].Funcs") return;
  const { node, root } = buffEventRow({ [k]: v });
  let html = "";
  function visit(n) {
    const p = n.kind === "cond" ? "Events[].Checks" : "Events[].Funcs";
    if (n.kind !== "branch" && !n.scenario && sheetBook.field(p).templates[gameTypeName(n.raw?.__type)]) {
      html += '<div data-buff-path="' + n.path.slice(root.length) + '">' +
        edit([n.raw], 0, p + "[]", parent) + "</div>";
    }
    for (const items of [n.children, n.checks, n.branches])
      items?.forEach(visit);
  }
  visit(node);
  return html;
}

function buffEventFields(trigger, root) {
  const fields = new Map();
  const settings = [];
  for (const el of trigger.parentElement.children) {
    if (!el.dataset.path || el === trigger) continue;
    if (["Events[].Checks", "Events[].Funcs"].includes(el.dataset.path)) {
      for (const row of el.querySelectorAll("[data-buff-path]"))
        fields.set(root + row.dataset.buffPath, [row]);
      el.hidden = true;
    } else settings.push(el);
  }
  fields.set(root, settings);
  return fields;
}

function createBuffPanel(panel) {
  // Both results of Buff_CheckOption hold another list of BaseBuffOption.
  // Resolve controls through Funcs while keeping each actual ES3 path intact.
  for (const method of ["field", "entryRule", "newEntry"]) {
    const lookup = sheetBook[method];
    sheetBook[method] = (path, ...args) =>
      lookup(path.replace(/\[\d*\]\.(?:SuccessList|FailList)\b/g, ""), ...args);
  }
  const viewByEvent = new WeakMap();
  return {
    ...panel,
    mount() {
      panel.mount();
      const buff = doc.Data?.value;
      const entries = main.querySelectorAll(
        '[data-path="Events"] > section.list > .entry',
      );
      entries.forEach((entry, i) => {
        const trigger = entry.querySelector(
          '[data-path="Events[].EBuffTrigger"]',
        );
        if (!trigger) return;
        const fields = buffEventFields(trigger, "Data.value.Events[" + i + "]");
        const host = document.createElement("div");
        const event = buff.Events[i];
        if (!viewByEvent.has(event))
          viewByEvent.set(event, { opened: new Set(), pick: {} });
        const view = viewByEvent.get(event);
        if (project?.eventFocus?.path?.startsWith("Data.value.Events[" + i + "].")) {
          view.focusPath = project.eventFocus.path;
          view.enlarged = true;
          delete project.eventFocus;
        }
        trigger.after(host);
        function refresh() {
          if (!host.isConnected) return;
          mountEventCard(host, {
            buff: true,
            name: buff.Name?.InputText || "状态 " + buff.Id,
            rows: [buffEventRow(event, i, fields)],
            ...view,
            edit(change, tree, path) {
              view.focusPath = path;
              view.enlarged = host.shadowRoot.querySelector("#zoom").open;
              change();
              sync();
              render();
            },
          });
        }
        entry.addEventListener("change", refresh);
        entry.addEventListener("click", (e) => {
          if (e.target.closest("[data-action]")) queueMicrotask(refresh);
        });
        refresh();
        delete view.focusPath;
        delete view.enlarged;
      });
    },
  };
}
