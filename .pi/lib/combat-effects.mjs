import { newGameType } from "./editor-types.ts";

// Each family is a distinct ES3 base class. Never copy an action between families.
const targetData = {
  SpecificTagData: { Tags: [], Not: false },
  CharacterIds: [],
  IncludeDeath: false,
  BuffId: 0,
};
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
      "指定要匹配的" + name + "。",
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
export function attributeChanges({ list, add, block, choice, explore }, p) {
  list(p, "属性变化", "每项设置要改变的属性和变化量。", "", () => {
    const variable = () => ({ Type: 0, Value: null, IsRatio: false, Ratio: 0 }),
      dice = () => ({ Type: 0, ChangeAll: false, IsTemp: false, Value: 0 });
    return {
      IsTrackSource: false,
      RoleAttr: variable(),
      RoleExAttr: variable(),
      RoleSkill: variable(),
      RoleSystemAttr: variable(),
      ExDiceData: {
        ExploreSkill: dice(),
        HeroAttribute: dice(),
        ExtraAttribute: dice(),
      },
    };
  });
  add(p + "[].IsTrackSource", "跟踪来源", "记录这次属性变化的来源。", "toggle");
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
      ],
    ],
  ]) {
    const path = p + "[]." + k;
    block(path, n, "设置" + n + "的变化。");
    choice(path + ".Type", n + "名称", "选择要修改的项目。", k, opts);
    add(path + ".Value", "变化量", "例如填 -5 表示减少 5。", "text");
    add(path + ".IsRatio", "按比例调整", "开启时用比例调整。", "toggle");
    add(path + ".Ratio", "调整比例", "按比例调整时使用的值。", "decimal");
  }
}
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
      "MOD.TraitEvent.ChangeRoleValueDataOption",
      "调整人物属性",
      { TargetType: 1, Datas: [], IsRemove: false },
    ],
    [
      "MOD.TraitEvent.AddRandomItemOption",
      "随机获得物品",
      { AddCount: 1, ItemPool: [] },
    ],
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
  ],
  battleCheck: [
    [
      "BattleSkillEvent.BuffCheck",
      "检查状态",
      { Id: 0, IsExit: true, IsTarget: false },
    ],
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
      ? "选择要检查的条件再添加。已有条件可调整顺序。"
      : "选择要添加的效果。游戏按列表顺序执行。",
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
  typedEntries(list, p, n, templates, check);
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
    add(root + "IsRemove", "移除已有变化", "移除之前添加的调整。", "toggle");
  }
  if (!nested && (family === "careerAction" || family === "buffAction")) {
    const career = family === "careerAction";
    add(
      root + "SatisfyAny",
      "满足任意条件",
      "开启时满足一项就走成功分支。",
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
    opt(
      "CompareType",
      "比较方式",
      "比较当前回合或状态层数与指定数字。",
      compare,
    );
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
      flag("IsExist", "需要携带", "关闭时检查是否缺少该状态。");
      flag("CheckAllAlly", "检查所有友方", "将检查范围扩展到友方角色。");
      flag("CheckBuffType", "按状态类别检查", "开启后按类别筛选状态。");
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
      flag("IsAddRecord", "添加角色记录", "关闭时移除对应记录。");
      add(
        root + "Key",
        "记录名称",
        "使用与其他条件匹配的名称。",
        "text",
      ).variant = "MOD.Career_RoleRecordOption";
      num("Count", "记录次数", "写入角色记录的次数。");
      add(
        root + "Value",
        "记录数值",
        "写入角色记录的数值。",
        "decimal",
      ).variant = "MOD.Career_RoleRecordOption";
    }
    if (family === "careerAction")
      opt("TargetType", "影响对象", "选择谁受到这条职业效果的影响。", [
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
      opt("TargetType", "影响对象", "选择谁受到效果影响。", [
        "状态持有者",
        "所有友方",
        "所有敌方",
        "全部角色",
      ]);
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
      flag("ChangeToSpecLayer", "直接设置层数", "开启后使用指定层数。");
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
      refs(root + "MagicPool", "法术池", "选择法术来源。", "magic");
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
      ref(
        root + k,
        label,
        "选择这条配置使用的" + label + "。",
        target,
      ).zeroUnset = true;
  for (const [k, label, target] of [
    ["ItemIds", "道具列表", "item"],
    ["RandomItemIds", "随机物品池", "item"],
    ["CharacterIds", "人物列表", "person"],
  ])
    if (common.includes(k))
      refs(root + k, label, "选择这条效果可以使用的对象。", target);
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
      "开启时从随机物品池中抽取。",
      "toggle",
    );
}
