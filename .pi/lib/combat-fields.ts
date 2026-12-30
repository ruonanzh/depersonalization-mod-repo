import { heroAttrs, extraAttrs, typedEntries } from "./combat-effects.ts";
import { checkSelectFields, emptyCheckSelection } from "./check-select.ts";
const gameTriggers = {
  0: "无",
  200: "增加经历",
  201: "技能检定后",
  202: "战斗结束",
  203: "进入模组",
  204: "完成模组",
  205: "切换队友",
  206: "经历沉睡",
  207: "选择锁定选项",
  208: "解锁选项",
  209: "战斗中有人死亡",
  210: "删除并保存特质",
  211: "进入战斗",
  212: "请求完成",
  213: "物品加工检定后",
  214: "使用有充能的物品后",
  215: "物品加工成功后",
  299: "指定触发",
};
// Role, time and gameplay triggers use disjoint game IDs. Only the chosen
// field is active. Do not normalize an existing record until the user edits it.
const traitRoleTriggers = {
  100: "属性变化", 101: "特质变化", 102: "队伍信息变化", 103: "状态变化",
  104: "生命状态变化", 105: "武器装备变化", 106: "背包物品变化",
  107: "装备神话物品", 108: "卸下神话物品", 109: "战斗中受到敌人影响而失去精神值",
  110: "扣除精神值前", 111: "状态触发时",
};
const traitTriggers = { ...gameTriggers, ...traitRoleTriggers, 2: "回合变化" };
export function traitTriggerFields(key) {
  return {
    TriggerType: Object.hasOwn(gameTriggers, key) ? key : 0,
    RoleTriggerType: Object.hasOwn(traitRoleTriggers, key) ? key : 0,
    TimeTriggerType: key === 2 ? key : 0,
  };
}
const skillTriggers = [
  "无",
  "选定技能",
  "行动开始",
  "行动结束",
  "检定之前",
  "检定成功或无需检定",
  "大成功",
  "检定失败",
  "大失败",
  "回合开始",
  "回合结束",
  "攻击",
  "命中",
  "法术吟唱",
  "困难成功",
  "技能触发前",
  "战斗规则结算时",
];
export function combatFields(id, ui) {
  const {
    group,
    add,
    ref,
    refs,
    resource,
    choice,
    loc,
    list,
    block,
    explore,
    effects,
  } = ui;
  const battle = id === "battle_skill" || id === "monster_battle_skill",
    magic = id === "magic";
  if (
    !battle &&
    !magic &&
    !["trait", "item_process", "mythical_item", "explore_skill"].includes(id)
  )
    return;
  const flag = (p, n, h) => add(p, n, h, "toggle"),
    num = (p, n, h) => add(p, n, h, "integer"),
    text = (p, n, h) => add(p, n, h, "text");
  const select = (p, n, h, values) => choice(p, n, h, p, values);
  const skills = { 0: "无", ...explore };
  const link = (p, n, h, k) => {
    ref(p, n, h, k).zeroUnset = true;
  };
  const any = (p) =>
    flag(p, "满足任意条件", "开启后满足一项即可，关闭时需要满足全部条件。");
  if (id === "item_process") {
    loc(
      "ProcessDes",
      "加工说明",
      "告诉玩家需要准备哪些材料，成功后能得到什么。",
      true,
    );
    select("ProcessType", "产物分类", "在加工界面中按这一类查找。", {
      0: "无",
      2: "武器",
      3: "装备",
      4: "药品",
      5: "法术",
      6: "其他",
    });
    flag("IsShow", "显示配方", "开启后在加工界面显示这张配方。");
    for (const [k, name] of [
      ["BigSuccessId", "大成功"],
      ["FailureId", "失败"],
      ["BigFailureId", "大失败"],
    ])
      link(k, name + "产物", "检定" + name + "时得到的物品。", "item");
    add("ItemAffixDatas", "大成功词缀", "保留大成功时附加的词缀及等级。");
    group("加工方案");
    list(
      "ItemProcessSchemes",
      "可用方案",
      "每个方案有自己的材料和检定方式。",
      "",
      () => ({
        CanMakeDirectly: true,
        CheckSelectOperationData: emptyCheckSelection(),
        ExtraAttrCosts: [],
        ItemCosta: [],
        OriginCount: 0,
        EItemProcessType: 1,
        CanRemedy: false,
      }),
    );
    const p = "ItemProcessSchemes[].";
    flag(
      p + "CanMakeDirectly",
      "直接成功",
      "开启后跳过加工检定，按成功处理。所需材料和花费仍由这份方案设置。",
    );
    select(p + "EItemProcessType", "加工方式", "选择制作新品还是修理物品。", [
      "无",
      "制作",
      "修理",
    ]);
    flag(p + "CanRemedy", "允许重试", "开启后可以重新尝试加工。");
    num(p + "OriginCount", "零件消耗", "每次加工消耗多少零件。");
    list(
      p + "ItemCosta",
      "材料",
      "添加材料后可以修改需要的数量。",
      ".ItemId",
      (ItemId) => ({ ItemId, Count: 1 }),
    );
    ref(p + "ItemCosta[].ItemId", "材料物品", "选择加工时消耗的物品。", "item");
    num(p + "ItemCosta[].Count", "材料数量", "加工一次需要多少件这种材料。");
    list(
      p + "ExtraAttrCosts",
      "额外消耗",
      "选择要消耗的角色资源。",
      ".ExtraAttr",
      (ExtraAttr) => ({ ExtraAttr, Count: 1 }),
    );
    select(
      p + "ExtraAttrCosts[].ExtraAttr",
      "消耗资源",
      "选择要扣除的资源。",
      extraAttrs,
    );
    num(p + "ExtraAttrCosts[].Count", "消耗数量", "每次加工扣除的数量。");
    checkSelectFields(
      { ...ui, heroAttrs, extraAttrs, typedEntries },
      p + "CheckSelectOperationData",
      "加工检定",
      "关闭直接成功后使用这些检定。",
      true,
    );
    group("配方开放条件");
    ref("BindingMagic", "绑定法术", "与这张配方关联的法术。", "magic").unset =
      -1;
    ref("BindingItem", "绑定物品", "与这张配方关联的物品。", "item").unset = -1;
    add("BindingClueKey", "绑定线索", "沿用原来的模组线索。");
    add("ModList", "适用模组", "保留可使用配方的模组范围。");
    return;
  }
  const localized = id === "trait" || id === "mythical_item";
  loc(
    localized ? "Localization_Name" : "Name",
    "名称",
    "玩家在游戏中看到的名称。",
  );
  loc(
    localized
      ? "Localization_Des"
      : battle
        ? "Description"
        : magic
          ? "MagicDesc"
          : "Des",
    "说明",
    id === "explore_skill"
      ? "告诉玩家探索时可以用这项技能做什么。是否显示由下面的显示条件决定，使用后的变化在使用效果里设置。"
      : "向玩家说明何时适合使用。修改文字不会改变下面配置的效果。",
    true,
  );
  if (battle || magic || id === "mythical_item")
    loc(
      localized ? "Localization_Effct" : "EffectDesc",
      "效果说明",
      "告诉玩家实际效果。修改这段文字不会改变效果。",
      true,
    );
  if (battle || magic || id === "trait") {
    refs(
      "BuffsLink",
      "详情中的状态",
      "玩家查看详情时能进一步查看这些状态。",
      "buff",
    );
    refs("Terms", "相关术语", "选择需要补充解释的游戏术语。", "term");
  }
  if (id === "trait") {
    select("Type", "特质类型", "选择这项特质的分类。", [
      "无",
      "遭遇",
      "人格",
      "信念",
      "经历",
      "机遇",
      "疯狂",
    ]);
    flag("IsCanCreateGet", "创建时可获得", "允许玩家创建人物时获得这项特质。");
    flag("IsCloseInherit", "禁止继承", "开启后不能继承这项特质。");
    flag(
      "CanRepeate",
      "可重复获得",
      "开启后同一人物可以再次获得这项特质。关闭后已拥有的人物不能重复获得。",
    );
    num(
      "TriggerLimit",
      "触发次数限制",
      "限制这项特质在同一个模组中能触发几次。填 1 只触发一次，填 0 不限制次数。",
    );
    for (const [k, n, help] of [
      [
        "CreateEvent",
        "获得",
        "人物获得特质时执行。例如在这里添加一个伴随特质出现的状态。",
      ],
      [
        "WakeEvent",
        "唤醒",
        "特质从沉睡变为生效时执行。在这里设置重新启用的效果。",
      ],
      [
        "SleepyEvent",
        "沉睡",
        "特质进入沉睡时执行。例如移除只在特质生效时保留的状态。",
      ],
    ]) {
      group(n + "时");
      block(k, n + "时的效果", help).initial = {
        Localization_Functin: { InputText: "", TarKey: "", SheetKey: "" },
        Inherent: [],
        Triggers: [],
      };
      loc(
        k + ".Localization_Functin",
        n + "说明",
        "说明特质" + n + "时发生的变化。",
        true,
      );
      effects(k + ".Inherent", "固有效果", "traitAction");
      list(
        k + ".Triggers",
        "触发事件",
        "选择何时执行一组效果。",
        ".TriggerType",
        (key) => ({ ...traitTriggerFields(key), Options: [] }),
      );
      select(
        k + ".Triggers[].TriggerType",
        "触发时机",
        "发生这件事时，执行下面的效果。每组只选一个时机。",
        traitTriggers,
      ).optional = true;
      effects(k + ".Triggers[].Options", "事件效果", "traitAction");
    }
    group("激活与隐藏");
    for (const [k, n] of [
      ["ActiveToHideCustom", "隐藏"],
      ["HideToActiveCustom", "激活"],
    ]) {
      block(k, n + "特质", "设置" + n + "特质时的消耗。");
      for (const [key, label] of [
        ["Gold", "金币"],
        ["InterludeTime", "幕间时间"],
        ["SpaceTimePoint", "时空点"],
      ])
        num(k + "." + key, label, "需要消耗的" + label + "。");
    }
    add(
      "ConceptTraitTriggerDatas",
      "信念触发细节",
      "保留原有的技能限制及次数。",
    );
    add("CrazyTraitTriggerDatas", "疯狂特质沉睡条件", "保留原有的沉睡条件。");
    return;
  }
  if (id === "mythical_item") {
    ref(
      "ItemId",
      "对应物品",
      "选择条目对应的物品。想改物品的使用效果，请打开物品页面。投影效果在这里单独设置。",
      "item",
    );
    add("Icon", "旧版条目图标", "保留原文件记录的图标路径。");
    add("ProjectionIcon", "旧版投影图标", "保留原文件记录的投影路径。");
    resource("IconReference", "条目图标", "选择条目显示的图片。", "mythIcon");
    resource(
      "ProjectionIconReference",
      "投影图标",
      "选择投影显示的图片。",
      "mythIcon",
    );
    flag(
      "DefaultUnLock",
      "默认解锁",
      "开启后玩家一开始就能使用这项投影。关闭后需要通过其他方式解锁。",
    );
    group("投影效果");
    block(
      "TriggerEven",
      "投影触发",
      "先选投影生效的时机，再添加要给角色的物品、状态或法术。",
    );
    select(
      "TriggerEven.TriggerTiming",
      "触发时机",
      "决定在哪个时刻发放下方设置的物品、状态或法术。",
      gameTriggers,
    );
    effects("TriggerEven.Opts", "投影效果", "mythAction");
    return;
  }
  if (id === "explore_skill") {
    resource(
      "Sprite",
      "技能图标",
      "探索时用来识别技能的图片。技能没有出现时，请先检查队伍是否满足显示条件。",
      "activeIcon",
    );
    group("可见条件与效果");
    effects("DisplayChecks", "显示条件", "exploreCheck");
    effects("Opts", "使用效果", "exploreAction");
    const check = "CheckSelectInitiativeOption";
    checkSelectFields(
      { ...ui, heroAttrs, extraAttrs, typedEntries },
      "Opts[].Data",
      "检定选择",
      "让玩家选择一种方式进行检定。原有结果分支和目标条件会保留。",
    ).variant = check;
    flag("Opts[].IsOnlyHero", "仅玩家检定", "开启后只能由玩家本人检定。").variant = check;
    flag("Opts[].EnableSelectRole", "选择检定人物", "关闭“仅玩家检定”后，可让玩家选择由谁进行检定。").variant = check;
    flag("Opts[].IsCanBack", "允许返回", "开启后可以在选择人物时直接返回。").variant = check;
    return;
  }
  flag("CannotBeCancelled", "禁止取消", "开启后不能中途取消这次行动。");
  if (magic) {
    resource(
      "SpritePathReference",
      "法术图标",
      "选择法术列表中的图片。",
      "magicIcon",
    );
    select(
      "Type",
      "法术类型",
      "区分攻击、防御、增益等用途。要让法术实际造成伤害，还要设置检定与伤害。",
      ["无", "攻击", "防御", "增益", "功能"],
    );
    select("MagicGetType", "获得方式", "选择法术的来源。", [
      "无",
      "基础",
      "收集",
    ]);
    select(
      "UseLimit",
      "使用场合",
      "只想在战斗外使用时选“探索”。战斗内外都能用时选“任何阶段”。",
      ["无", "战斗", "探索", "任何阶段"],
    );
    flag(
      "DisableOverlay",
      "禁止叠加",
      "这项设置标记同一法术不能叠加。若想限制附加状态的层数，请到状态编辑器设置。",
    );
    group("吟唱与消耗");
    num(
      "CostRound",
      "吟唱回合",
      "需要吟唱多少回合才施放。若选择每个吟唱回合扣费，回合越多，消耗也越多。",
    );
    list("Costs", "施放消耗", "每项单独选择资源和扣除时机。", "", () => ({
      DataType: 2,
      Attribute: 0,
      ExtraAttr: 103,
      Skill: 0,
      ItemFilter: null,
      Count: "1",
      CostType: 1,
    }));
    select("Costs[].DataType", "资源类型", "选择下方哪种数值用于支付消耗。", {
      1: "基础属性",
      2: "额外属性",
      3: "技能",
    });
    select(
      "Costs[].Attribute",
      "基础属性",
      "按基础属性支付时使用。",
      heroAttrs,
    );
    select(
      "Costs[].ExtraAttr",
      "额外属性",
      "例如魔法值、生命或理智。",
      extraAttrs,
    );
    select("Costs[].Skill", "技能", "按技能支付时使用。", skills);
    text(
      "Costs[].Count",
      "消耗量",
      "每次扣除多少资源。例如消耗魔法值时填 3，每次扣 3 点。",
    );
    select(
      "Costs[].CostType",
      "扣除时机",
      "一次性只扣一次。选“每个吟唱回合”时，每回合都要支付上面的消耗量。",
      ["无", "一次性", "每个吟唱回合"],
    );
    add("Costs[].ItemFilter", "物品筛选", "保留原有的物品条件。");
  } else {
    text("Comment", "备注", "供制作时查阅。");
    add("IsMonster", "敌方战技标记", "保留文件现有的阵营设置。");
    num("ShowPriority", "显示优先级", "影响战技在列表中的顺序。");
    select("SkillType", "战技类型", "选择战技的用途。", [
      "无",
      "攻击",
      "效果",
      "全部",
    ]);
    select("ActionType", "行动类型", "选择执行战技时使用的行动类别。", [
      "无",
      "攻击",
      "技艺",
      "法术",
      "投掷",
      "逃跑",
    ]);
    select(
      "TriggerWeaponType",
      "触发武器",
      "选择哪些武器能触发这招。例如只想让远程武器使用就选“远程”。",
      ["无", "近战", "远程", "两者均可"],
    );
    for (const [k, n, h] of [
      [
        "IsMachiningSkill",
        "机制类技能",
        "开启后战斗选招界面会用专门样式显示这招。普通战技通常保持关闭。",
      ],
      ["IsUseItem", "使用物品", "这项行动会使用物品。"],
      ["UseCustomIcon", "自定义图标", "开启后使用指定的战技图片。"],
      ["UseCustomSkillElementIcon", "自定义行动图标", "单独指定行动栏图标。"],
      [
        "IsPassiveSkill",
        "被动技能",
        "用于区分被动招式和主动行动。实际触发时机和执行内容请在效果组中设置。",
      ],
      ["HideInCharacterDetail", "隐藏详情", "在人物详情中隐藏。"],
      ["HideInSkillSelectList", "隐藏选择项", "在战技选择列表中隐藏。"],
      ["CanShowInUnselectSkillList", "显示未选战技", "允许在未选战技中显示。"],
    ])
      flag(k, n, h);
    for (const [k, n] of [
      ["BattleSkillIconReference", "战技图标"],
      ["MonsterSkillIconReference", "敌方图标"],
      ["CustomSkillElementIconReference", "行动图标"],
    ])
      resource(k, n, "选择" + n + "使用的图片。", "skillIcon");
  }
  if (magic) {
    group("施法演出");
    block("EffectShow", "法术演出", "调整动画和声音的播放顺序。");
    add("EffectShow.Duration", "总时长", "设置整段演出的时间。", "decimal");
    typedEntries(list, "EffectShow.EffectShows", "演出内容", [
      [
        "MOD.PlayRoleEffectData",
        "角色特效",
        {
          IsSelf: false,
          UseFrameEffect: false,
          FxPath: "",
          FxPathReference: { ReferenceType: 10001, Key: null },
          EffectName: "",
          EffectAnimName: "",
          Duration: 0,
          PlayCenterPoint: false,
          UseSameFx: true,
          DelayTime: 0,
        },
      ],
      [
        "MOD.PlaySoundData",
        "播放音效",
        {
          AudioClip: {
            AudioReference: { ReferenceType: 2, Key: null },
            Volume: 1,
            FadeTime: 0,
          },
          IsLoop: false,
          StopOnBattleFinish: false,
          DelayTime: 0,
        },
      ],
    ]);
    const p = "EffectShow.EffectShows[].";
    block(p + "AudioClip", "音效设置", "选择已有声音并调整音量。");
    resource(
      p + "AudioClip.AudioReference",
      "音效",
      "选择施法时播放的声音。",
      "sound",
    );
    add(p + "AudioClip.Volume", "音量", "0 为静音，1 为原音量。", "decimal");
    add(
      p + "AudioClip.FadeTime",
      "过渡时间",
      "调整音量变化所需的时间。",
      "decimal",
    );
    add(
      p + "DelayTime",
      "开始前等待",
      "从演出开始到播放这一步的时间。",
      "decimal",
    );
    add(p + "Duration", "持续时间", "这段特效持续多久。", "decimal");
    for (const [k, n, h] of [
      ["IsSelf", "在施法者身上播放", "关闭后在目标身上播放。"],
      [
        "UseFrameEffect",
        "使用逐帧动画",
        "开启时使用动画名称，关闭时使用特效资源。",
      ],
      ["PlayCenterPoint", "在目标中心播放", "多个目标共用一个中心点。"],
      ["UseSameFx", "沿用同一特效", "在中心位置播放相同的特效。"],
      ["IsLoop", "循环播放音效", "反复播放这段声音。"],
      ["StopOnBattleFinish", "战斗结束时停止", "战斗结束后停止循环播放。"],
    ])
      flag(p + k, n, h);
    resource(
      p + "FxPathReference",
      "角色特效",
      "选择播放在人物身上的特效。",
      "spellFx",
    );
    resource(
      p + "PointFxPathReference",
      "中心特效",
      "多名目标共用一个中心点时，可以单独选择特效。",
      "spellFx",
    );
    add(p + "FxPath", "旧版特效路径", "没有指定特效资源时使用原来的路径。");
    text(p + "EffectName", "逐帧动画", "填写动画资源名称。");
    text(p + "EffectAnimName", "播放动作", "选择这份动画中的动作名称。");
    add("SpritePath", "旧版法术图片", "保留旧文件中的图片路径。");
  } else {
    select("AttackEffectType", "目标能怎样应对", "启用自定义应对方式时生效。", [
      "可闪避或反击",
      "不可闪避",
      "不可反击",
      "不可闪避或反击",
    ]);
    add(
      "CustomSkillElementIconPath",
      "旧版行动图标",
      "原文件使用的行动栏图片路径。",
    );
    add("MonsterSkillIcon", "旧版敌方图标", "原文件使用的敌人战技图片路径。");
  }
  group("条件与目标");
  if (battle) {
    flag("IsOverrideName", "按条件更换战技名称", "启用后，游戏会根据战斗情况显示下方设置的名称。").optional = true;
    const overrides = list("OverrideNames", "战技名称规则", "优先使用符合条件且优先级最高的名称。没有条件时始终符合。", "", () => ({
      Priority: 0, Check: null, OverrideName: { InputText: "", TarKey: null, SheetKey: "", Characteristic: null },
    }));
    overrides.optional = true;
    overrides.initial = [];
    num("OverrideNames[].Priority", "优先级", "数值越大，游戏越先检查这一条。");
    loc("OverrideNames[].OverrideName", "显示名称", "满足这一条的条件时，战技显示这个名称。");
  }
  const show = list(magic ? "ShowCheckList" : "ShowCheck", "显示条件", "决定玩家什么时候能看到这项行动。");
  if (battle) {
    show.optional = true;
    show.initial = [];
  }
  any("AnyCheckReach");
  if (magic) {
    list("CheckList", "施放条件", "决定角色现在能否施放这个法术。");
    any("AnyLimitCheckReach");
  }
  flag(
    "UseWeaponSelectCount",
    "沿用武器的目标数量",
    "开启后按武器的每回合攻击次数决定可选数量，用枪时还受剩余子弹限制。关闭后使用目标上限。",
  );
  num("MaxSelectCount", "目标上限", "一次行动最多选择多少个目标。");
  flag(
    "UseItemTargetType",
    "沿用物品目标",
    "开启后沿用物品能选中的对象。需要为招式单独选目标时请关闭。",
  );
  list("TargetSelectDatas", "选择目标", "为不同情况指定可选目标。", "", () => ({
    Checks: [],
    TargetType: 2,
    TargetId: 0,
    UseWeaponTargetType: false,
    RandomSelectTarget: false,
    CanChooseDeathRole: false,
  }));
  const t = "TargetSelectDatas[].";
  list(t + "Checks", "适用条件", "满足条件时，按这一条的设置选择目标。");
  select(t + "TargetType", "目标范围", "选择能作用于哪些角色。", [
    "无",
    "自身",
    "单个敌人",
    "所有敌人",
    "随机敌人",
    "全体友方",
    "随机友方",
    "单个友方",
    "任意单人",
    "随机角色",
    "所有角色",
    "指定人物",
    "除自己外的单个友方",
    "除自己外的任意单人",
  ]);
  link(
    t + "TargetId",
    "指定人物",
    "目标范围选“指定人物”时，只有这里选定的人物才是目标。",
    "person",
  );
  flag(
    t + "UseWeaponTargetType",
    "沿用武器目标",
    "开启后以武器的目标范围为准。",
  );
  flag(t + "RandomSelectTarget", "打乱顺序", "随机选择目标时打乱候选顺序。");
  flag(t + "CanChooseDeathRole", "允许选择死亡角色", "适用于复活等效果。");

  group("检定与伤害");
  flag(
    "NeedDice",
    "需要检定",
    "开启后掷骰判断结果。关闭后跳过这项检定，招式仍受使用条件限制。",
  );
  select(
    "DiceType",
    "检定方式",
    "普通检定看使用者的结果。对抗检定还要设置目标用什么属性或技能来应对。",
    ["无", "普通", "对抗"],
  );
  select(
    "DiceCheckType",
    "多目标检定",
    "为每个目标单独投骰，或共用一次结果。",
    ["无", "逐个检定", "一起检定"],
  );
  select(
    "ResultCheckType",
    "结果判定",
    "选“任意成功”时有一次成功即可。选“全部成功”时每次都要通过。",
    ["无", "任意成功", "全部成功"],
  );
  num(
    "SkillValue",
    "技能值",
    "检定内容选“自定义”时使用这个基础值。实际检定还会受到角色理智变化等因素影响。",
  );
  const roll = (target) => ({
    CheckType: target ? 3 : 1,
    Attr: 0,
    ExtraAttr: target ? 118 : 0,
    Skill: target ? 0 : 101,
    UniteSkill: 0,
    TargetResult: target ? 4 : 2,
    IsOverrideCheck: false,
    OverrideCheckValue: 0,
    OverrideCheckString: null,
    CheckValueRatio: 1,
    TargetType: target ? 1 : 0,
  });
  block("DiceConfig", "检定配置", "分别设置使用者和目标的检定。").initial = {
    SelfDiceData: roll(false),
    TargetDiceData: null,
  };
  for (const [k, n] of [
    ["SelfDiceData", "使用者"],
    ["TargetDiceData", "目标"],
  ]) {
    const p = "DiceConfig." + k;
    block(p, n + "检定", "选择" + n + "使用的属性或技能。").initial = roll(
      k === "TargetDiceData",
    );
    select(p + ".CheckType", "检定内容", "选择需要检定的项目。", [
      "无",
      "技能",
      "基础属性",
      "额外属性",
      "自定义",
      "联合技能",
    ]);
    select(p + ".Attr", "基础属性", "按基础属性检定时使用。", heroAttrs);
    select(p + ".ExtraAttr", "额外属性", "按额外属性检定时使用。", extraAttrs);
    select(p + ".Skill", "检定技能", "选择参与检定的技能。", skills);
    select(
      p + ".UniteSkill",
      "联合技能",
      "第二项技能的数值与主技能相加，结果受主技能上限限制。单项检定选“无”。",
      skills,
    );
    select(p + ".TargetResult", "目标结果", "指定期望的检定结果。", [
      "无",
      "大成功",
      "成功",
      "大失败",
      "失败",
      "困难成功",
    ]);
    flag(
      p + ".IsOverrideCheck",
      "覆盖检定值",
      "开启后用下方指定的数值代替角色本身的数值，再应用检定倍率。",
    );
    num(
      p + ".OverrideCheckValue",
      "指定数值",
      "开启覆盖后填写大于 0 的检定值。填 0 不会替换原来的数值。",
    );
    add(
      p + ".CheckValueRatio",
      "检定倍率",
      "例如原值是 60，填 0.5 就按 30 检定。填 1 保持原值，最终数值仍受上下限约束。",
      "decimal",
    );
  }
  flag(
    "NeedDamage",
    "造成伤害",
    "开启后计算这次行动的伤害。只想施加状态时，可以关闭这里并在效果组里添加状态。",
  );
  if (battle)
    for (const [key, n, help] of [
      [
        "UseWeaponDiceConfig",
        "沿用武器检定",
        "开启后按武器的检定技能来掷骰。想单独设置这招的检定时请关闭。",
      ],
      [
        "IgnoreSelfDice",
        "忽略自身检定",
        "跳过出招者的掷骰。目标是否需要掷骰由下一项决定。",
      ],
      [
        "IgnoreTargetDice",
        "忽略目标检定",
        "目标不用掷骰应对这招。出招者的检定单独设置。",
      ],
      [
        "UseWeaponDamage",
        "沿用武器伤害",
        "开启后使用装备的武器计算伤害。想让这招使用自己的伤害数值时请关闭。",
      ],
      [
        "DirectDamage",
        "直接伤害",
        "开启后普通伤害也会忽略护甲。关闭后按伤害类型决定是否计算护甲。",
      ],
      [
        "DisableOffhandWeapon",
        "禁用副手武器",
        "这招只让主手武器参与。关闭后才允许使用副手武器。",
      ],
      [
        "UseWeaponAttackEffectType",
        "沿用武器的应对规则",
        "由使用的武器决定目标能怎样应对这次攻击。",
      ],
      [
        "UseCustomAttackEffectType",
        "自定义应对方式",
        "开启后在“目标能怎样应对”里为这招单独选择应对方式。",
      ],
      [
        "UseThrowItemEffectType",
        "沿用投掷物的应对规则",
        "投掷时，由扔出去的物品决定目标能怎样应对。",
      ],
    ])
      flag(key, n, help);
  select("DamageValueType", "伤害取值", "随机取值或取最高伤害。", [
    "无",
    "随机",
    "最大值",
  ]);
  flag(
    "IsCritical",
    "致命一击",
    "开启后，游戏按目标的生命上限再加 1 点计算这次伤害。关闭后按常规规则计算。",
  );
  add(
    "DamageRatio",
    "伤害倍率",
    "填 1 保持原伤害，填 2 按两倍计算。护甲等因素还会影响最终扣血。",
    "decimal",
  );
  block(
    "CustomDamage",
    "自定义伤害",
    "在这里填写技能本身的伤害类型和数值，例如固定伤害或掷骰决定的伤害。",
  ).initial = {
    DamageType: 0,
    AttackType: 3,
    AddAttrs: [],
    Value: "1",
    DB_Bonus: 0,
    WithSuckBlood: false,
    SuckBloodRatio: 0,
    UseCommonEffect: false,
    CommonEffectId: 1,
    EffectShow: { Duration: 0, EffectShows: [] },
    IsDirectDeath: false,
    IsNotBlock: false,
  };
  select("CustomDamage.DamageType", "伤害类型", "选择造成哪种伤害。", [
    "普通",
    "爆炸",
    "魔法",
  ]);
  select("CustomDamage.AttackType", "攻击距离", "选择近战或远程。", [
    "无",
    "近战",
    "远程",
    "两者均可",
  ]);
  add(
    "CustomDamage.Value",
    "伤害值",
    "填 5 表示固定 5 点。填 1D6 表示掷一次六面骰，得到 1 到 6 点。",
    "dice",
    "",
    "string|null",
  );
  flag("CustomDamage.WithSuckBlood", "吸血", "按造成的伤害回复生命。");
  flag("CustomDamage.UseCommonEffect", "使用通用伤害演出", "开启后播放指定的通用演出。关闭后，可以单独编辑这次伤害的演出。");
  num("CustomDamage.CommonEffectId", "通用演出编号", "填写要播放的通用演出编号。其他战技的演出不会改变。");
  block("CustomDamage.EffectShow", "伤害演出", "设置造成伤害时播放的动作、特效和声音。");
  add(
    "CustomDamage.SuckBloodRatio",
    "吸血比例",
    "开启吸血后，填 0.2 可按伤害的 20% 回复生命。例如造成 30 点伤害就回复 6 点，不足 1 点的部分舍去。",
    "decimal",
  );
  group("触发效果");
  const key = magic ? "MagicEffectList" : "EffectList",
    p = key + "[].";
  list(
    key,
    "效果组",
    "先选择触发时机，再添加条件和实际效果。",
    ".Trigger",
    (Trigger) => ({
      Trigger,
      EffectChecks: [],
      EffectOption: [],
      AnyCheckReach: false,
    }),
  );
  select(
    p + "Trigger",
    "触发时机",
    "什么时候检查并执行这组效果。",
    skillTriggers,
  );
  any(p + "AnyCheckReach");
  ui.eventTargets("battle", "skill", "magic", "item");
  list(p + "EffectChecks", "触发条件", "在选定的触发时机检查这些条件。");
  list(p + "EffectOption", "执行效果", "满足触发条件后执行这些效果。");
  group("角色绑定");
  flag(
    "BindingCharacter",
    "绑定人物",
    "开启后限制哪些人物可以获得这项能力。关闭后不按人物身份筛选。",
  );
  flag(
    "BindingHero",
    "绑定主角",
    "绑定人物时，开启这项还要求角色是主角。请确认主角也符合人物限制。",
  );
  link(
    "BindingCharacterId",
    "绑定人物",
    "单人绑定时，选择能获得这项能力的人物。其他人不会因为这项设置自动学会它。",
    "person",
  );
  if (battle) {
    flag(
      "BindingCharacters",
      "绑定多个人物",
      "开启后按下方列表筛选，符合其中一项即可。关闭后按单个人物筛选。",
    );
    list("BindingDataList", "关联列表", "分别选择普通人物或伙伴。", "", () => ({
      IsPartner: false,
      CharacterId: 0,
      PartnerId: 0,
    }));
    flag(
      "BindingDataList[].IsPartner",
      "使用伙伴",
      "开启后读取伙伴，关闭后读取人物。",
    );
    link(
      "BindingDataList[].CharacterId",
      "人物",
      "关闭“使用伙伴”后，选择允许获得这招的普通人物。",
      "person",
    );
    link(
      "BindingDataList[].PartnerId",
      "伙伴",
      "开启“使用伙伴”后，选择允许获得这招的伙伴。",
      "partner",
    );
  }
}
