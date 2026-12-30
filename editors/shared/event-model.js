const roomTriggerNames = {
  0: "无",
  1: "节点创建时",
  4: "远离时",
  8: "靠近时",
  10: "事件记录改变时",
  11: "离开检测范围时",
  12: "节点激活时",
  13: "进入房间时",
  14: "分支激活时",
  15: "使用物品时",
  17: "地图行动点变化时",
  18: "模组结算时",
  20: "离开房间时",
  31: "阶段切换时",
};

function eventStepsField(row) {
  return row.ConfigFuncs == null && row.Funcs ? "Funcs" : "ConfigFuncs";
}
function legacyDiceResults(row) {
  return row.ConfigResultFuncs == null && row.ResultFuncs != null;
}

// Paths always address the original document. Reading a collapsed branch never writes defaults.
function roomEventRows(component, path) {
  const rows = [];
  const data = component.EventData;
  for (const [i, tag] of (data?.Tags?.Tags ?? []).entries()) {
    const config = tag?.Config;
    if (!config) continue;
    const target = path + ".EventData.Tags.Tags[" + i + "]";
    const kind = config.__type?.split(",")[0];
    const steps =
      kind === "GamePlayTag.OnlyTriggerConfig"
        ? "Trigger_Opt"
        : kind === "GamePlayTag.LoopDialogConfig"
          ? "Dialogs"
          : "Opts";
    rows.push({
      root: target + ".Config",
      path: target,
      group: "Tags.Tags",
      title: config.Localization_ButtonName?.InputText || tag.TipTitle || "互动 " + (i + 1),
      r: config,
      check: "TagChecks",
      steps,
    });
  }
  for (const [i, r] of (data?.Triggers ?? []).entries()) {
    const root = path + ".EventData.Triggers[" + i + "]";
    rows.push({
      root,
      path: root,
      group: "Triggers",
      title: roomTriggerNames[r.Type] || "触发事件 " + (i + 1),
      r,
      check: r.ConfigChecks == null && r.Checks ? "Checks" : "ConfigChecks",
      steps: eventStepsField(r),
    });
  }
  for (const [steps, title] of [
    ["ConfigBeforeOpts", "通过门前"],
    ["ConfigFailOpts", "未满足通行条件"],
    ["ConfigAfterOpts", "通过门后"],
  ]) {
    if (steps in component)
      rows.push({
        root: path,
        group: "door",
        r: component,
        title,
        steps,
        check: steps === "ConfigBeforeOpts" ? "ConfigChecks" : undefined,
      });
  }
  for (const [i, r] of (component.InsertOpt?.CheckOptions || []).entries())
    rows.push({
      root: path + ".InsertOpt.CheckOptions[" + i + "]", group: "door",
      r, title: "通行分支 " + (i + 1), steps: "Options", check: "Checks",
    });
  if (component.__type?.startsWith("MOD_Data_MultipleAreaNode"))
    rows.push({
      root: path,
      group: "area",
      title: "区域事件",
      r: component,
      check: "Checks",
      steps: "Opts",
    });
  const inspect = data?.Tags?.BaseContent;
  if (inspect) {
    const row = {
      root: path + ".EventData.Tags.BaseContent",
      group: "inspect",
      title: "查看物件" + (inspect.Localization_ButtonName?.InputText ? " · " + inspect.Localization_ButtonName.InputText : ""),
      r: inspect,
      steps: "ConfigOpts",
    };
    if (inspect.ConfigOpts) rows.unshift(row);
    else rows.push(row);
  }
  return rows;
}
function eventFocus(nodes, path) {
  if (!path) return;
  return nodes
    .filter((n) => n.path === path || path.startsWith(n.path + ".") || path.startsWith(n.path + "["))
    .sort((a, b) => b.path.length - a.path.length)[0];
}
function eventModel(rows, bank, tasks) {
  const { types, structs: fields, enums } = eventCatalog,
    item = bank.Item;

  const names = {
    ShowNarratorOption: "旁白",
    RoleMoveRoleNearby: "人物移动",
    NpcEachDialogOption: "对白",
    ShowSelectPanelOption: "玩家选择",
    DiceCheckOption: "掷骰检定",
    SaveTaskChainOption: "任务",
    CheckOption: "条件判断",
    SkillCompareOption: "技能对抗检定",
    CheckSwitchOption: "分支判断",
    CustomRandomOption: "随机选择",
    ListOption: "操作组",
    ActiveTagRunOption: "调用互动",
    SaveRecordOption: "写入记录",
    EnterRoomOption: "切换房间",
    RoleRoomCheck: "人物位置",
    RecordCheck: "剧情记录",
    ClueCheck: "线索",
    HeroAttrCheck: "金钱",
    N_ItemCheck: "持有物品",
    RoomBranchCheck: "房间分支",
    EnterShopOption: "打开商店",
    ChangeRoleValueOption: "改变数值",
    AddItemOption: "获得物品",
    DeleteItemOption: "移除物品",
    SetClueStateOption: "更新线索",
    SkillGrowUpOption: "技能成长",
    ShowMsgInfoOption: "提示",
    ShowHintPanelOption: "提示",
    PlaySoundOption: "播放音效",
    ShowFullScreenEventInfoOption: "全屏展示",
    CameraFollowToNpcOption: "镜头跟随",
    CameraFollowToNodeOption: "镜头移动",
    ActiveNodeOption: "切换物件",
    DelayOption: "等待",
    RoleUsePerformanceStatus: "人物表演",
    FreshNpcPosOption: "人物位置",
    ShowBlackScreenOption: "黑屏文字",
    BackCameraToHeroOption: "镜头回到玩家",
    HeroAddBuff: "状态变化",
    DeletFXOption: "移除特效",
    AddTraitOption: "获得特质",
    OpenTransferMapPanelOption: "传送地图",
  };
  const type = (o) => o?.__type?.split(",")[0]?.split(".").pop(),
    loc = (o) => o?.InputText || "",
    key = (o = {}) =>
      ((o.RecordType ?? o.Type) === 0
        ? o.ElementKey
        : (o.RecordType ?? o.Type) === 2
          ? o.PlayerRecordKey
          : (o.UseCustomWorldKey && o.CustomWorldKey) || o.WorldKey) || "当前记录",
    role = (o) =>
      o?.IsHero
        ? "主角"
        : o?.TargetNpcKey || o?.TargetNodeKey || (o?.IsUseTriggerElement ? "触发者" : "当前人物"),
    skill = {
      ...Object.fromEntries(enums["GamePlayEvent.EExploreSkill"]),
      403: "交涉",
      501: "博学",
      601: "能工巧匠",
    },
    items = (ids) =>
      (ids || [])
        .filter(Boolean)
        .map((id) => item[id] || bank.Item?.[id] || "物品 " + id)
        .join("、");
  const typeId = (o) => o?.__type?.split(",")[0],
    meta = (o) => defs.get(typeId(o));
  const defs = new Map(types.map((x) => [x.id, x]));
  const shortId = (x) => x.split(".").at(-1);
  const notesByKey = {
    NpcKey: "人物标识",
    BuffId: "状态编号",
    IsExit: "是否存在",
    Target: "目标",
    ShowType: "目标类型",
    compareValue: "比较值",
    Target_Node: "目标物件",
    Target_Role: "目标人物",
    TarKey: "翻译条目",
    SheetKey: "翻译表",
    RoomKey: "房间",
    RoomKeys: "房间列表",
    Type: "类型",
    Opts: "后续步骤",
    WithSuckBlood: "吸血",
    UseCommonEffect: "使用通用效果",
    IsDirectDeath: "直接死亡",
    IsNotBlock: "不阻塞",
    IsUseNpcData: "使用人物数据",
    IsUsePrepareShop: "使用预设商店",
    Data: "详细设置",
    AudioRes: "音频",
    RoleAttr: "基础属性",
    RoleExAttr: "额外属性",
    RoleSkill: "技能",
    RoleSystemAttr: "系统属性",
    ExDiceData: "额外检定",
    RecordModuleSkillGrowth: "记录技能成长",
    GrowthTraitId: "成长特质",
    IsConverted: "已转换",
    IsOverrideCheck: "覆盖检定",
    roleChange: "人物变化",
    Enable: "启用",
    TrustRewardMode: "信任奖励方式",
    IgnoreMedicalStateCondition: "忽略医疗状态条件",
    Description: "说明",
    ResourceValue: "资源值",
    Options: "可选项",
    TextParser: "剧情文本",
    OptionIndex: "选项序号",
    SelectPanelOption: "选择面板",
    Index: "序号",
    ItemId: "物品编号",
    CharaObj: "人物对象",
    SpritePath: "图片路径",
    ModelPath: "外观路径",
    IsHideBlack: "隐藏黑幕",
    CG: "插图",
  };
  const pretty = (f) =>
    (f.l || notesByKey[f.k] || "参数")
      .replace(/buff/gi, "状态")
      .replace(/key/gi, "标识")
      .replace(/id/gi, "编号")
      .replace("道具", "物品")
      .replace("目标节点", "目标物件")
      .replace("任务节点标识", "任务阶段")
      .replace("任务链标识", "任务链")
      .replace("是否激活", "启用目标")
      .replace("是否存在", "是否存在");
  const enumLabel = (t, n) => enums[t]?.find((x) => x[0] === n)?.[1] ?? n;
  function summaryInfo(o) {
    const spec = meta(o);
    if (!spec) return "未识别的操作";
    if (spec.id === "GamePlayEvent.NPC.PlayAnimOption" && o.SpriteAnimName)
      return [roleActions.name(o.SpriteAnimName), o.AnimSpeed && o.AnimSpeed !== 1 ? o.AnimSpeed + " 倍速" : ""].filter(Boolean).join(" · ");
    if (spec.id === "TaskChainCheck") {
      const q = tasks.find((a) => a.key === o.TaskChainKey),
        stage = q?.nodes.find((a) => a.key === o.TaskNodeKey);
      return (
        (q?.name || o.TaskChainKey || "未选任务") +
        (o.CheckType >= 2 ? " · " + (stage?.name || o.TaskNodeKey || "未选阶段") : "") +
        " · " +
        (o.CheckType === 1
          ? (o.CheckChainExit ? "" : "不符合「") +
            enumLabel("MOD.ETaskChainStatus", o.CheckChainState) +
            (o.CheckChainExit ? "" : "」")
          : o.CheckType === 2
            ? enumLabel("TaskChainCheck+ECheckNodeState", o.CheckNodeState)
            : o.CheckChainExit
              ? "存在"
              : "不存在")
      );
    }
    if (spec.id === "HeroAttrCheck") {
      const a = fields[spec.id],
        v = a.slice(0, 3).find((f) => o[f.k]) || a[0];
      return (
        (enumLabel(v.t, o[v.k]) || "属性") +
        " " +
        enumLabel("HeroAttrCheck+EType", o.Type) +
        " " +
        o.TargetValue
      );
    }
    return (fields[spec.id] || [])
      .flatMap((f) => {
        const v = o[f.k];
        if (!v || f.hide || f.list) return [];
        if (typeof v === "string") return [v.slice(0, 48)];
        if (enums[f.t]) return [enumLabel(f.t, v)];
        if (v.InputText) return [v.InputText.slice(0, 48)];
        if (f.t === "GamePlayEvent.TargetData") return [role(v)];
        if (typeof v === "number") return [pretty(f) + " " + v];
        return [];
      })
      .slice(0, 2)
      .join(" · ");
  }
  function isTalk(n) {
    return n.kind === "line" && n.par?.kind === "talk";
  }
  function isBox(n) {
    return type(n.raw) === "StorageConfig";
  }
  function token(g) {
    return ["未指定", "金钱", "子弹", "源质", "幸运", "月光石"][g.TokenType] || "代币";
  }
  function storageSummary(o) {
    return (
      [
        ...(o.Items || []).map((id) => item[id] || "物品 " + id),
        ...(o.Golds || []).map((g) => g.Num + " " + token(g)),
      ].join("、") || "空箱子"
    );
  }
  function labelSpeaker(d) {
    return d.IsNarrator ? "旁白" : loc(d.Override_Localization_Name) || role(d.Target_Role);
  }
  function lineContent(d) {
    return d.ShowType === 1
      ? "〔表情 · " + (expressionNames()[d.ExpressionBox] || "其他") + "〕"
      : (d.Type === 1 ? "〔心声〕" : "") + (loc(d.Localization_DesKey) || "还没有台词");
  }
  function expressionNames() {
    return { 0: "生气", 1: "睡觉", 2: "悲伤", 3: "疑惑", 4: "惊讶", 5: "快乐", 6: "烦恼", 13: "思考" };
  }
  function seq(n, path, a) {
    n.stepsPath = path;
    (a || []).forEach((v, i) => op(n, v, path + "[" + i + "]"));
  }
  function oneStep(n, path, step) {
    n.stepsPath = path;
    if (type(step) === "ListOption") {
      const k = step.ConfigOpts?.length ? "ConfigOpts" : "ConfigBaseOpts";
      seq(n, path + "." + k, step[k]);
    } else {
      n.single = true;
      if (step) op(n, step, path);
    }
  }
  function parseBox(root, o) {
    const before = make(
      root.r,
      root,
      root.path + ".ConfigFirstOpt",
      "phase",
      "打开储藏箱前",
      "",
      "开箱前",
    );
    oneStep(before, before.path, o.ConfigFirstOpt);
    const store = make(
      root.r,
      root,
      root.path + ".DefaultStorage",
      "goods",
      "玩家自己拿取",
      storageSummary(o.DefaultStorage),
      "储藏内容",
      o.DefaultStorage,
    );
    const after = make(
      root.r,
      root,
      store.path + ".ConfigGetCallBack",
      "phase",
      "关闭储藏箱后",
      "",
      "关箱后",
    );
    seq(after, after.path, o.DefaultStorage.ConfigGetCallBack);
  }
  function parseLines(n, o, path) {
    (o.Dialogs || []).forEach((row, i) => {
      let d = row.Data || {},
        p = path + ".Dialogs[" + i + "]";
      let l = make(n.r, n, p + ".Data", "line", labelSpeaker(d), lineContent(d), "台词", d);
      l.rowPath = p;
      seq(l, p + ".Opts", row.Opts);
    });
  }
  function taskText(a) {
    let t = tasks.find((t) => t.key === a.ChainKey);
    const stage = (s) => t?.nodes.find((n) => n.key === s)?.name || s || "";
    return [
      ["接取任务", "完成阶段", "切换阶段", "删除任务", "关闭任务"][a.TaskDataType] +
        " · " +
        (t?.name || a.ChainKey),
      stage(a.NodeKey) + (a.SubTaskDataNodeKey ? " → " + stage(a.SubTaskDataNodeKey) : ""),
    ];
  }
  function chPath(p) {
    return p.NOptions != null ? "NOptions" : "Options";
  }
  function isVar(n) {
    return ["ShowSelectPanelOption", "CheckSwitchOption", "CustomRandomOption"].includes(type(n?.raw));
  }
  function routesOf(n) {
    let o = n.raw;
    return o[chPath(o)] ?? o.CheckOptions ?? o.AllDatas ?? [];
  }
  function branchName(n) {
    return n.kind === "choice" ? "回答" : type(n.raw) === "CustomRandomOption" ? "随机结果" : "条件分支";
  }
  function slotCheck(n) {
    if (n.kind === "root") return n.r.single || n.r.check;
    if (n.kind === "branch" && ["ShowSelectPanelOption", "CheckSwitchOption"].includes(type(n.par.raw)))
      return "Checks";
    if (type(n.raw) === "CheckOption") return "ConfigChecks";
  }
  const nodes = [],
    make = (r, par, path, kind, label, detail = "", tag = "", raw = null) => {
      let n = {
        id: nodes.length,
        r,
        par,
        path,
        kind,
        label: label || "未命名",
        detail,
        tag,
        raw,
        children: [],
        checks: [],
        branches: [],
      };
      nodes.push(n);
      if (par) {
        if (kind === "cond") par.checks.push(n);
        else if (kind === "branch") par.branches.push(n);
        else par.children.push(n);
      }
      return n;
    };
  function condition(o) {
    switch (type(o)) {
      case "RecordCheck":
        return (
          "「" +
          key(o) +
          "」" +
          (["已记录", "未记录", "等于", "不等于", "大于", "大于等于", "小于", "小于等于"][o.State] ||
            "") +
          (o.State > 1 ? o.Value : "")
        );
      case "N_ItemCheck":
        return (
          (o.Type === 0 ? "持有" : "没有") +
          (o.OneOfItems?.Ids?.length ? "其中之一 · " : "") +
          (items(
            o.NeedItems?.Ids?.length
              ? o.NeedItems.Ids
              : o.OneOfItems?.Ids?.length
                ? o.OneOfItems.Ids
                : [o.Id?.Id],
          ) ||
            o.Tag ||
            "指定物品")
        );
      case "RoleRoomCheck":
        return (
          role(o.Target) +
          (o.IsExit ? "在" : "不在") +
          "「" +
          ((o.RoomKeys || []).join("、") || "未选择房间") +
          "」"
        );
      case "RoomBranchCheck":
        return (o.RoomKey || "当前房间") + (o.IsExit ? "处于" : "不处于") + "分支 " + o.BranchIndex;
      case "ClueCheck":
        return (o.Type === 0 ? "已取得" : "未取得") + "线索「" + (o.ClueKey || "未选择") + "」";
      case "HeroAttrCheck":
        return summaryInfo(o);
      default:
        return [meta(o)?.name, summaryInfo(o)].filter(Boolean).join(" · ") || "其他条件";
    }
  }
  function chk(n, o, k) {
    (o[k] || []).forEach((v, i) => {
      make(n.r, n, n.path + "." + k + "[" + i + "]", "cond", condition(v), "", names[type(v)], v);
    });
  }
  function list(n, o, k, pre = "") {
    seq(n, n.path + pre + "." + k, o[k]);
  }
  function op(p, o, path) {
    if (!o) return;
    let t = type(o),
      r = p.r;
    const spec = meta(o);
    if (t === "ConvertToBattleSkillOption" && typeof battleEventRow === "function") {
      const entry = battleEventRow(o, path, spec.name, null, bank).node;
      return attach(r, p, { ...entry, kind: "action", spec, battle: true });
    }
    const wrappedScript = t === "OptionsToCommandLine" && o.TextParser;
    if (t === "TextParserOption" || wrappedScript) {
      const script = make(
        r,
        p,
        path,
        "group",
        "脚本中的步骤",
        "只改实际执行的步骤，保留原始脚本文字。",
        "脚本",
        o,
      );
      // Options is the editor's conversion input. Only TextParser runs.
      if (wrappedScript) list(script, o.TextParser, "OptLines", ".TextParser");
      else list(script, o, "OptLines");
      return;
    }
    if (!names[t])
      return make(
        r,
        p,
        path,
        "action",
        spec?.name || "其他步骤",
        summaryInfo(o) || spec?.hint,
        spec?.group || "步骤",
        o,
      );
    let newN = (kind, label, detail) => make(r, p, path, kind, label, detail, names[t], o),
      simple = (s, d) => newN("action", s, d);
    switch (t) {
      case "ShowNarratorOption":
        return newN("line", "旁白", loc(o.Localization_Des));
      case "NpcEachDialogOption": {
        let n = newN("talk", "对白 · " + (o.Dialogs || []).length + " 句");
        parseLines(n, o, path);
        return;
      }
      case "ShowSelectPanelOption": {
        let n = newN("choice", "玩家选择", "点击一个回答，查看它的条件和后续步骤。");
        let ck = chPath(o);
        (o[ck] || []).forEach((v, i) => {
          let b = make(
            r,
            n,
            path + "." + ck + "[" + i + "]",
            "branch",
            loc(v.Localization_Description) || "选项 " + (i + 1),
            loc(v.Localization_OptionTip),
            "选项",
            v,
          );
          chk(b, v, "Checks");
          list(b, v, eventStepsField(v));
        });
        return;
      }
      case "DiceCheckOption": {
        let n = newN(
          "dice",
          (skill[o.CheckSkillId] || "技能") + "检定",
          [o.IgnoreGreatResult ? "不单独区分大成功和大失败" : "", o.CanUseLuck ? "可使用幸运" : ""]
            .filter(Boolean)
            .join("，"),
        );
        // GameHelper.DictToReusltData reads only the first four EDiceResult values.
        const legacy = legacyDiceResults(o);
        const field = legacy ? "ResultFuncs" : "ConfigResultFuncs";
        const sub = o[field] || {};
        for (const [k, title, id] of [
          ["SuccessOpts", "成功", "2"],
          ["FailOpts", "失败", "4"],
          ["GreatSuccessOpts", "大成功", "1"],
          ["GreatFailOpts", "大失败", "3"],
          ["DiffSucOpts", "困难成功"],
        ]) {
          const key = legacy ? id : k;
          if (!key) continue;
          if (
            !o.DisableResultFuncs &&
            (sub[key]?.length ||
              ["SuccessOpts", "FailOpts"].includes(k) ||
              (!o.IgnoreGreatResult && k !== "DiffSucOpts") ||
              (o.EnableDiffSuc && k === "DiffSucOpts"))
          ) {
            let b = make(r, n, path + "." + field + "." + key, "branch", title, "", "检定结果");
            seq(b, b.path, sub[key]);
          }
        }
        return;
      }
      case "SkillCompareOption":
      case "CheckOption": {
        const compare = t === "SkillCompareOption";
        const n = newN(compare ? "action" : "test", compare ? names[t] : "检查条件");
        if (!compare) chk(n, o, "ConfigChecks");
        for (const [k, title] of compare ? [
          ["ConfigSucOpt", "成功"], ["ConfigFailOpt", "失败"],
        ] : [
          ["ConfigSuccessOpts", "满足"],
          ["ConfigFailOpts", "不满足"],
        ]) {
          let b = make(r, n, path + "." + k, "branch", title, "", "判断结果");
          seq(b, b.path, o[k]);
        }
        return;
      }
      case "CheckSwitchOption":
      case "CustomRandomOption": {
        let rand = t === "CustomRandomOption",
          n = newN("test", rand ? "随机选择" : "按条件选择分支"),
          k = rand ? "AllDatas" : "CheckOptions";
        (o[k] || []).forEach((v, i) => {
          let b = make(
            r,
            n,
            path + "." + k + "[" + i + "]",
            "branch",
            (rand ? "结果 " : "分支 ") +
              (i + 1) +
              (rand
                ? " · 权重 " + v.TarRandomValue
                : !v.Checks?.length && i === o[k].length - 1 && i > 0
                  ? " · 否则"
                  : ""),
            "",
            "分支",
            v,
          );
          chk(b, v, "Checks");
          list(b, v, rand ? "Opts" : "Options");
        });
        return;
      }
      case "ListOption":
        list(newN("group", "依次执行"), o, o.ConfigOpts?.length ? "ConfigOpts" : "ConfigBaseOpts");
        return;
      case "SaveTaskChainOption": {
        let a = o.taskList?.[0],
          b = newN("task", ...(a ? taskText(a) : ["任务操作"]));
        b.task = a;
        b.tasks = o.taskList;
        return;
      }
      case "ChangeRoleValueOption":
        return simple(
          (o.ChangeDatas || [])
            .map((d) => {
              let name = enumLabel("ERoleExtraAttribute", d.EattrType) || "属性";
              return (d.ChangeValue < 0 ? "扣除" : "增加") + " " + Math.abs(d.ChangeValue) + " " + name;
            })
            .join("，"),
          role(o.Target_Role),
        );
      case "AddItemOption":
        return simple("获得「" + items(o.Ids?.length ? o.Ids : [o.Id]) + "」", role(o.Target_Role));
      case "DeleteItemOption":
        return simple("移除「" + items(o.IdList) + "」", role(o.Target_Role));
      case "SaveRecordOption": {
        simple((o.Result === 4 ? "累计次数" : "写入记录") + " · " + key(o));
        return;
      }
      case "ActiveTagRunOption": {
        newN("call", "调用互动 · " + (o.Key || "未选择"), role(o.Target_Role));
        return;
      }
      case "EnterShopOption":
        return simple("打开商店 · " + (o.OpenKey || "未选择"));
      case "SkillGrowUpOption":
        return simple((skill[o.Skll] || "技能") + " 增加 " + o.Value);
      case "ShowMsgInfoOption": {
        let yes = loc(o.LocalizationKey_ConfirmDes),
          no = loc(o.LocalizationKey_CancelDes);
        if (!yes && !no) return simple("显示信息", loc(o.LocalizationKey_ShowDes));
        let n = newN("test", "确认提示", loc(o.LocalizationKey_ShowDes));
        for (let [k, txt] of [
          ["ConfigCancelOpts", yes],
          ["ConfigConfirmOpts", no],
        ]) {
          let b = make(r, n, path + "." + k, "branch", txt, "", "按钮结果");
          seq(b, b.path, o[k]);
        }
        return;
      }
      case "EnterRoomOption":
        return simple("前往「" + (o.RoomKey || "未选择房间") + "」", o.Target_Node?.TargetNodeKey || "");
      case "PlaySoundOption":
        return simple("播放音效 · " + (o.Data?.AudioReference?.Key || "未选择"));
      case "SetClueStateOption":
        return simple(
          "更新线索 · " +
            ((o.SetMultiple ? (o.data || []).map((d) => d.ClueKey).join("、") : o.ClueKey) || "未选择"),
        );
      case "ShowFullScreenEventInfoOption":
        return simple(
          loc(o.Localization_Name),
          (o.Texts || []).map((x) => loc(x.Localization_Desc)).join("\n"),
        );
      case "CameraFollowToNpcOption":
      case "CameraFollowToNodeOption":
        return simple("镜头移向「" + role(o.Target_Role || o.Target_Node) + "」");
      case "ActiveNodeOption":
        return simple(
          (o.IsActive ? "启用" : "停用") +
            "「" +
            (o.TargetType ? o.SceneTargetPath || "场景物件" : role(o.Target_Node)) +
            "」",
        );
      case "ShowHintPanelOption":
        return simple("显示提示", loc(o.LocalizationKey_Des));
      case "DelayOption":
        return simple("等待 " + o.Duration + " 秒");
      case "RoleUsePerformanceStatus":
        return simple(
          role(o.Target_Role) + " · " + (o.IsUse ? "启用" : "停用") + "表演状态",
          o.StatusKey || "",
        );
      case "RoleMoveRoleNearby":
        return simple(role(o.Target_SelfRole) + "移动到" + role(o.Target_TarRole) + "附近");
      case "FreshNpcPosOption":
        return simple("更新位置 · " + role(o.Target_Role));
      case "ShowBlackScreenOption":
        return simple("显示黑屏文字", loc(o.Localization_Des));
      case "HeroAddBuff":
        return simple(
          role(o.Target_Role) +
            (o.IsRemove ? "移除" : "添加") +
            "「" +
            (o.Buffs?.length ? o.Buffs : [o.BuffId]).map((k) => bank.Buff[k] || "状态 " + k).join("、") +
            "」",
        );
      case "DeletFXOption":
        return simple("移除特效 · " + role(o.Target_Role));
      case "AddTraitOption":
        return simple("获得特质", bank.Trait[o.Id] || summaryInfo(o));
      case "OpenTransferMapPanelOption":
        return simple((o.Active ? "打开" : "关闭") + "传送地图");
      default:
        return simple(names[t]);
    }
  }

  function attach(r, p, entry) {
    const n = make(r, p, entry.path, entry.kind, entry.label, entry.detail, "状态效果", entry.raw);
    n.native = entry;
    n.battle = entry.battle || p?.battle;
    n.spec = entry.spec;
    n.single = entry.single;
    n.fields = entry.fields;
    n.scenario = entry.scenario;
    for (const list of [entry.checks, entry.children, entry.branches])
      for (const child of list || []) attach(r, n, child);
    if (n.scenario === "steps") list(n, entry.raw, "Opts");
    if (n.scenario === "check" && entry.raw.Check)
      make(r, n, n.path + ".Check", "cond", condition(entry.raw.Check), "", "条件", entry.raw.Check);
    return n;
  }
  for (const [i, r] of rows.entries()) {
    r.id = i;
    if (!r.r) {
      r.source ??= r.node;
      r.node = attach(r, null, r.source);
      continue;
    }
    const o = r.r;
    const root = (r.node = make(
      r,
      null,
      r.root,
      "root",
      r.title,
      loc(o.Localization_ButtonDes),
      "事件",
      o,
    ));
    if (r.check) chk(root, o, r.check);
    if (r.single && o[r.single]) {
      const v = o[r.single];
      make(r, root, r.root + "." + r.single, "cond", condition(v), "", names[type(v)], v);
    }
    if (o.TaskChainCheck?.TaskChainKey) {
      const check = o.TaskChainCheck;
      const n = make(
        r,
        root,
        r.root + ".TaskChainCheck",
        "cond",
        "任务 · " + check.TaskChainKey,
        check.TaskNodeKey,
        "任务",
        check,
      );
      n.spec = defs.get("TaskChainCheck");
      n.task = { ChainKey: check.TaskChainKey };
    }
    if (type(o) === "MultipleAreaTagConfig") chk(root, o, "Checks");
    if ((r.group === "area" || type(o) === "MultipleAreaTagConfig") && o.Check?.__type)
      make(r, root, r.root + ".Check", "cond", condition(o.Check), "", "条件", o.Check);
    if (r.group === "inspect") oneStep(root, r.root + ".ConfigOpts", o.ConfigOpts);
    else if (isBox(root) && o.DefaultStorage) parseBox(root, o);
    else if (type(o) === "ItemTagConfig") {
      for (const [index, option] of (o.CanUseItems || []).entries()) {
        const route = make(
          r,
          root,
          r.root + ".CanUseItems[" + index + "]",
          "branch",
          items(option.Items) || "物品条件 " + (index + 1),
          "",
          "物品",
          option,
        );
        list(route, option, "Opts");
      }
    } else if (type(o) === "MoveTagConfig") {
      for (const [key, name] of [
        ["SucOpt", "成功"],
        ["FailOpt", "失败"],
        ["CreatSucOpt", "大成功"],
        ["CreatFailOpt", "大失败"],
      ]) {
        const route = make(r, root, r.root + "." + key, "branch", name);
        seq(route, route.path, o[key]);
      }
    } else if (type(o) === "UseSkillConfig" && o.Skill) {
      // This tag stores a concrete DiceCheckOption, without a polymorphic __type.
      op(root, { ...o.Skill, __type: "GamePlayEvent.DiceCheckOption" }, r.root + ".Skill");
      const n = root.children[0];
      n.spec = meta(n.raw);
      n.raw = o.Skill;
    } else if (r.steps && (r.steps in o || r.group !== "Tags.Tags" || type(o) === "TouchTriggerConfig"))
      list(root, o, r.steps);
  }
  return {
    nodes,
    meta,
    type,
    typeId,
    summaryInfo,
    condition,
    taskText,
    expressionNames,
    token,
    isBox,
    isTalk,
    slotCheck,
    isVar,
    branchName,
    routesOf,
    chPath,
    shortId,
    enumLabel,
    pretty,
  };
}

if (typeof module !== "undefined") module.exports = { roomEventRows };
