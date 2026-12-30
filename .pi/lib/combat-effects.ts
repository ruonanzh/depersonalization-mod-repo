import { newGameType } from "./editor-types.ts";
import { emptyCheckSelection } from "./check-select.ts";

// Each family is a distinct ES3 base class. Never copy an action between families.
const targetData = {
  SpecificTagData: { Tags: [], Not: false },
  CharacterIds: [],
  IncludeDeath: false,
  BuffId: 0,
};
// MOD.BaseBuffOption.EBuffOptionTargetType, Steam 27670744.
const buffActionTargets = [
  "状态持有者",
  "所有友方",
  "所有敌方",
  "全部角色",
  "所有友方（含随行）",
  "玩家以外的友方（含随行）",
  "玩家",
  "按人物标签选择",
  "指定人物",
  "已标记的人物",
  "当前战技的目标",
  "前面筛选出的人物",
  "所有友方（忽略魅惑）",
  "所有敌方（忽略魅惑）",
  "当前行动的人物",
  "随机一名未倒下的敌人",
  "本次攻击者",
  "本次行动的检定目标",
  "本次受击者",
  "敌我随机一人（含自己）",
  "最前方的友方",
  "指定状态层数最高的敌人",
  "指定状态层数最低的敌人",
  "玩家以外的友方（不含随行）",
  "自身以外的友方（含随行）",
  "随机一名敌人",
  "本回合尚未行动的敌人",
  "自身以外的友方（不含随行）",
  "随机一名未倒下的友方",
  "抓取者",
  "施加此状态的人物",
  "从筛选结果中随机选一人",
];
export function buffTargetFields({ TargetType }) {
  if (TargetType === 7) return ["SpecificTagData"];
  if (TargetType === 8) return ["CharacterIds"];
  if (TargetType === 21 || TargetType === 22) return ["BuffId"];
  return [1, 2, 3, 4, 5, 12, 13, 23, 24, 26, 27, 29].includes(TargetType)
    ? ["IncludeDeath"]
    : [];
}
const changeStatus = {
  ChangeType: 1,
  BuffId: 0,
  LayerValue: 1,
  IgnoreLayerChangeOnFirstRound: false,
};
const diceResults = ["无", "大成功", "成功", "大失败", "失败", "困难成功"];
export function diceConditions({ list, add, choice, explore }, p) {
  list(p, "检定结果", "指定需要检查的项目和投骰结果。", "", () => ({
    Attr: 0,
    IncludeAllAttr: false,
    CheckSkill: 0,
    IncludeAllSkill: false,
    ExtraAttr: 0,
    IncludeAllExtraAttr: false,
    IncludeCustomSkill: false,
    CheckResult: 2,
  }));
  for (const [key, name, values] of [
    ["Attr", "基础属性", heroAttrs],
    ["ExtraAttr", "额外属性", extraAttrs],
    ["CheckSkill", "检定技能", { 0: "无", ...explore }],
    ["CheckResult", "所需结果", diceResults],
  ])
    choice(
      p + "[]." + key,
      name,
      key === "CheckResult"
        ? "例如选“成功”时要匹配成功的检定。选“无”时只看检定项目，不限制结果。"
        : "选择哪项" + name + "的检定可以触发这条规则。选“无”可跳过这一类。",
      "dice" + key,
      values,
    );
  for (const [k, n] of Object.entries({
    IncludeAllAttr: "所有基础属性",
    IncludeAllSkill: "所有技能",
    IncludeAllExtraAttr: "所有额外属性",
    IncludeCustomSkill: "自定义技能",
  }))
    add(p + "[]." + k, "包含" + n, "开启后将" + n + "纳入检查。", "toggle");
}
export function attributeChanges(
  { list, add, block, choice, explore, buff },
  p,
) {
  const variable = () => ({ Type: 0, Value: null, IsRatio: false, Ratio: 0 }),
    dice = () => ({ Type: 0, ChangeAll: false, IsTemp: false, Value: 0 }),
    diceRow = () => ({
      ExploreSkill: dice(),
      HeroAttribute: dice(),
      ExtraAttribute: dice(),
    });
  const group = list(
    p,
    "属性变化",
    "每项设置要改变的属性和变化量。",
    "",
    () => {
      return {
        IsTrackSource: false,
        RoleAttr: variable(),
        RoleExAttr: variable(),
        RoleSkill: variable(),
        RoleSystemAttr: variable(),
        ExDiceData: diceRow(),
      };
    },
  );
  add(
    p + "[].IsTrackSource",
    "跟踪来源",
    "需要区分不同来源的加成时开启。关闭后，游戏会忽略这次变化的来源。",
    "toggle",
  );
  for (const [k, n, opts] of [
    ["RoleAttr", "基础属性", heroAttrs],
    ["RoleExAttr", "额外属性", extraAttrs],
    ["RoleSkill", "技能", { 0: "无", ...explore }],
    [
      "RoleSystemAttr",
      "系统属性",
      [
        "无",
        "理智检定失败倍数",
        "信念回复理智",
        "理智上限",
        "大成功边界",
        "大失败边界",
        "允许进食",
        "虚弱上限",
        "崩溃上限",
        "解锁性格所需精神值",
        "重掷额外消耗的幸运",
        "精神正常上限",
        "反击次数",
        "追击次数",
        "允许治疗",
        "允许偷窃、搜身和搜索战利品",
        "允许触发信念效果",
        "状态免疫生效",
        "伤害免疫生效",
        "减伤生效",
      ],
    ],
  ]) {
    const key = p + "[]." + k;
    block(key, n, "设置" + n + "的变化。");
    list(key + "s", n + "列表", "每行调整一项" + n + "。", "", variable);
    for (const path of [key, key + "s[]"]) {
      choice(
        path + ".Type",
        n + "名称",
        "选择受影响角色的哪一项" + n + "要改变。选“无”时跳过这一项。",
        k,
        opts,
      );
      add(
        path + ".Value",
        "变化量",
        "关闭“按比例调整”时生效。填 5 增加 5 点，填 -5 减少 5 点。",
        "text",
      ).optional = buff;
      add(
        path + ".IsRatio",
        "按比例调整",
        "开启后按当前数值和下方比例计算变化量。关闭后直接使用上方的变化量。",
        "toggle",
      ).optional = buff;
      add(
        path + ".Ratio",
        "调整比例",
        "填 1.1 增加约 10%，填 0.9 减少约 10%，填 1 不变。游戏会把变化量向下取整。",
        "decimal",
      ).optional = buff;
    }
  }
  {
    const at = p + "[].ExDiceData";
    block(at, "额外骰", "分别设置技能和属性的额外骰。");
    list(at + "s", "额外骰列表", "分别设置技能和属性的额外骰。", "", diceRow);
    for (const path of [at, at + "s[]"])
      for (const [k, n, opts] of [
        ["ExploreSkill", "技能", { 0: "无", ...explore }],
        ["HeroAttribute", "基础属性", heroAttrs],
        ["ExtraAttribute", "额外属性", extraAttrs],
      ]) {
        const sub = path + "." + k;
        block(sub, n, "设置" + n + "检定的额外骰。");
        choice(
          sub + ".Type",
          n,
          "选择要调整的" + n + "。",
          "diceFor" + k,
          opts,
        );
        add(
          sub + ".ChangeAll",
          "应用到所有" + n,
          "开启后不限制为选中的一项。",
          "toggle",
        );
        add(sub + ".IsTemp", "临时生效", "指定这次检定使用临时骰。", "toggle");
        add(sub + ".Value", "额外骰数量", "填写要调整的骰子个数。", "integer");
      }
  }
  return group;
}
// These native checks share the three selectors, but belong to distinct lists.
const filterDefaults = {
  FilterType: 1,
  RoleFilter: { RoleFilter: [] },
  SelfItemFilter: { ItemFilter: [] },
  SelfTraitFilter: { TraitFilter: [] },
  CompareType: 4,
  CompareValue: 1,
};
const actionTemplates = {
  buffCheck: [
    ["MOD.Buff_BattleRoundCheck", "比较战斗回合", { CompareType: 2, Value: 1 }],
    ["MOD.Buff_InSceneCheck", "检查是否战斗中", { IsInBattle: true }],
    [
      "MOD.Buff_LayerCheck",
      "检查状态层数",
      { IsSelf: true, BuffId: 0, CompareType: 4, Value: 1 },
    ],
    ["MOD.Buff_SelfBuffCheck", "自身携带状态", { BuffId: 0, Not: false }],
  ],
  buffAction: [
    [
      "MOD.Buff_ChangeItemOption",
      "增减物品",
      {
        TargetType: 0,
        TargetAddData: targetData,
        ChangeType: 1,
        ItemIds: [],
        AddProcessItem: false,
        SourceKey: null,
      },
    ],
    [
      "MOD.Buff_BuffLayerOption",
      "修改状态层数",
      {
        IsSelf: true,
        TargetType: 0,
        TargetAddData: targetData,
        BuffId: 0,
        LayerCount: { Value: "1" },
        ChangeToSpecLayer: false,
        SpecLayer: 1,
        IgnoreLayerChangeOnFirstRound: false,
        SourceKey: null,
      },
    ],
    [
      "MOD.Buff_RoleAttrOption",
      "调整人物属性",
      {
        TargetType: 0,
        TargetAddData: targetData,
        IsBuffLayer: false,
        ChangeByBuffLayerChange: false,
        Datas: [],
        CannnotRecoverOnRemove: false,
        IsRemove: false,
        SourceKey: null,
      },
    ],
    [
      "MOD.Buff_CheckOption",
      "按条件分支",
      {
        CheckList: [],
        SatisfyAny: false,
        SuccessList: [],
        FailList: [],
        SourceKey: null,
      },
    ],
    [
      "MOD.Buff_BuffChangeOption",
      "增减状态",
      {
        ChangeType: 1,
        BuffId: 0,
        TargetType: 0,
        TargetAddData: targetData,
        IsSelf: false,
        SourceKey: null,
      },
    ],
  ],
  careerCheck: [
    [
      "MOD.Career_ValueCheck",
      "比较成长记录",
      { ValueType: 1, CompareType: 4, CompareValue: 1, Id: null },
    ],
    [
      "MOD.Career_InSceneCheck",
      "检查是否战斗中",
      { IsInBattle: true, Id: null },
    ],
    [
      "MOD.Career_DiceResultCheck",
      "检查投骰结果",
      {
        DiceCheckElements: [],
        CheckDiceType: false,
        DiceType: 0,
        CheckIsCompare: false,
        CompareResult: 0,
        Id: null,
      },
    ],
    [
      "MOD.Career_ItemUsageCheck",
      "检查使用物品",
      {
        CheckItemId: true,
        Itemid: 0,
        CheckUsageTargets: false,
        HaveAlly: false,
        Id: null,
      },
    ],
    [
      "MOD.Career_SanStateCheck",
      "检查精神状态",
      { State: 1, Not: false, Id: null },
    ],
    [
      "MOD.Career_BuffChangeCheck",
      "检查状态变化",
      {
        CheckBuffId: true,
        BuffId: 0,
        CheckBuffEffectType: false,
        BuffEffectType: 0,
        CheckBuffChangeType: false,
        IsAdd: false,
        CheckBuffLayerChangeType: false,
        IsAddLayer: false,
        CheckChangeTarget: false,
        IsAlly: false,
        Id: null,
      },
    ],
    ["MOD.Career_FilterCheck", "筛选并比较数量", { ...filterDefaults, Id: null }],
  ],
  careerAction: [
    [
      "MOD.Career_BuffChangeOption",
      "改变状态或层数",
      { ...changeStatus, TargetType: 0, SourceKey: null },
    ],
    [
      "MOD.Career_ItemChangeOption",
      "增减或抽取物品",
      {
        ChangeType: 1,
        ItemIds: [],
        AddByRandomPool: false,
        RandomItemIds: [],
        RandomCount: 1,
        SourceKey: null,
      },
    ],
    [
      "MOD.Career_RoleAttrChange",
      "调整人物属性",
      { TargetType: 0, Datas: [], IsRemove: false, SourceKey: null },
    ],
    [
      "MOD.Career_RoleRecordOption",
      "管理角色记录",
      { IsAddRecord: true, Key: "", Count: 0, Value: 0, SourceKey: null },
    ],
    [
      "MOD.Career_CheckOption",
      "按条件分支",
      {
        Checks: [],
        SatisfyAny: false,
        SuccessOpts: [],
        FailOpts: [],
        SourceKey: null,
      },
    ],
    [
      "MOD.Career_TriggerRoleConceptTraitOption",
      "触发信念特质",
      { SourceKey: null },
    ],
  ],
  traitAction: [
    ["MOD.TraitEvent.ActiveBuffOption", "激活状态", { BuffId: 0 }],
    [
      "MOD.TraitEvent.CheckOption",
      "按条件分支",
      { Checks: [], AnyReach: false, CheckSkill: 0, SuccessOpts: [], FailOpts: [] },
    ],
    [
      "MOD.TraitEvent.ChangeRoleValueDataOption",
      "调整人物属性",
      { TargetType: 1, Datas: [], IsRemove: false },
    ],
    [
      "MOD.TraitEvent.AddRandomItemOption",
      "随机获得物品",
      { AddCount: 1, ItemPool: [] },
    ],
    ["MOD.TraitEvent.TraitToGameOption", "执行剧情步骤", { Opts: [] }],
  ],
  mythAction: [
    [
      "MOD.MythicalItemEven.AddExtraOption",
      "获得物品",
      { ItemList: [], _baseKey: null },
    ],
    [
      "MOD.MythicalItemEven.AddBuff_MythicalItemOption",
      "获得状态",
      { BuffList: [], _baseKey: null },
    ],
    [
      "MOD.MythicalItemEven.AddMagicOption",
      "获得法术",
      { MagicPool: [], _baseKey: null },
    ],
  ],
  exploreCheck: [
    [
      "Initiative_BuffCheck",
      "检查状态",
      {
        BuffId: 0,
        CheckBuffType: false,
        BuffType: 0,
        BuffEffectType: 0,
        CheckAllAlly: false,
        IsExist: true,
      },
    ],
    ["Initiative_ConvertToGameBranchCheck", "检查剧情条件", { Check: null }],
  ],
  exploreAction: [
    [
      "BuffChangeInitiativeOption",
      "改变状态或层数",
      {
        ...changeStatus,
        RemoveSpecificTypeBuff: false,
        BuffType: 0,
        BuffEffectType: 0,
        ChangeRoomActiveNpcBuff: false,
      },
    ],
    ["Initiative_ConvertToGameOption", "执行剧情步骤", { Opts: [] }],
    [
      "CheckSelectInitiativeOption",
      "选择技能检定",
      {
        Data: emptyCheckSelection(),
        TargetChecks: [],
        EnableSelectRole: false,
        IsCanBack: true,
        IsOnlyHero: true,
        ResultData: {
          IgnoreGreatResult: false,
          GreatSuccessOpts: [], DiffSuccessOpts: [], SuccessOpts: [],
          FailOpts: [], GreatFailOpts: [],
        },
      },
    ],
  ],
  battleCheck: [
    [
      "BattleSkillEvent.BuffCheck",
      "检查状态",
      { Id: 0, IsExit: true, IsTarget: false },
    ],
    ["BattleSkillEvent.ConvertToGameBranchCheck", "检查剧情条件", { Check: null }],
    ["BattleSkillEvent.FilterCheck", "筛选并比较数量", filterDefaults],
  ],
  battleAction: [
    [
      "BattleSkillEvent.BuffChangeOption",
      "改变状态或层数",
      { ...changeStatus, TargetType: 1 },
    ],
    [
      "BattleSkillEvent.ChangeValueOption",
      "改变属性",
      {
        Attribute: 0,
        ExtraAttribute: 101,
        Skill: 0,
        TargetType: 0,
        IsTemp: false,
        Value: "1",
        IsTrackSource: false,
      },
    ],
    ["BattleSkillEvent.ConvertToGameOption", "执行剧情步骤", { Opts: [] }],
  ],
};
export const heroAttrs = {
  0: "无",
  1: "力量",
  2: "敏捷",
  3: "智力",
  4: "意志",
  6: "体质",
};
export const extraAttrs = {
  0: "无",
  101: "生命",
  102: "理智",
  103: "魔法值",
  104: "伤害加值",
  106: "金币",
  107: "子弹",
  108: "幸运",
  112: "护甲",
  113: "生命恢复",
  114: "魔法恢复",
  117: "零件",
  118: "闪避",
  119: "速度",
  120: "月光石",
};
const battleTargets = [
  "使用者",
  "选中的目标",
  "所有友方",
  "所有敌方",
  "当前检定对象",
  "选中目标之外的随机敌人",
  "选中目标之外的友方",
  "被抓取的角色",
];
export function typedEntries(list, p, n, templates, check = false) {
  const row = list(
    p,
    n,
    check
      ? "在这里决定什么时候可以触发。先选择条件类型，再点添加，填好要检查的内容。"
      : "在这里决定触发后发生什么。游戏从上到下执行，可以用上移、下移改变顺序。",
    "",
    (key, v) => {
      const template =
        key === undefined
          ? templates[0]
          : templates.find(([tag]) => tag === key);
      if (template)
        return {
          __type: newGameType(template[0], v?.__type),
          ...structuredClone(template[2]),
        };
    },
  );
  row.templates = Object.fromEntries(
    templates.map(([tag, label]) => [tag, label]),
  );
  return row;
}
export function registerEffectList(ui, p, n, family, nested = false) {
  const { list, add, block, choice, ref, refs, explore, numbers } = ui;
  const templates = actionTemplates[family].filter(
      ([type]) => !nested || !type.endsWith("_CheckOption"),
    ),
    check = family.endsWith("Check"),
    root = p + "[].";
  const entry = typedEntries(list, p, n, templates, check);
  if (family === "traitAction") {
    typedEntries(list, root + "Checks", "分支条件", [
      ["MOD.TraitEvent.Trait_FilterCheck", "筛选并比较数量", filterDefaults],
    ], true).variant = "MOD.TraitEvent.CheckOption";
    add(root + "AnyReach", "满足任意条件", "开启后满足一项就能通过。关闭时要满足全部条件。", "toggle");
    const skill = choice(root + "CheckSkill", "追加技能检定", "满足条件后，还要通过这项检定。选择“无”可直接通过。",
      "traitCheckSkill", { 0: "无", ...explore });
    skill.optional = true;
    skill.variant = "MOD.TraitEvent.CheckOption";
    typedEntries(list, root + "SuccessOpts", "满足时执行", templates);
    typedEntries(list, root + "FailOpts", "不满足时执行", templates);
  }
  if (family === "battleCheck" && p === "ShowCheck") {
    entry.initial = [];
    entry.optional = true;
  }
  if (family === "buffCheck" || family === "careerCheck")
    add(
      root + "IsInBattle",
      "战斗中",
      "开启时要求正在战斗，关闭时要求处于战斗外。",
      "toggle",
    );
  if (
    !check &&
    ["buffAction", "careerAction", "traitAction"].includes(family)
  ) {
    attributeChanges(ui, root + "Datas");
    const remove = add(root + "IsRemove", "移除已有变化", "移除之前添加的调整。", "toggle");
    if (family === "traitAction") {
      remove.optional = true;
      remove.variant = "MOD.TraitEvent.ChangeRoleValueDataOption";
    }
  }
  if (!nested && (family === "careerAction" || family === "buffAction")) {
    const career = family === "careerAction";
    add(
      root + "SatisfyAny",
      "满足任意条件",
      "开启后只要一项符合就执行“满足时执行”。关闭后需要全部符合，否则执行“不满足时执行”。",
      "toggle",
    );
    registerEffectList(
      ui,
      root + (career ? "Checks" : "CheckList"),
      "分支条件",
      career ? "careerCheck" : "buffCheck",
      true,
    );
    for (const [suffix, title] of [
      ["Success", "满足时执行"],
      ["Fail", "不满足时执行"],
    ])
      registerEffectList(
        ui,
        root + suffix + (career ? "Opts" : "List"),
        title,
        family,
        true,
      );
  }
  const opt = (k, name, h, values) =>
    choice(root + k, name, h, family + k, values);
  const flag = (k, name, h) => add(root + k, name, h, "toggle");
  const num = (k, name, h) => add(root + k, name, h, "integer");
  const compare = ["小于", "不超过", "等于", "大于", "不低于"];
  if (family === "buffCheck") {
    flag("IsSelf", "检查当前状态", "关闭后可指定另一个状态。");
    opt("CompareType", "比较方式", "比较当前回合或状态层数与指定数字。", [
      ...compare,
      "不等于",
    ]);
    num(
      "Value",
      "比较数量",
      "例如选择等于并填 3，表示第三回合或三层。",
    ).variant = ["MOD.Buff_BattleRoundCheck", "MOD.Buff_LayerCheck"];
  }
  if (family === "careerCheck") {
    diceConditions(ui, root + "DiceCheckElements");
    flag("CheckDiceType", "限定检定方式", "只检查指定方式的检定。");
    opt("DiceType", "检定方式", "选择需要检查的投骰方式。", [
      "无",
      "普通",
      "对抗",
    ]);
    flag("CheckIsCompare", "对抗检定", "按对抗检定结果判断。");
    opt("CompareResult", "对抗结果", "选择对抗需要达到的结果。", diceResults);
    flag("CheckItemId", "限定使用的物品", "仅检查下方物品。");
    ref(root + "Itemid", "指定物品", "选择使用哪种物品时满足条件。", "item");
    opt("ValueType", "统计内容", "选择要比较的成长记录。", [
      "无",
      "角色完成模组数",
      "总完成模组数",
      "已解锁神话投影数",
      "已解锁伙伴数",
      "达成结局数",
    ]).variant = templates[0][0];
    opt("CompareType", "比较方式", "将实际结果与填写的数字比较。", compare);
    num("CompareValue", "比较值", "例如选择不低于并填 3，达到三次就满足。");
    opt("State", "精神状态", "选择角色需要处于的精神状态。", [
      "正常",
      "充沛",
      "衰弱",
      "衰竭",
    ]);
    for (const [k, name] of Object.entries({
      CheckBuffId: "限定状态",
      CheckBuffEffectType: "限定增益或减益",
      CheckBuffChangeType: "限定获得或失去",
      IsAdd: "获得状态",
      CheckBuffLayerChangeType: "限定层数变化",
      IsAddLayer: "层数增加",
      CheckChangeTarget: "限定变化对象",
      IsAlly: "友方目标",
    }))
      flag(k, name, "开启后按「" + name + "」检查这次状态变化。");
  }
  if (check) {
    flag("Not", "反向判断", "开启后，原来不满足时才算通过。");
    if (family === "battleCheck") {
      ref(
        root + "Id",
        "要检查的状态",
        "选择施法者或目标需要携带的状态。",
        "buff",
      ).variant = "BattleSkillEvent.BuffCheck";
      flag("IsExit", "需要携带", "关闭时要求没有该状态。");
      flag("IsTarget", "检查目标", "关闭时检查使用者自身。");
    }
    if (family === "exploreCheck") {
      flag(
        "IsExist",
        "需要携带",
        "开启后要找到符合要求的状态，关闭后要在检查范围内找不到这种状态。",
      );
      flag(
        "CheckAllAlly",
        "检查所有友方",
        "开启后检查全队，只要一人携带就算找到。关闭后只检查当前角色。",
      );
      flag(
        "CheckBuffType",
        "按状态类别检查",
        "开启后按状态类型和性质查找，例如任意减益。关闭后只查指定的状态。",
      );
    }
  } else {
    if (
      ["careerAction", "battleAction", "buffAction", "exploreAction"].includes(
        family,
      )
    ) {
      opt("ChangeType", "修改方式", "获得或移除所选内容。层数只对状态有效。", [
        "无",
        "获得",
        "移除",
        "修改状态层数",
      ]).variant = templates
        .filter(([, , v]) => "ChangeType" in v)
        .map(([k]) => k);
      flag(
        "IgnoreLayerChangeOnFirstRound",
        "首回合忽略层数变化",
        "开启后首回合不调整层数。",
      );
    }
    if (family === "careerAction") {
      flag(
        "IsAddRecord",
        "添加角色记录",
        "开启后把次数和数值累加到同名记录中。关闭后会删除整条记录。",
      );
      add(
        root + "Key",
        "记录名称",
        "使用与其他条件匹配的名称。",
        "text",
      ).variant = "MOD.Career_RoleRecordOption";
      num(
        "Count",
        "记录次数",
        "每次触发要增加的次数。例如原来是 2 次，填 1 后变成 3 次。",
      );
      add(
        root + "Value",
        "记录数值",
        "每次触发要累加的数值。它和次数分开记录，例如一次任务可以增加 10 点积分。",
        "decimal",
      ).variant = "MOD.Career_RoleRecordOption";
    }
    if (family === "careerAction")
      opt("TargetType", "影响对象", "选择谁受到这条职业效果的影响。选择所有友方或所有敌方时，按受到魅惑前的阵营判断。", [
        "自身",
        "所有友方",
        "所有敌方",
        "随机友方",
        "随机敌方",
      ]);
    if (family === "battleAction") {
      opt("TargetType", "影响对象", "选择实际受到影响的角色。", battleTargets);
      opt("Attribute", "基础属性", "选择要改变的基础属性。", heroAttrs);
      opt(
        "ExtraAttribute",
        "额外属性",
        "选择要改变的生命、理智等数值。",
        extraAttrs,
      );
      opt("Skill", "技能", "选择要改变的技能。", { 0: "无", ...explore });
      flag("IsTemp", "临时改变", "开启后只临时调整数值。");
      add(
        root + "Value",
        "变化量",
        "按原格式填写增加或减少的数值。",
        "text",
      ).variant = "BattleSkillEvent.ChangeValueOption";
    }
    if (family === "buffAction") {
      flag(
        "RecoverAfterAttackOnSuccess",
        "攻击结束后复活",
        "死亡前触发时，满足条件且确实死亡才复活。死亡后触发时，等攻击和追击结束再检查条件。",
      ).variant = ["MOD.Buff_CheckOption"];
      opt(
        "TargetType",
        "影响对象",
        "选择谁受到效果影响。选筛选结果时，先在条件里筛选人物。",
        buffActionTargets,
      ).refreshKey = "TargetAddData";
      const p = root + "TargetAddData";
      const target = block(p, "目标设置", "按上方选定的范围设置目标。");
      target.initial = targetData;
      target.childrenFor = buffTargetFields;
      refs(
        p + ".CharacterIds",
        "指定人物",
        "只选中列表里的人物。",
        "person",
      ).initial = [];
      ref(
        p + ".BuffId",
        "比较层数的状态",
        "按这个状态的层数选取敌人。",
        "buff",
      ).zeroUnset = true;
      add(
        p + ".IncludeDeath",
        "包含已倒下的人物",
        "开启后也会选中已倒下的人物。",
        "toggle",
      );
      const tags = p + ".SpecificTagData";
      block(tags, "人物标签", "选择要匹配的人物标签。").initial =
        targetData.SpecificTagData;
      list(tags + ".Tags", "标签列表", "按人物身上的标签选取目标。").initial =
        [];
      choice(tags + ".Tags[]", "标签", "选择一项人物标签。", "buffRoleTag", [
        "无",
        "可对话",
        "不可选为目标",
        "被魅惑",
        "不可燃运",
        "法术免疫",
        "旧日支配者和神话生物无法选中",
        "护甲失效",
        "可被抓取",
        "礼物盒角色",
        "忽略不可选定限制",
      ]);
      flag(
        "TargetAddData.SpecificTagData.Not",
        "排除这些标签",
        "开启后改为排除带有这些标签的人物。",
      );
      flag(
        "IsSelf",
        "使用当前状态",
        "修改层数或移除状态时使用触发事件的状态。",
      );
      block(root + "LayerCount", "层数变化", "设置增加或减少多少层。");
      add(
        root + "LayerCount.Value",
        "层数变化",
        "正数增加，负数减少。",
        "text",
      );
      flag(
        "ChangeToSpecLayer",
        "直接设置层数",
        "开启后填写最终层数，关闭后填写要增加或减少的层数。",
      );
      num("SpecLayer", "指定层数", "把层数设为这个数值。");
      flag("AddProcessItem", "获得加工产物", "只在加工成功的事件中使用。");
      block(
        root + "Damage",
        "伤害配置",
        "修改基础伤害，保留伤害类型和附加效果。",
      ).variant = ["MOD.Buff_DamageOption", "MOD.Buff_MultiSourceDamageOption"];
      add(
        root + "Damage.Value",
        "基础伤害",
        "按原有格式填写数值或骰式。",
        "text",
      );
    }
    if (family === "traitAction") {
      add(root + "UseCrazyTraitCount", "按疯狂特质的种类计数",
        "开启时只影响自身的系统属性。每有一种生效的疯狂特质，就计算一次下面的变化。");
      flag("LimitMinimum", "设定下限", "开启时，变化后的数值不会低于指定的下限。");
      num("MinimumValue", "最低值", "设定下限后，即使变化量很大，也会保留这个数值。");
      opt("TargetType", "影响对象", "选择特质影响的角色。", [
        "无",
        "自身",
        "所有友方",
        "自身以外的友方",
      ]).variant = "MOD.TraitEvent.ChangeRoleValueDataOption";
      num("AddCount", "获得数量", "从下方物品池中抽取几件物品。");
      refs(root + "ItemPool", "物品池", "选择可以抽到的物品。", "item");
    }
    if (family === "mythAction") {
      refs(root + "ItemList", "物品列表", "选择获得的物品。", "item");
      refs(root + "BuffList", "状态列表", "选择获得的状态。", "buff");
      refs(
        root + "MagicPool",
        "法术池",
        "列出角色可能学会的法术。触发时游戏从列表中抽取一个。",
        "magic",
      );
    }
  }
  if (["careerCheck", "exploreCheck", "exploreAction"].includes(family))
    opt("BuffEffectType", "状态性质", "区分增益、减益和中性状态。", [
      "无",
      "增益",
      "减益",
      "中性",
    ]);
  // Only expose fields that occur in this family of records.
  const common = {
    buffCheck: [
      "BuffId",
      "CharacterId",
      "ItemId",
      "TraitId",
      "ItemIds",
      "MonsterSkillId",
    ],
    buffAction: [
      "MinDamage",
      "DamageRatio",
      "BuffId",
      "ItemIds",
      "TraitId",
      "BattleSkillId",
      "MonsterSkillId",
      "MagicSkillId",
      "CharacterIds",
      "ItemId",
      "LayerValue",
      "CharacterId",
    ],
    careerCheck: ["CharacterId", "BuffId"],
    careerAction: [
      "BuffId",
      "LayerValue",
      "ItemIds",
      "RandomItemIds",
      "RandomCount",
      "AddByRandomPool",
    ],
    traitAction: ["BuffId", "RandomCount", "TraitId", "ItemId"],
    mythAction: [],
    exploreCheck: ["BuffId"],
    exploreAction: [
      "BuffId",
      "LayerValue",
      "DamageRatio",
      "ItemIds",
      "RandomItemIds",
      "AddByRandomPool",
    ],
    battleCheck: ["CharacterId"],
    battleAction: [
      "BuffId",
      "LayerValue",
      "ItemId",
      "BattleSkillId",
      "MonsterSkillId",
      "MagicSkillId",
      "DamageRatio",
      "CharacterId",
    ],
  }[family];
  const uses = {
    BuffId: "选择要处理的状态。增减状态时，再用修改方式和层数指定如何改变它。",
    BattleSkillId: "选择这条效果涉及的我方招式。敌人的招式请在敌方战技中选。",
    MonsterSkillId:
      "从敌方战技中选择要用的招式。要改变伤害或目标，请打开对应的战技。",
    MagicSkillId: "选择这条效果使用的法术。要改变法术本身，请打开对应的法术。",
    ItemId: "选择这条效果涉及的物品。增减物品时，获得还是扣除由当前效果决定。",
    TraitId: "选择要改变的特质。要修改特质本身的效果，请打开对应的特质。",
    CharacterId: "选择这条效果指定的人物。同名人物可以按编号区分。",
    ItemIds:
      "逐项列出要获得或移除的物品。使用固定列表时，游戏会依次处理每一项。",
    RandomItemIds:
      "把可以抽中的物品放在这里。开启随机抽取后，游戏从这个列表中选取物品。",
    CharacterIds: "列出可以被召唤或标记的人物。具体用途取决于当前效果。",
  };
  const usage = (key, label) =>
    check
      ? "选择要检查的" +
        label +
        "。这里只判断条件是否满足，实际变化由后续效果决定。"
      : uses[key];
  for (const [k, label, target] of [
    ["BuffId", "关联状态", "buff"],
    ["BattleSkillId", "角色战技", "battle"],
    ["MonsterSkillId", "敌方战技", "skill"],
    ["MagicSkillId", "法术", "magic"],
    ["ItemId", "道具", "item"],
    ["TraitId", "特质", "trait"],
    ["CharacterId", "角色", "person"],
  ])
    if (common.includes(k))
      ref(root + k, label, usage(k, label), target).zeroUnset = true;
  for (const [k, label, target] of [
    ["ItemIds", "道具列表", "item"],
    ["RandomItemIds", "随机物品池", "item"],
    ["CharacterIds", "人物列表", "person"],
  ])
    if (common.includes(k)) refs(root + k, label, usage(k, label), target);
  numbers(
    [
      ["RandomCount", "抽取数量", "从物品池抽取的数量。"],
      ["LayerValue", "层数", "这条效果涉及的状态层数。"],
      ["MinDamage", "最低伤害", "这次伤害的下限。"],
    ]
      .filter(([k]) => common.includes(k))
      .map(([k, ...rest]) => [root + k, ...rest]),
  );
  if (common.includes("DamageRatio"))
    add(root + "DamageRatio", "伤害倍率", "例如 1 表示原来的伤害。", "decimal");
  if (common.includes("AddByRandomPool"))
    add(
      root + "AddByRandomPool",
      "随机抽取",
      family === "careerAction"
        ? "开启后按抽取数量从物品池随机选择，可能重复。关闭后使用固定道具列表。"
        : "开启后从物品池随机选一件，关闭后使用固定道具列表。",
      "toggle",
    );
  // Only a matching Buff template owns the old inline controls. For example,
  // DisableBuffOption.Datas contains disabled statuses, not attribute changes.
  if (ui.buff) {
    for (const field of ui.fields) {
      if (!field.short.startsWith(root) || field.variant) continue;
      const key = field.short.slice(root.length);
      if (
        ["TargetAddData", "TargetType"].includes(key) ||
        (key.startsWith("TargetAddData.") && !key.endsWith("[]"))
      )
        field.optional = true;
      if (/[.\[]/.test(key)) continue;
      field.variant = actionTemplates[family]
        .filter(([, , raw]) => Object.hasOwn(raw, key))
        .map(([type]) => type);
    }
  }
}
