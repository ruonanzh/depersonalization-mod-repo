import {
  typedEntries,
  attributeChanges,
  heroAttrs,
  extraAttrs,
} from "./combat-effects.ts";
import { checkSelectFields } from "./check-select.ts";
function extraSpec(table, title, type, key = "Id") {
  return {
    table,
    title,
    type,
    key,
    stringKey: ["Key", "ShopKey", "ModuleKey"].includes(key),
    paths: ["Game/" + table + "/*.txt"],
  };
}
export const extraSheets = {
  relation_skill: extraSpec(
    "RelationSkill",
    "关系技能",
    "MOD.RelationSkillData",
  ),
  achievement: extraSpec(
    "Achievement",
    "成就",
    "MOD.AchievementData",
    "AchievementId",
  ),
  common_shop: extraSpec(
    "CommonShop",
    "通用商店",
    "RTECommonShopConfig",
    "ShopKey",
  ),
  chat_param: extraSpec("ChatParam", "对话参数", "ChatParamData", "Key"),
  term: {
    ...extraSpec("TermData", "术语与关键词", "TermData"),
    variants: {
      TermData: "通用术语",
      WeaponTermData: "武器术语",
      TraitTermData: "特质术语",
      ItemKeyWord: "物品关键词",
    },
  },
  battle_enhance: extraSpec(
    "BattleEnhance",
    "战斗强化",
    "MOD.BattleEnhanceData",
  ),
  battle_random_event: extraSpec(
    "BattleRandomEvent",
    "战斗随机事件",
    "MOD.BattleRandomEventData",
  ),
  interlude_study: extraSpec(
    "InterludeStudy",
    "幕间学习",
    "MOD.InterludeStudyConfig",
    "VacatId",
  ),
  interlude_vacat: extraSpec(
    "InterludeVacat",
    "幕间休整",
    "MOD.InterludeVacationConfig",
    "VacatId",
  ),
  text_module: extraSpec(
    "TextModule",
    "文字幕间",
    "MOD.InterludeData",
    "ModuleKey",
  ),
};
const blankLoc = () => ({
  InputText: null,
  TarKey: "",
  SheetKey: "",
  Characteristic: null,
});
const comparison = ["小于", "不超过", "等于", "大于", "不低于"];
const eventTargets = ["自己", "所有友方", "所有敌方", "随机友方", "随机敌方"];

export function shopFields({ add, ref, resource, group, list }, p = "") {
  const num = (key, name, help) => add(key, name, help, "integer");
  const flag = (key, name, help) => add(key, name, help, "toggle");
  if (p) {
    add(p + "ShopKey", "商店名称", "剧情用这个名称找到商店。");
    flag(p + "CanSell", "允许卖出", "允许玩家把物品卖给商店。");
  }
  num(
    p + "ShopMoney",
    "商店资金",
    "商店开始时拥有的钱。玩家卖出物品时，商店用这笔钱付款。",
  );
  if (!p) num(p + "Id", "排序编号", "只用于商店排序，不会改变商店的引用名称。");
  flag(
    p + "IsUseSceneRole",
    "使用场景中的店主",
    "开启后不单独显示店主立绘。关闭后可以选择一张图片显示在商店里。",
  );
  ref(p + "ShopRoleId", "店主", "选择担任店主的人物。", "person");
  resource(
    p + "RoleImgReference",
    "店主图片",
    "选择商店界面中显示的人物图片。",
    "shopPicture",
  );
  if (!p) group("商品与价格");
  list(
    p + "ShopItemData",
    "出售商品",
    "选择物品，再设置价格和数量。删除商品不会删除物品文件。",
    ".ItemId",
    (ItemId) => ({ ItemId, Price: 0, Count: 1 }),
  );
  ref(p + "ShopItemData[].ItemId", "商品", "玩家可以购买的物品。", "item");
  num(p + "ShopItemData[].Price", "价格", "购买一件商品要付多少钱。");
  num(p + "ShopItemData[].Count", "库存", "商店出售多少件这种物品。");
}
export function extraFields(id, ui) {
  const { add, block, ref, refs, group, loc, list, resource, choice, explore } =
    ui;
  const num = (p, n, h) => add(p, n, h, "integer"),
    str = (p, n, h) => add(p, n, h, "text"),
    multi = (p, n, h) => add(p, n, h, "textarea"),
    flag = (p, n, h) => add(p, n, h, "toggle"),
    dec = (p, n, h) => add(p, n, h, "decimal"),
    dice = (p, n, h) => add(p, n, h, "dice", "", "string|null"),
    select = (p, n, h, values) => choice(p, n, h, p, values);
  const skills = { 0: "无", ...explore },
    spec = extraSheets[id];
  add(
    spec.key,
    spec.stringKey ? "引用名称" : "编号",
    "其他记录用它查找当前内容。改名或改号时请核对相关文件。",
  );
  if (id === "relation_skill") {
    resource(
      "RelationSprite",
      "关系技能图标",
      "玩家选择这项互动时看到的图标。",
      "relationIcon",
    );
    group("行动力与检定");
    const limit = "RuleModuleActionCostLimit";
    const cost = block(limit, "行动消耗", "规则模组中，使用这项关系技能时可消耗行动力。如果人物单独设置了消耗，以人物的设置为准。");
    cost.optional = true;
    cost.initial = { ActionCost: 0, LimitCount: 0, NoCostChecks: [] };
    num(limit + ".ActionCost", "消耗的行动力", "每次使用扣除多少行动力。填 0 时不扣除。");
    num(limit + ".LimitCount", "扣除次数上限", "例如填 2，最多扣两次行动力，之后仍可使用。填 0 时不限制扣除次数。");
    const selection = checkSelectFields(
      { ...ui, heroAttrs, extraAttrs, typedEntries },
      "CheckSelectOperation",
      "互动检定",
      "选择玩家进行这项互动时可以尝试的做法。人物单独设置了检定时，以人物的设置为准。",
    );
    selection.optional = true;
    // Only Steal, Medical, Appease, Bribe and Please call CheckSelectData.Run.
    selection.childrenFor = ({ Id }) =>
      [1, 2, 3, 7, 8].includes(Id) ? Object.keys(selection.initial) : [];
    return;
  }
  if (id === "achievement") return;
  if (id === "common_shop") {
    shopFields(ui);
    return;
  }
  if (id === "chat_param") {
    multi("Instruction0", "角色背景", "写下角色的身份、经历和对话背景。");
    multi("Instruction1", "说话方式", "说明角色应该怎样回答玩家。");
    multi("WorldLorePrompt", "世界设定", "说明对话发生的世界和故事背景。");
    multi("StaticOpenings", "开场白", "每行写一句可以用来开始对话的话。");
    group("回复与记忆");
    flag("EnableStream", "逐步显示回复", "收到部分回答时就开始显示。");
    num(
      "MaxReplyTokens",
      "回复长度上限",
      "限制一次回答的长度。服务按切分后的文字片段计数，一个片段可能包含多个字。回复经常被截断时可以调高。",
    );
    num("MaxHistoryTurns", "保留对话轮数", "回答时最多参考最近多少轮对话。");
    flag(
      "EnableLongTermMemory",
      "长期记忆",
      "开启后用摘要保留早期对话的要点。下方可以设置聊多少轮后生成摘要。",
    );
    num("SummaryTriggerTurns", "生成摘要的轮数", "对话达到多少轮后生成摘要。");
    group("对话服务");
    str(
      "Path",
      "服务地址",
      "游戏会向这里发送对话内容和认证信息。只填写可信地址。编辑器不会连接服务。",
    );
    str("Model", "模型名称", "填写服务支持的模型名称。");
    str("FallbackModel", "备用模型", "主模型不可用时使用的模型。");
    str(
      "ReasoningEffort",
      "推理强度",
      "控制模型在回答前花多少精力思考。可用选项取决于对话服务，不确定时保留原值。",
    );
    flag(
      "UseCustomTemperature",
      "调整回答随机性",
      "关闭时沿用服务的默认设置。",
    );
    dec(
      "Temperature",
      "随机性",
      "调低通常让回答更稳定，调高会让措辞更多样。只在启用自定义随机性时使用。",
    );
    flag("IsTempDiscarded", "暂停使用", "启用后游戏会跳过这条配置。");
    return;
  }
  if (id === "term") {
    loc("Name", "术语名称", "游戏中需要解释的词。");
    loc("Des", "解释", "玩家查看这个词时看到的说明。", true);
    select(
      "TraitType",
      "特质分类",
      "选择这个词解释的特质类别。这里修改的是玩家看到的解释，不会给角色添加特质。",
      ["无", "遭遇", "人格", "信念", "经历", "机遇", "疯狂"],
    ).variant = "TraitTermData";
    select(
      "WeaponType",
      "武器分类",
      "指定解释对应的武器种类。例如解释枪械时选“枪械”，武器本身的攻击规则不变。",
      ["普通", "力量", "灵活", "技巧", "盾牌", "枪械"],
    ).variant = "WeaponTermData";
    select(
      "ItemAttr",
      "物品属性",
      "选择这条说明对应的物品属性。想让物品真正具备这种属性，请到物品页面修改。",
      [
        "无",
        "唯一",
        "剧情道具",
        "神话物品",
        "神秘",
        "可投掷",
        "不可出售",
        "职业道具",
        "法术伤害",
      ],
    ).variant = "ItemKeyWord";
    return;
  }
  if (id === "battle_enhance") {
    for (const [k, n] of [
      ["Base", "基础"],
      ["Advance", "进阶"],
    ]) {
      if (k === "Advance") group("进阶强化");
      loc(
        k + "Desc",
        n + "说明",
        k === "Advance"
          ? "告诉玩家进阶后会发生什么。进阶时只执行进阶效果，想保留基础效果也要在这里配置。"
          : "告诉玩家未进阶时会发生什么。要改变实际效果，请改下方的基础效果。",
        true,
      );
      const p = k + "Opts";
      typedEntries(list, p, n + "效果", [
        [
          "MOD.BattleEnhance_BuffChangeOption",
          "改变状态",
          { TargetType: 1, BuffId: 0, IsRemove: false, SourceKey: null },
        ],
      ]);
      select(p + "[].TargetType", "作用对象", "选择哪些角色受到影响。", [
        "无",
        "所有友方",
        "所有敌方",
        "所有角色",
      ]);
      ref(p + "[].BuffId", "状态", "选择要添加或移除的状态。", "buff");
      flag(p + "[].IsRemove", "移除状态", "开启时移除状态，关闭时添加。");
    }
    return;
  }
  if (id === "battle_random_event") {
    for (const field of [
      loc("Name", "事件名", "事件发生时显示的标题。"),
      loc("Desc", "事件描述", "让玩家了解这次事件的影响。", true),
    ]) {
      field.optional = true;
      field.initial = blankLoc();
    }
    flag("DisposableInBattle", "每场战斗限一次", "触发后，本场战斗不再触发。");
    group("条件与效果");
    const q = "CheckList[].ValueCheckList",
      c = q + "[].";
    typedEntries(
      list,
      "CheckList",
      "触发条件",
      [
        [
          "MOD.BattleRandomEvent_SelfValueCheck",
          "检查自身数值",
          { ValueCheckList: [] },
        ],
      ],
      true,
    );
    // BattleRandomEvent_SelfValueCheck reads fixed values or buff presence.
    // Keep the shared SelfValueCheckData layout, including its unused flags.
    list(q, "检查项目", "角色必须满足这里的全部要求。", "", () => ({
      CheckType: 0,
      Attribute: 1,
      Skill: 0,
      ExtraAttr: 0,
      BuffId: 0,
      CheckBuffLayer: false,
      CompareType: 4,
      CompareValue: 1,
      StateType: 0,
      CompareWithMaxValue: false,
      MaxValueRatio: 1,
    }));
    select(c + "CheckType", "检查内容", "选择要检查的数值来源。", [
      "基础属性",
      "技能",
      "额外属性",
      "状态",
    ]);
    select(c + "Attribute", "基础属性", "检查哪项基础属性。", heroAttrs);
    select(c + "ExtraAttr", "额外属性", "检查生命等数值。", {
      ...extraAttrs,
      109: "资产",
    });
    select(c + "Skill", "技能", "要检查的技能。", skills);
    ref(c + "BuffId", "所需状态", "检查角色是否有这个状态。", "buff");
    select(c + "StateType", "状态要求", "选择角色需要持有还是未持有这个状态。", [
      "持有",
      "未持有",
    ]);
    select(
      c + "CompareType",
      "比较方式",
      "实际值要怎样才算满足条件。",
      [...comparison, "不等于"],
    );
    num(c + "CompareValue", "比较值", "例如选择不低于并填写 3，表示至少为 3。");
    const p = "EventEffects[].";
    typedEntries(list, "EventEffects", "事件效果", [
      [
        "MOD.BattleRandomEvent_BuffChangeOption",
        "改变状态",
        {
          ChangeType: 1,
          BuffChangeType: 0,
          BuffId: 0,
          BuffType: 0,
          BuffEffectType: 0,
          IgnoreCannotAdd: false,
          TargetType: 0,
          RemoveAllInstances: false,
        },
      ],
      [
        "MOD.BattleRandomEvent_ItemChangeOption",
        "改变道具",
        {
          ChangeType: 1,
          UseRandomPool: false,
          ItemPool: [],
          ItemId: 0,
          ChangeCount: 1,
          EquipOnGet: false,
          RemoveOnBattleEnd: false,
          TargetType: 0,
        },
      ],
      [
        "MOD.BattleRandomEvent_ChangeValueOption",
        "改变属性",
        {
          ChangeByValue: true,
          ChangeByPercent: false,
          Datas: [],
          Attribute: 0,
          ExtraAttribute: 0,
          Skill: 0,
          Percent: 0,
          TargetType: 0,
        },
      ],
      [
        "MOD.BattleRandomEvent_DamageOption",
        "造成伤害",
        {
          Damage: {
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
          },
          IsDirectDamage: false,
          TargetType: 0,
        },
      ],
      [
        "MOD.BattleRandomEvent_RewardAndPunishDiceOption",
        "奖惩骰",
        { DiceType: 0, IsPassiveAction: false, DiceCount: 1 },
      ],
      [
        "MOD.BattleRandomEvent_ChangeMagicEffectCountOption",
        "改变法术次数",
        { EffectCount: 1 },
      ],
      [
        "MOD.BattleRandomEvent_TmpFixedDiceResultOption",
        "固定检定结果",
        { DiceResult: 2 },
      ],
    ]);
    select(p + "TargetType", "作用对象", "这条效果对谁生效。", eventTargets);
    select(p + "ChangeType", "操作", "添加或移除下面指定的内容。", [
      "无",
      "添加",
      "移除",
    ]);
    select(
      p + "BuffChangeType",
      "状态选择方式",
      "按编号选择一个状态，或使用原来的分类设置。",
      ["指定状态", "按分类"],
    );
    select(p + "BuffType", "状态分类", "按类型筛选要改变的状态。", [
      "无",
      "基础",
      "心理",
      "物品",
      "其他",
      "本源",
    ]);
    select(p + "BuffEffectType", "状态效果", "根据状态的影响筛选。", [
      "无",
      "正面",
      "负面",
      "中性",
    ]);
    ref(p + "BuffId", "关联状态", "选择要改变的状态。", "buff");
    flag(
      p + "IgnoreCannotAdd",
      "跳过无法添加的目标",
      "如果角色无法获得任何选中的状态，就跳过该角色。移除状态时也会这样筛选。",
    );
    const removeAll = flag(
      p + "RemoveAllInstances",
      "移除该状态的全部副本",
      "如果角色身上有多份指定状态，开启后会一次移除全部。",
    );
    removeAll.optional = true;
    removeAll.variant = "MOD.BattleRandomEvent_BuffChangeOption";
    flag(
      p + "UseRandomPool",
      "随机抽取",
      "开启后为每名目标抽一种道具，再按数量增减。关闭或道具池为空时使用指定道具。",
    );
    refs(p + "ItemPool", "道具池", "可以抽到的物品。", "item");
    ref(p + "ItemId", "道具", "不随机抽取或道具池为空时使用的物品。", "item");
    num(p + "ChangeCount", "数量", "要增减的物品数量。");
    flag(p + "EquipOnGet", "获得时装备", "获得后尝试直接装备。");
    flag(
      p + "RemoveOnBattleEnd",
      "战斗结束时移除",
      "只在本次战斗中保留这件物品。",
    );
    flag(
      p + "ChangeByValue",
      "按数值改变",
      "开启后可以逐项设置属性变化。想按上限计算时，请先关闭这一项。",
    );
    flag(
      p + "ChangeByPercent",
      "按比例改变",
      "按上限计算变化量。请只选一项，游戏优先使用基础属性，其次是额外属性，最后是技能。",
    );
    attributeChanges(ui, p + "Datas");
    select(p + "Attribute", "基础属性", "选择要改变的属性。", heroAttrs);
    select(
      p + "ExtraAttribute",
      "额外属性",
      "生命、理智、魔法值、伤害加值和幸运按各自的上限计算。其他额外属性按 2147483647 计算，建议改用数值变化。",
      extraAttrs,
    );
    select(p + "Skill", "技能", "选择要改变的技能。", skills);
    dec(
      p + "Percent",
      "变化比例",
      "填 0.2 增加上限的 20%，填 -0.2 减少上限的 20%。变化量向上取整。",
    );
    block(p + "Damage", "伤害", "设置这次伤害的类型和数值。");
    dice(
      p + "Damage.Value",
      "伤害值",
      "填 5 表示固定 5 点，填 1D6 表示随机掷出 1 到 6 点。",
    );
    select(p + "Damage.DamageType", "伤害类型", "选择造成哪种伤害。", [
      "普通",
      "爆炸",
      "魔法",
    ]);
    flag(
      p + "IsDirectDamage",
      "直接伤害",
      "开启后，普通伤害也会忽略目标的护甲。关闭后按伤害类型决定是否计算护甲。",
    );
    select(p + "DiceType", "骰子类型", "决定骰子奖励还是惩罚。", [
      "奖励骰",
      "惩罚骰",
    ]);
    num(p + "DiceCount", "骰子数量", "本次增加的骰子数。");
    flag(p + "IsPassiveAction", "被动行动", "这次调整用于被动行动。");
    num(p + "EffectCount", "法术生效次数", "调整法术的生效次数。");
    select(p + "DiceResult", "检定结果", "使用指定的结果。", [
      "无",
      "大成功",
      "成功",
      "大失败",
      "失败",
      "困难成功",
      "极难成功",
    ]);
    return;
  }
  const story = id === "text_module";
  function checks(path, label) {
    const p = path + "[].";
    typedEntries(
      list,
      path,
      label,
      [
        [
          "InterludeEvent.AttrCheck",
          "数值要求",
          {
            CompareType: 4,
            CheckType: 1,
            SkillType: 0,
            Extra: 0,
            HeroAttr: 1,
            CheckValue: 1,
          },
        ],
        [
          "InterludeEvent.InterludeLifeStateCheck",
          "生命状态",
          { State: 1, Type: 0 },
        ],
        ...(story
          ? [
              [
                "InterludeEvent.RecordCheck",
                "剧情记录",
                { type: 0, TarKey: "" },
              ],
            ]
          : []),
      ],
      true,
    );
    select(
      p + "CompareType",
      "比较方式",
      "决定角色的数值要达到什么要求。例如选“不低于”时，刚好等于目标值也能通过。",
      comparison,
    );
    select(p + "CheckType", "检查对象", "选择要检查的属性或技能。", {
      1: "基础属性",
      2: "额外属性",
      3: "技能",
    });
    select(p + "SkillType", "技能", "选择要检查的技能。", skills);
    select(p + "HeroAttr", "基础属性", "选择要检查的基础属性。", heroAttrs);
    select(p + "Extra", "额外属性", "选择生命等数值。", extraAttrs);
    num(
      p + "CheckValue",
      "目标值",
      "例如要让力量至少为 50 的角色通过，请选力量和“不低于”，这里填 50。",
    );
    select(p + "State", "生命状态", "角色当前的身体状况。", [
      "无",
      "健康",
      "重伤",
      "倒下",
    ]);
    select(
      p + "Type",
      "状态要求",
      "例如上方选“重伤”，这里选“不处于”，就只有没有重伤的角色能通过。",
      ["处于", "不处于"],
    );
    if (story) {
      select(p + "type", "记录要求", "是否已经记下这件事。", [
        "存在",
        "不存在",
      ]);
      str(p + "TarKey", "剧情记录名", "填写保存剧情记录时使用的名字。").expose =
        true;
    }
  }
  function audio(path) {
    block(path, "背景音乐", "设置这段剧情播放的音乐。");
    resource(
      path + ".AudioReference",
      "背景音乐",
      "选择这段剧情的背景音乐。要增加新的音乐文件，请先在资源登记页面添加。",
      "music",
    );
    str(path + ".AudioRes", "内置音乐路径", "使用原有内置音乐时保留此项。");
    dec(path + ".Volume", "音量", "调整音乐响度。");
    dec(path + ".FadeTime", "过渡时间", "调整音乐切换的快慢。");
  }
  function dialogue(path) {
    block(path, "对白内容", "编辑旁白或角色说的话。");
    block(path + ".NarratorData", "旁白", "编辑叙述者的文字。");
    loc(
      path + ".NarratorData.Localization_Des",
      "旁白",
      "屏幕上出现的叙述文字。",
      true,
    );
    const r = path + ".RoleDialog";
    block(r, "角色对白", "设置说话人和台词。");
    flag(r + ".IsHeroName", "使用主角姓名", "开启后以主角的名字说话。");
    loc(r + ".Name", "说话人名字", "不使用主角姓名时显示的名字。");
    list(r + ".Dialogs", "台词", "每一项是一句对白。", "", blankLoc);
    add(
      r + ".Dialogs[].InputText",
      "台词内容",
      "玩家读到的这一句。",
      "textarea",
    );
    str(path + ".SpritePath", "特写路径", "沿用游戏内的特写图片路径。");
    resource(
      path + ".SpriteReference",
      "特写图片",
      "选择已登记的图片。",
      "closeUp",
    );
  }
  function actions(path, label, nested = false) {
    const p = path + "[].";
    const templates = [
      ["ChangeRoleValueOption", "改变属性", { ChangeList: [] }],
      [
        "ChangeRoleInterludeTime",
        "改变幕间时间",
        { FixedValue: 1, IsRandomValue: false, DiceStr: null, Mode: 1 },
      ],
      ...(!story
        ? [
            [
              "AddRoleRandomTrait",
              "获得特质",
              { RandomTrait: [], FixedTrait: [] },
            ],
            [
              "ChangeSanToMinPowAndSanMax",
              "把理智调整到意志与理智上限中较低的一项",
              {},
            ],
          ]
        : [
            ["JumpToTarChooseOption", "跳转到段落", { TarKey: "" }],
            ["SaveRecordOption", "保存剧情记录", { RecordKey: "" }],
            ["SetInterludeTxtBg", "更换背景", { SetMode: 1, SpritePath: "" }],
            ["ChangeSpeOption", "添加特质", { SpeId: 0 }],
            [
              "SwitchBgmOption",
              "切换音乐",
              {
                Sound: {
                  AudioRes: null,
                  AudioReference: { ReferenceType: 1, Key: null },
                  Volume: 1,
                  FadeTime: 1,
                },
              },
            ],
            [
              "SanCheckOption",
              "理智检定",
              { SuccessValue: "0", FailValue: "1" },
            ],
            [
              "ShowCenterDialogOption",
              "显示旁白",
              {
                Localization_Dialog: {
                  NarratorData: {
                    OverrideSpeaker: null,
                    Localization_Des: blankLoc(),
                  },
                  RoleDialog: null,
                  Sound: null,
                  SpriteReference: null,
                  SpritePath: null,
                  Complete_Opt: [],
                },
              },
            ],
            ["InterludeCompleteOption", "结束幕间", {}],
          ]),
      ...[
        [
          "CheckOption",
          "按条件分支",
          {
            CheckList: [],
            TarCheckList: [],
            OptionSucList: [],
            OptionFailList: [],
          },
        ],
        [
          "DiceCheckOption",
          "掷骰检定",
          {
            CheckType: 1,
            SkillType: 0,
            HeroAttr: 1,
            SucOpt: [],
            FailOpt: [],
          },
        ],
      ],
    ];
    const steps = typedEntries(
      list,
      path,
      label,
      templates.map(([k, n, d]) => [
        "InterludeEvent." + k,
        n,
        { ...d, _baseKey: null },
      ]),
    );
    if (story && path.endsWith("InterludeOptions[].Opts"))
      steps.help = "玩家选择后，游戏从上到下执行这些步骤。要在这里结束剧情，请在最后添加“结束幕间”。";
    if (nested) return;
    attributeChanges(ui, p + "ChangeList");
    select(p + "Mode", "时间变化", "增加或减少剩余时间。", [
      "无",
      "增加",
      "减少",
    ]);
    num(p + "FixedValue", "固定时间", "关闭随机值时改变多少时间。");
    flag(p + "IsRandomValue", "随机时间", "开启后用掷骰决定时间。");
    dice(p + "DiceStr", "时间骰式", "例如 1D3 表示随机取 1 至 3。");
    if (story) {
      Object.assign(
        str(
          p + "TarKey",
          "目标段落",
          "选玩家接下来要看到的段落。点“前往目标段落”可以直接检查对白和后续选项。",
        ),
        {
          control: "local",
          lookup: "paragraph",
          widget: "下拉选择",
          from: "当前文件的段落编号。",
          expose: true,
        },
      );
      str(p + "RecordKey", "剧情记录名", "后续条件可以按这个名称检查。");
      select(p + "SetMode", "背景显示", "显示或隐藏幕间背景。", [
        "无",
        "显示",
        "隐藏",
      ]);
      str(p + "SpritePath", "背景图片路径", "填写游戏可读取的背景路径。");
      ref(p + "SpeId", "获得特质", "选择授予的特质。", "trait");
      audio(p + "Sound");
      dice(p + "SuccessValue", "成功值", "理智检定成功时使用的数值。");
      dice(p + "FailValue", "失败值", "理智检定失败时使用的数值。");
      dialogue(p + "Localization_Dialog");
      actions(p + "Localization_Dialog.Complete_Opt", "对白结束后执行", true);
    } else {
      refs(p + "FixedTrait", "固定特质", "填写固定特质池中的特质。", "trait");
      refs(
        p + "RandomTrait",
        "随机特质",
        "从可获得的特质中随机选择。",
        "trait",
      );
    }
    checks(p + "CheckList", "原有条件");
    checks(p + "TarCheckList", "优先条件");
    select(p + "CheckType", "检定类型", "用基础属性或技能进行检定。", {
      1: "基础属性",
      3: "技能",
    });
    select(p + "SkillType", "检定技能", "按技能检定时使用。", skills);
    select(p + "HeroAttr", "检定属性", "按属性检定时使用。", heroAttrs);
    for (const [k, n] of [
      ["SucOpt", "检定成功"],
      ["FailOpt", "检定失败"],
      ["OptionSucList", "条件满足"],
      ["OptionFailList", "条件不满足"],
    ])
      actions(p + k, n, true);
  }
  if (story) {
    loc("Localization_ModuleName", "幕间名称", "玩家看到的标题。");
    loc("StartInterludeInfo", "开场介绍", "用几句话交代这段故事的背景。", true);
    flag(
      "IsLock",
      "锁定幕间",
      "开启后，游戏挑选幕间剧情时会跳过这一段。关闭后仍需满足职业和剧情条件。",
    );
    str("InterludeCoverPath", "封面路径", "游戏中使用的封面图片路径。");
    audio("BGM");
    list("NoProfNameList", "禁止职业", "填写不允许进入这个幕间的职业名称。");
    str("NoProfNameList[]", "职业名称", "填写职业的实际名称。");
    checks("LockCheckList", "解锁条件");
    group("剧情段落");
    block("Config", "故事", "按段落编排内容和选项。");
    list(
      "Config.All",
      "段落",
      "每段都有单独编号。删除或改号后请检查指向它的选项。",
      "",
      (_, v) => {
        const keys = new Set(v.Config.All.map((x) => x.ChooseKey));
        let i = 1;
        while (keys.has(String(i).padStart(2, "0"))) i++;
        return {
          ChooseKey: String(i).padStart(2, "0"),
          Segments: [],
          InterludeOptions: [],
        };
      },
    );
    const a = "Config.All[].",
      s = a + "Segments",
      o = a + "InterludeOptions",
      p = o + "[].";
    str(
      a + "ChooseKey",
      "段落编号",
      "其他选项通过这个编号跳到这里，开头的零也算在内。",
    );
    const segments = list(
      s,
      "段落内容",
      "按顺序播放每一段旁白或角色对白。",
      "",
      (kind) => ({
        Sound: null,
        NarratorData:
          kind === "dialogue"
            ? null
            : { OverrideSpeaker: null, Localization_Des: blankLoc() },
        RoleDialog:
          kind === "dialogue"
            ? {
                OverrideSpeaker: null,
                IsHeroName: true,
                Name: blankLoc(),
                Dialogs: [blankLoc()],
              }
            : null,
        SpritePath: null,
        SpriteReference: null,
        Complete_Opt: [],
      }),
    );
    segments.templates = { narrator: "旁白", dialogue: "角色对白" };
    dialogue(s + "[]");
    audio(s + "[].Sound");
    actions(s + "[].Complete_Opt", "读完后执行");
    list(o, "选项", "每个选项显示一个按钮。", "", () => ({
      Localization_BtnDes: blankLoc(),
      Localization_BtnTip: blankLoc(),
      Trait_Locks: [],
      Trait_Awards: [],
      Checks: [],
      Opts: [],
      IsCompleteBtn: false,
    }));
    loc(p + "Localization_BtnDes", "按钮文字", "玩家可以选择的行动。");
    loc(p + "Localization_BtnTip", "选项提示", "向玩家说明选择的影响。", true);
    refs(
      p + "Trait_Locks",
      "特质限制",
      "用来限制这项选择的特质。要在选择后给玩家新特质，请用特质奖励。",
      "trait",
    );
    refs(p + "Trait_Awards", "特质奖励", "选择此项可以获得的特质。", "trait");
    checks(p + "Checks", "选项条件");
    actions(p + "Opts", "选择后执行");
    return;
  }
  const study = id === "interlude_study";
  loc("TitleTxt", "标题", "玩家选择活动时看到的名称。");
  loc("DecTxt", "活动说明", "向玩家介绍这项活动。", true);
  loc(
    study ? "RunDecTxt" : "EffectTxt",
    study ? "检定说明" : "休整效果",
    "说明活动会带来什么变化。改文字后还要核对下面的实际效果。",
    true,
  );
  block("Consume", "消耗", "参加一次活动要付出的资源。");
  for (const [k, n] of [
    ["Gold", "金钱"],
    ["InterludeTime", "幕间时间"],
    ["SpaceTimePoint", "时空点数"],
  ])
    num("Consume." + k, n, "需要消耗多少" + n + "。");
  if (!study) {
    flag(
      "EnableSeriousCheck",
      "检查重伤",
      "开启后，重伤角色无法参加这次休整。关闭后跳过这项限制，仍需满足其他条件。",
    );
    group("条件与效果");
    checks("Checks", "休整条件");
    actions("Opts", "休整效果");
    return;
  }
  group("成长与折扣");
  list(
    "SkillDatas",
    "成长检定",
    "有多个候选时，游戏优先用角色当前数值最低的一项进行成长检定。",
    "",
    () => ({
      UseLuck: false,
      Skill: 0,
    }),
  );
  flag(
    "SkillDatas[].UseLuck",
    "使用幸运",
    "开启后这一项使用角色的幸运值，关闭后使用下方选择的技能。",
  );
  select("SkillDatas[].Skill", "成长技能", "选择要检定的技能。", skills);
  list(
    "discounts",
    "职业优惠",
    "为不同职业设置优惠后的费用。",
    ".CareerId",
    (CareerId) => ({ CareerId, Discount: 1 }),
  );
  ref("discounts[].CareerId", "优惠职业", "选择享有优惠的职业。", "career");
  num(
    "discounts[].Discount",
    "优惠价",
    "填写优惠后实际支付的金额。例如原价 100，想少收 20 就填 80。",
  );
  list(
    "AssociationData",
    "界面展示",
    "仅影响玩家看到的成长方向。实际变化由效果决定。",
    "",
    () => ({ HeroAttr: 0, ExtraAttr: 0, SkillAttr: 0, IsGain: true }),
  );
  for (const [k, n, values] of [
    ["HeroAttr", "基础属性", heroAttrs],
    ["ExtraAttr", "额外属性", extraAttrs],
    ["SkillAttr", "技能", skills],
  ])
    select("AssociationData[]." + k, n, "界面展示的" + n + "。", values);
  flag(
    "AssociationData[].IsGain",
    "显示为提升",
    "开启后向玩家显示提升，关闭后显示下降。实际数值变化请在成功或失败效果中设置。",
  );
  group("检定结果");
  actions("SucOpt", "成功效果");
  actions("FailOpt", "失败效果");
}
