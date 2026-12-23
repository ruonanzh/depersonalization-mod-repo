import { createSheetRules } from "./sheet-fields.mjs";
import { createCharacterBook } from "./character-fields.mjs";
import { openSheet, checkSheetChanges } from "./sheet-document.mjs";
import { int32 } from "./character-battle-fields.ts";
import { isGameType, newGameType } from "./editor-types.ts";

export const profileSheets = {
  buff: {
    table: "Buff",
    title: "状态效果",
    type: "MOD.BuffTableData",
    key: "Id",
  },
  partner: {
    table: "PartnerData",
    title: "伙伴",
    type: "PartnerData",
    key: "PartnerId",
  },
  career: { table: "Career", title: "职业", type: "MOD.CareerData", key: "Id" },
  investigator: {
    table: "CharacterCreation",
    title: "调查员",
    type: "CharacterCreationData",
    key: "Index",
  },
  role_model: {
    table: "RoleModel",
    title: "人物外观",
    type: "RoleModelData",
    key: "ModelName",
  },
};
const profileTargets = {
  item: ["Item", "物品"],
  buff: ["Buff", "状态"],
  magic: ["Magic", "法术"],
  battle: ["BattleSkill", "战技"],
  skill: ["MonsterBattleSkill", "敌方战技"],
  active: ["ExploreInitiativeSkill", "探索主动技能"],
  term: ["TermData", "术语"],
  myth: ["MythicalItem", "神话投影"],
  model: ["RoleModel", "人物外观"],
  person: ["Charator", "人物"],
  trait: ["Trait", "特质"],
  portrait: ["Registry", "头像", 1001],
  prefab: ["Registry", "模型资源", 10002],
  statusIcon: ["Registry", "状态图标", 1007],
  frame: ["Registry", "动画帧", 1018],
};
const profileWidgets = {
  readonly: "只读",
  text: "单行文本",
  textarea: "多行文本",
  toggle: "开关",
  integer: "整数输入",
  decimal: "数值输入",
  reference: "搜索选择",
  enum: "下拉选择",
  group: "字段组",
  list: "可排序列表",
};
export function profileBook(id, explore = {}) {
  const spec = profileSheets[id],
    fields = [],
    groups = [],
    types = {},
    enums = {},
    entries = new Map();
  let section;
  function group(title) {
    section = [title, []];
    groups.push(section);
  }
  function add(short, name, help, control = "readonly", lookup = "", type) {
    const readOnly = control === "readonly",
      ref = control === "reference";
    if (ref) {
      const [page, label, resource] = profileTargets[lookup];
      types[lookup] = { page, label, resource };
    }
    if (!/[.\[]/.test(short)) section[1].push(short);
    if (readOnly) type ??= "原始类型";
    type ??=
      {
        toggle: "boolean",
        group: "object|null",
        list: "array|null",
        text: "string|null",
        textarea: "string|null",
      }[control] ??
      (ref && (types[lookup].resource || lookup === "model")
        ? "string|null"
        : "number");
    const r = {
      short,
      path: "Data.value." + short,
      name,
      help,
      control,
      type,
      lookup,
      readOnly,
      group: section[0],
      widget: profileWidgets[control],
      scope: ref ? "Both" : control === "enum" ? "游戏本体" : "无",
      from: ref
        ? "当前 Mod、游戏本体和 MDJX · " +
          (types[lookup].resource
            ? "资源表 " + types[lookup].resource
            : "Game/" + types[lookup].page)
        : control === "enum"
          ? "游戏定义的选项。"
          : "当前文件。",
      check: readOnly
        ? "保留原值。"
        : ref
          ? "选择时核对来源，未收录的原值可保留。"
          : control === "integer"
            ? "输入和保存时检查 32 位整数。"
            : control === "decimal"
              ? "输入和保存时检查有限数值。"
              : "保存时核对改过的字段类型。",
      reset: readOnly
        ? "表单不改动。"
        : control === "list"
          ? "可撤销最近一次删除。"
          : "保留原值，输入格式错误时恢复上次有效值。",
      evidence: spec.title,
    };
    fields.push(r);
    return r;
  }
  const block = (p, n, h) => add(p, n, h, "group");
  const ref = (p, n, h, k) => add(p, n, h, "reference", k);
  function resource(p, n, h, k) {
    block(p, n, h);
    ref(p + ".Key", n, h, k);
    add(p + ".ReferenceType", "资源分类", "选择图片时沿用原来的资源分类。");
  }
  function loc(p, n, h, multi = false) {
    block(p, n, h);
    add(p + ".InputText", n, h, multi ? "textarea" : "text");
    for (const key of ["TarKey", "SheetKey", "Characteristic"])
      add(p + "." + key, "翻译关联", "保留与其他语言的对应关系。");
  }
  function list(p, n, h, child = "", make, locked = false) {
    const r = add(p, n, h, "list");
    r.fixedOrder = locked;
    if (locked) {
      r.widget = "固定顺序列表";
      r.reset = "保留条目和原有顺序。";
    }
    entries.set(p, { child, make });
    if (child || make) block(p + "[]", n + "条目", h);
  }
  function refs(p, n, h, k) {
    list(p, n, h);
    ref(p + "[]", n, h, k);
  }
  function choice(p, n, h, k, values) {
    enums[k] = values;
    return add(p, n, h, "enum", k);
  }
  function numbers(rows, kind = "integer") {
    for (const [p, n, h] of rows) add(p, n, h, kind);
  }
  function point(p, n, z = false) {
    block(p, n, "调整" + n + "，数值以原文件的坐标为准。");
    for (const axis of z ? ["x", "y", "z"] : ["x", "y"])
      add(
        p + "." + axis,
        { x: "横向", y: "纵向", z: "深度" }[axis],
        "修改" + n + "的一个方向。",
        "decimal",
      );
  }
  group(spec.title + "资料");
  add(
    spec.key,
    spec.title + (id === "role_model" ? "名称" : "编号"),
    "其他文件通过它找到这条记录。改名或改号可能让引用失效。",
  );
  if (id === "buff" || id === "career") {
    loc("Name", spec.title + "名称", "玩家在游戏中看到的名字。");
    loc(
      "Des",
      spec.title + "说明",
      id === "buff"
        ? "告诉玩家这个状态会带来什么变化。"
        : "介绍这个职业擅长的技能和起始物资。",
      true,
    );
  }
  if (id === "investigator") {
    add("Name", "调查员名称", "选择调查员时显示的名字。", "text");
    resource(
      "HeadIconReferenece",
      "调查员头像",
      "选择显示在人物资料中的头像。",
      "portrait",
    );
    group("场景外观");
    ref(
      "RoleModelName",
      "人物外观",
      "按名称选择人物外观。已有外观名称时，优先在这里修改。",
      "model",
    );
    resource(
      "RoleModelReference",
      "模型资源",
      "原记录没有使用外观名称时，在这里选择模型。",
      "prefab",
    );
    add(
      "FormUGC",
      "来自创意工坊",
      "标记模型是否来自创意工坊。切换不会复制资源。",
      "toggle",
    );
    add("HeadIcon", "旧版头像", "保留旧版头像路径。");
  }
  if (id === "partner") {
    add(
      "DefaultUnLock",
      "默认解锁",
      "开启后，无需达成指定结局即可解锁。",
      "toggle",
    );
    resource(
      "HeadCoverIcon",
      "伙伴头像",
      "选择伙伴列表中的头像。人物资料中的头像可以不同。",
      "portrait",
    );
    add("ModuleKey", "所属模组", "伙伴所属的剧情模组。");
    list(
      "EndingKeys",
      "解锁结局",
      "需要同时修改剧情中的解锁动作。这里仅显示现有配对。",
      "",
      null,
      true,
    );
    block("EndingKeys[]", "结局", "每条记录对应一个模组中的一个结局。");
    add("EndingKeys[].ModuleKey", "剧情模组", "需要完成哪个模组。");
    add("EndingKeys[].EndingKey", "指定结局", "在这个模组中达成哪个结局。");
    refs("ExItems", "额外道具", "给伙伴额外配置的物品。", "item");
    list("MagicUnlockList", "法术解锁", "按等级设置可解锁的法术。", "", () => ({
      UnlockLevel: 1,
      MagicPool: [],
    }));
    add(
      "MagicUnlockList[].UnlockLevel",
      "解锁等级",
      "达到这个等级时解锁这组法术。",
      "integer",
    );
    refs(
      "MagicUnlockList[].MagicPool",
      "法术池",
      "选择这一级可以解锁的法术。",
      "magic",
    );
    list(
      "MythicalItemList",
      "神话投影",
      "选择投影和对应档位。",
      ".Index",
      (Index) => ({ Grade: 1, Index }),
    );
    ref("MythicalItemList[].Index", "投影", "选择伙伴的神话投影。", "myth");
    choice(
      "MythicalItemList[].Grade",
      "投影档位",
      "指定这项投影的档位。",
      "grade",
      ["无", "第一档", "第二档", "第三档"],
    );
  }
  if (id === "career") {
    numbers([
      ["BaseGold", "基础金币", "这个职业的基础金币数。"],
      ["Coin", "钱币", "配置职业携带的钱币数。"],
      ["Parts", "零件", "配置职业携带的零件数。"],
      ["Luck", "幸运", "设置职业的幸运值。"],
      ["Bullet", "弹药", "配置职业携带的弹药数。"],
    ]);
    refs(
      "BaseItems",
      "起始物品",
      "开始时获得的物品，保留重复项和顺序。",
      "item",
    );
    group("职业技能");
    for (const [p, n, h] of [
      ["SkillIdsAtLeast", "保底技能", "选择保底的职业技能。"],
      ["SkillIdsAtMost", "本职技能", "选择本职业擅长的技能。"],
    ]) {
      list(p, n, h);
      choice(p + "[]", n, h, "explore", explore);
    }
    add(
      "SkillPointAlgorithm",
      "技能点计算方式",
      "沿用原文件的计算规则。",
    ).secondary = true;
    for (let i = 1; i <= 3; i++) {
      group("第 " + i + " 栏 · 解锁与专注");
      ref(
        "UnlockItem" + i,
        "解锁道具",
        "这一栏可解锁的物品。",
        "item",
      ).zeroUnset = true;
      const s = "UnlockSpecialSkillData" + i,
        c = "FocusSkillCheckData" + i,
        e = "FocusSkillEffectData" + i;
      block(s, "解锁技能", "切换技能类型时保留另一项选择。");
      add(
        s + ".IsExploreSkill",
        "使用探索技能",
        "开启时用探索主动技能，关闭时用战技。",
        "toggle",
      );
      ref(
        s + ".BattleSkillId",
        "战技",
        "关闭探索技能时使用。",
        "battle",
      ).zeroUnset = true;
      ref(
        s + ".ExploreSkillId",
        "探索主动技能",
        "开启探索技能时使用。",
        "active",
      ).zeroUnset = true;
      block(c, "专注条件", "决定何时检查专注条件。");
      list(c + ".Triggers", "检查时机", "选择什么时候检查条件。");
      choice(
        c + ".Triggers[]",
        "触发时机",
        "游戏在这一刻检查条件。",
        "trigger",
        [
          "无",
          "进入模组",
          "获得线索",
          "选择信念选项",
          "解锁人格限制选项",
          "主动探索（不含等待）",
          "检定后",
          "战斗胜利",
          "自身属性改变",
          "战斗中他人属性改变",
          "造成伤害",
          "行动开始",
          "自身状态改变",
          "战斗中他人状态改变",
          "使用道具",
        ],
      );
      block(c + ".CheckData", "条件设置", "决定需要满足几项条件。");
      loc(c + ".CheckData.Loc", "条件说明", "告诉玩家怎样触发专注。", true);
      add(
        c + ".CheckData.AnyReach",
        "满足任意一项",
        "开启后满足一项即可，关闭时需要全部满足。",
        "toggle",
      );
      add(
        c + ".CheckData.Checks",
        "具体条件",
        "不同条件使用不同数据，保留原来的检查顺序。",
      );
      block(e, "专注效果", "分别配置普通效果和进阶效果。");
      for (const [key, label] of [
        ["Loc", "普通"],
        ["AdvanceLoc", "进阶"],
      ])
        loc(
          e + "." + key,
          label + "效果说明",
          "说明这一阶段的效果。修改文字不会改变实际效果。",
          true,
        );
      for (const [key, label] of [
        ["BaseOpts", "普通"],
        ["AdvanceOpts", "进阶"],
      ])
        effects(e + "." + key, label + "效果");
      for (const prefix of [c + ".", e + ".", e + ".GoodAt"]) {
        const n = prefix.endsWith("GoodAt") ? "擅长时" : "";
        refs(
          prefix + "BufffLinkList",
          n + "关联状态",
          "选择说明中关联的状态。",
          "buff",
        );
        refs(
          prefix + "TermLinkList",
          n + "关联术语",
          "选择说明中关联的术语。",
          "term",
        );
      }
    }
  }
  function effects(p, n) {
    if (p === "Events[].Checks") {
      list(
        p,
        n,
        "点击添加可设置战斗回合条件。其他条件沿用原有配置。",
        "",
        (_, v) => ({
          __type: newGameType("MOD.Buff_BattleRoundCheck", v?.__type),
          CompareType: 2,
          Value: 1,
        }),
      );
      choice(
        p + "[].CompareType",
        "比较方式",
        "将当前回合数与下方数字比较。",
        "compare",
        ["小于", "不超过", "等于", "大于", "不低于"],
      ).variant = "MOD.Buff_BattleRoundCheck";
      add(
        p + "[].Value",
        "指定回合",
        "例如选等于并填 3，就只在第三回合满足。",
        "integer",
      ).variant = "MOD.Buff_BattleRoundCheck";
    } else if (p === "Events[].Funcs") {
      list(
        p,
        n,
        "点击添加可让持有状态的角色获得或失去道具。请在道具列表里选择物品。",
        "",
        (_, v) => ({
          __type: newGameType("MOD.Buff_ChangeItemOption", v?.__type),
          TargetType: 0,
          TargetAddData: {
            SpecificTagData: { Tags: [], Not: false },
            CharacterIds: [],
            IncludeDeath: false,
            BuffId: 0,
          },
          ChangeType: 1,
          ItemIds: [],
          AddProcessItem: false,
          SourceKey: null,
        }),
      );
      choice(
        p + "[].ChangeType",
        "物品变化",
        "角色获得还是失去下方物品。",
        "itemChange",
        ["无", "获得", "失去"],
      ).variant = "MOD.Buff_ChangeItemOption";
      choice(
        p + "[].TargetType",
        "影响对象",
        "选择谁获得或失去物品。",
        "itemTarget",
        ["状态持有者", "所有友方", "所有敌方", "全部角色"],
      ).variant = "MOD.Buff_ChangeItemOption";
      block(
        p + "[].Damage",
        "伤害配置",
        "修改基础伤害，保留伤害类型和附加效果。",
      );
      add(
        p + "[].Damage.Value",
        "基础伤害",
        "按原有格式填写数值或骰式。",
        "text",
      );
    } else {
      list(
        p,
        n,
        "按原顺序执行。可调整已有配置，特殊效果保留在源码中。",
        "",
        null,
        true,
      );
      block(p + "[]", "效果", "这里显示可以直接修改的参数。");
    }
    const root = p + "[].";
    for (const [k, label, target] of [
      ["BuffId", "关联状态", "buff"],
      ["BattleSkillId", "角色战技", "battle"],
      ["MonsterSkillId", "敌方战技", "skill"],
      ["MagicSkillId", "法术", "magic"],
      ["ItemId", "道具", "item"],
      ["TraitId", "特质", "trait"],
      ["CharacterId", "角色", "person"],
    ])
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
      refs(root + k, label, "选择这条效果可以使用的对象。", target);
    numbers(
      [
        ["RandomCount", "抽取数量", "从物品池抽取的数量。"],
        ["LayerValue", "层数", "这条效果涉及的状态层数。"],
        ["MinDamage", "最低伤害", "这次伤害的下限。"],
      ].map(([k, ...rest]) => [root + k, ...rest]),
    );
    add(root + "DamageRatio", "伤害倍率", "例如 1 表示原来的伤害。", "decimal");
    add(
      root + "AddByRandomPool",
      "随机抽取",
      "开启时从随机物品池中抽取。",
      "toggle",
    );
  }
  if (id === "buff") {
    resource(
      "IconPathReference",
      "状态图标",
      "在状态栏中显示的图标。",
      "statusIcon",
    );
    add("Comment", "备注", "记录设计意图，方便以后查找。", "text");
    add("IsShowUI", "显示状态", "开启后在界面上显示这个状态。", "toggle");
    choice("BuffType", "状态类别", "按来源或用途分类。", "category", [
      "无",
      "基础",
      "心理",
      "物品",
      "其他",
    ]);
    choice(
      "BuffEffectType",
      "对角色的影响",
      "区分增益、减益和中性效果。",
      "effect",
      ["无", "增益", "减益", "中性"],
    );
    group("持续与叠加");
    numbers([
      ["Duration", "持续回合", "设置状态持续的回合数。"],
      ["Priority", "触发优先级", "多个状态同时触发时使用的优先级。"],
    ]);
    add("IsDeathClear", "死亡时移除", "开启后角色死亡时清除状态。", "toggle");
    choice(
      "OverlayType",
      "重复获得时",
      "决定角色再次得到同一状态时怎样处理。",
      "stack",
      ["无", "叠加层数", "独立", "替换", "允许多个共存"],
    );
    block("LayerCount", "叠加层数", "重复获得时叠加多少层。");
    add("LayerCount.Value", "叠加层数", "例如填 1 表示每次叠加一层。", "text");
    add(
      "OverrideInitLayer",
      "单独设置初始层数",
      "开启后使用下方的初始层数。",
      "toggle",
    );
    numbers([
      ["InitLayer", "初始层数", "首次获得这个状态时的层数。"],
      ["MaxLayer", "层数上限", "最多能同时叠加多少层。"],
    ]);
    group("属性与触发事件");
    list("Arrts", "属性变化", "调整状态生效时改变的属性。", "", null, true);
    block("Arrts[]", "修改项", "只修改实际使用的属性。");
    for (const [k, n] of [
      ["RoleAttr", "基础属性"],
      ["RoleExAttr", "额外属性"],
      ["RoleSkill", "技能"],
      ["RoleSystemAttr", "系统属性"],
    ]) {
      const p = "Arrts[]." + k;
      block(p, n, "设置" + n + "的变化。");
      if (k === "RoleSkill")
        choice(p + ".Type", "技能名称", "选择受影响的技能。", "explore", {
          0: "无",
          ...explore,
        });
      else add(p + ".Type", "属性编号", "沿用原来的属性。", "readonly");
      add(p + ".Value", "变化量", "例如填 -5 表示减少 5。", "text");
      add(p + ".IsRatio", "按比例调整", "开启时用比例调整。", "toggle");
      add(p + ".Ratio", "调整比例", "按比例调整时使用的值。", "decimal");
    }
    list(
      "Events",
      "触发事件",
      "每项由时机、条件和效果组成。添加后需配置效果才能起作用。",
      ".EBuffTrigger",
      (EBuffTrigger) => ({
        EBuffTrigger,
        DiceCheckElements: [],
        Checks: [],
        SatisfyAny: false,
        Funcs: [],
        CanBeDisabled: false,
      }),
    );
    choice(
      "Events[].EBuffTrigger",
      "触发时机",
      "在什么时候检查这条事件的条件。",
      "trigger",
      Object.fromEntries(
        "无|创建状态|回合开始|回合结束|行动开始|行动结束|攻击|命中|被击|||层数增加|战斗结束|死亡|受伤扣血后|回合开始前|战斗开始|选定技能|检定后|装备武器|死亡前|计算额外骰后|计算额外骰前|理智变化|模组结算（玩家）|获得战斗骰结果|死亡后|规则模组消耗行动力|层数减少|层数变化|友方队伍变化|离开友方队伍|生命变化|受到治疗|指定触发|免疫死亡|进入房间|精神状态改变|自身状态改变|战斗行动后|线索变化|进入战斗|被偷窃后|从储存箱拿取物品|探索行动后|自动选定技能后|特质状态改变|触发信念|消灭敌人|反击开始|反击结束|投掷开始|投掷结束|激活疯狂特质|受击计算伤害前|清除敌人行动|自身属性变化|使角色属性改变|给角色增加状态|首次进入新房间|加工成功|与人物交互检定后|闪避成功|战斗中他人属性变化|生命状态变化后检查战果前|敌方离队|卸下装备|战斗行动造成伤害|探索偷窃前|探索偷窃后|回合结束前|复活|增加召唤物|召唤物死亡|其他状态层数增加|燃运重投扣幸运前|幸运强化前|燃运重投|移除自身|战斗开始前|被转移道具后|增加幸运|扣除幸运|法术触发前|法术生效后|队友状态变化|战斗消耗弹药|完成模组（友方）|敌方增员|受伤扣血前"
          .split("|")
          .map((n, i) => [i, n])
          .filter(([, n]) => n),
      ),
    );
    add(
      "Events[].SatisfyAny",
      "满足任意一项",
      "开启后满足一条条件即可触发。",
      "toggle",
    );
    add(
      "Events[].CanBeDisabled",
      "允许禁用",
      "允许其他效果禁用这条事件。",
      "toggle",
    );
    add("Events[].DiceCheckElements", "骰子检定", "保留原有的检定组合。");
    effects("Events[].Checks", "触发条件");
    effects("Events[].Funcs", "执行效果");
    group("声音与特效");
    choice("FxPlayType", "特效播放方式", "决定什么时候播放特效。", "fx", [
      "无",
      "持续播放",
      "生效时播放",
    ]);
    for (const [p, n] of [
      ["PlayFxInBattle", "仅战斗时播放"],
      ["PlayFxInExplore", "仅探索时播放"],
      ["IsClipLoop", "循环音效"],
    ])
      add(p, n, "开启后" + n + "。", "toggle");
    add("DelayTime", "音效延迟", "生效后等待多久再播放声音。", "decimal");
    for (const [p, n] of [
      ["EffectClip", "生效音效"],
      ["EndClip", "移除音效"],
    ]) {
      block(p, n, "保留声音来源，可以调整播放参数。");
      add(p + ".Volume", "音量", "数值越大声音越响。", "decimal");
      add(p + ".FadeTime", "淡出时间", "声音逐渐消失所用的时间。", "decimal");
    }
    add("UseFxPrefab", "特效资源", "保留已有特效与播放位置。");
  }
  if (id === "role_model") {
    add("Speaker", "发音人", "这个人物使用的发音人名称。", "text");
    function anim(p, n, h) {
      const r = add(p, n, h, "local", "animation", "string|null");
      Object.assign(r, {
        widget: "本文件动画选择",
        from: "本文件的动画列表。",
        scope: "Mod",
      });
    }
    anim("DefaultName", "默认动画", "从下方动画列表选择默认播放的动作。");
    anim("CurrentPlayAnimKey", "当前动画", "记录当前选用的动作。");
    add("IsAwakePlay", "创建时播放", "角色出现时自动播放动画。", "toggle");
    add("AnimSpeed", "动画速度", "1 是原速，2 是两倍速。", "decimal");
    add("IsRandomNoise", "随机扰动", "控制动画是否使用随机扰动。", "toggle");
    add("IsShowPre", "启用预览", "保留游戏编辑工具中的预览设置。", "toggle");
    anim("PreAnimName", "预览动画", "指定游戏编辑工具预览的动作。");
    group("头像与表情");
    list(
      "HeadIcons",
      "表情头像",
      "选择不同表情使用的头像。",
      ".IconResference.Key",
      (Key) => ({
        Type: 0,
        MatchParames: [],
        Offset: { x: 0, y: 0 },
        IconResference: { ReferenceType: 1001, Key },
      }),
    );
    resource(
      "HeadIcons[].IconResference",
      "头像",
      "选择这个表情的图片。",
      "portrait",
    );
    choice("HeadIcons[].Type", "表情", "默认或指定编号的表情。", "expression", [
      "默认",
      ...Array.from({ length: 9 }, (_, i) => "表情 " + (i + 1)),
    ]);
    point("HeadIcons[].Offset", "头像偏移");
    list("HeadIcons[].MatchParames", "匹配关键词", "设置用来匹配头像的词。");
    add("HeadIcons[].MatchParames[]", "关键词", "输入一个匹配词。", "text");
    group("动画与帧");
    list(
      "AnimationList",
      "动画列表",
      "每个动作由按顺序播放的图片组成。更名后请检查引用。",
      "",
      () => ({
        Key: "",
        IsLoop: true,
        SpriteDatas: [],
        IsUseOldMode: false,
        IntervalTime: 0.1,
        Sprites: [],
      }),
    );
    add(
      "AnimationList[].Key",
      "动作名称",
      "不同动作请用不同的名字。已有动作改名可能影响引用。",
      "text",
    );
    add(
      "AnimationList[].IsLoop",
      "循环播放",
      "播完最后一帧后从头播放。",
      "toggle",
    );
    list(
      "AnimationList[].SpriteDatas",
      "图片帧",
      "按列表顺序播放，可以移动、添加或删除帧。",
      ".AnimSprite.Key",
      (Key) => ({
        AnimSprite: { ReferenceType: 1018, Key },
        ShowCount: 1,
        ActiveChild: false,
        ChildSprites: [],
      }),
    );
    resource(
      "AnimationList[].SpriteDatas[].AnimSprite",
      "帧图片",
      "选择这一帧显示的图片。",
      "frame",
    );
    add(
      "AnimationList[].SpriteDatas[].ShowCount",
      "停留时长系数",
      "数值越大，这张图片显示越久。",
      "decimal",
    );
    add(
      "AnimationList[].SpriteDatas[].ActiveChild",
      "启用子图",
      "控制这一帧是否显示额外的子图。",
      "toggle",
    );
    add(
      "AnimationList[].SpriteDatas[].ChildSprites",
      "子图",
      "保留子图的叠加设置。",
    );
    add(
      "AnimationList[].IsUseOldMode",
      "使用旧版动画",
      "开启时使用原文件内嵌的旧版图片。",
    );
    add(
      "AnimationList[].IntervalTime",
      "旧版帧间隔",
      "旧版动画每两帧之间的时间。",
      "decimal",
    );
    add("AnimationList[].Sprites", "旧版图片", "原样保留内嵌图片。");
    group("移动与动作位置");
    list(
      "MoveStates",
      "移动动作",
      "选择角色行走和跑步时播放的动作。",
      "",
      null,
      true,
    );
    block("MoveStates[]", "移动设置", "按移动方式指定动作。");
    choice(
      "MoveStates[].MoveType",
      "移动方式",
      "指定哪一种移动方式使用这个动作。",
      "move",
      ["无", "行走", "跑步"],
    );
    anim("MoveStates[].Anim", "移动动画", "从本文件选择对应的动作。");
    block("MoveStates[].MoveSound", "脚步声", "设置播放间隔。");
    add(
      "MoveStates[].MoveSound.IntervalTime",
      "脚步间隔",
      "两次脚步声之间的时间。",
      "decimal",
    );
    list(
      "PointPosDatas",
      "动作位置",
      "为特定动作调整位置和碰撞范围。",
      "",
      null,
      true,
    );
    block("PointPosDatas[]", "位置配置", "这组位置作用于下列动作。");
    list("PointPosDatas[].AnimKeys", "适用动作", "选择使用这组位置的动作。");
    anim("PointPosDatas[].AnimKeys[]", "动作", "使用这组位置的动作。");
    for (const [k, n] of Object.entries({
      HeadPos: "头顶位置",
      CenterPos: "中心位置",
      BasePos: "脚底位置",
      Col_Center: "碰撞中心",
      Col_Size: "碰撞大小",
      Shadow_Pos: "阴影位置",
      Shadow_Size: "阴影大小",
    }))
      point("PointPosDatas[]." + k, n, true);
    add(
      "PointPosDatas[].ExtendPointActive",
      "启用扩展点",
      "开启这组动作的扩展位置设置。",
      "toggle",
    );
    group("默认位置与碰撞");
    for (const [k, n] of Object.entries({
      ShadowSize: "阴影大小",
      ShadowPos: "阴影位置",
      BackPos: "身后位置",
      BasePos: "脚底位置",
      CenterPos: "中心位置",
      FrontPos: "前方位置",
      HeadPos: "头顶位置",
      ModelBoxColiderSize: "碰撞盒大小",
      ModelBoxColiderCenter: "碰撞盒中心",
      BaseColiderOffset: "脚底碰撞偏移",
    }))
      point(k, n);
    add(
      "BaseColiderRadius",
      "脚底碰撞半径",
      "调整脚底周围参与碰撞的范围。",
      "decimal",
    );
    add("DeathOpts", "死亡效果", "保留角色死亡时执行的动作。");
  }
  if (id !== "partner") {
    add("__type", "记录类型", "游戏用它识别记录。");
    add("EditorSheetKey", "表格标识", "保留原文件的标识。");
    if (id === "buff") add("IconPath", "旧版图标路径", "保留旧版路径。");
  }
  const groupNames = groups.map(([title]) => title);
  const rules =
    id === "partner"
      ? createCharacterBook(explore, { fields, types, enums, groupNames })
      : createSheetRules({ fields, types, enums });
  function entryRule(path) {
    const entry = entries.get(path);
    return entry
      ? rules.field(path + "[]" + entry.child)
      : rules.entryRule?.(path);
  }
  function newEntry(path, key, context) {
    const entry = entries.get(path);
    if (!entry) return rules.newEntry?.(path, key, context);
    if (rules.field(path).fixedOrder) return;
    const rule = entryRule(path);
    if (!rule?.lookup)
      return entry.make ? entry.make(undefined, context.character) : "";
    const resource = rules.target(rule)?.resource;
    const hit = rules.select(
      rule,
      key,
      resource ? { ...context, owner: { ReferenceType: resource } } : context,
    );
    if (hit) return entry.make ? entry.make(hit.value) : hit.value;
  }
  return {
    ...rules,
    groups,
    groupNames: rules.groupNames ?? groupNames,
    entryRule,
    newEntry,
  };
}
export function profileDefinition(id, rules = profileBook(id)) {
  const { key, type, title } = profileSheets[id];
  const check = (data, before) => checkSheetChanges(data, before, rules);
  return {
    id,
    check,
    open(source) {
      return openSheet(
        source,
        (v, wrapper) => {
          const tag = v?.__type ?? wrapper?.__type;
          if (
            !v ||
            (tag && !isGameType(tag, type)) ||
            (key === "ModelName"
              ? typeof v[key] !== "string" || !v[key]
              : !int32(v[key]))
          )
            throw Error("未识别" + title + "记录，请核对文件类型和标识。");
        },
        check,
      );
    },
  };
}
