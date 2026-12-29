import { createSheetRules } from "./sheet-fields.mjs";

// Resource types observed on Item.IconPathReference in the 27502592 snapshot.
export const itemTargets = {
  item: { page: "Item", label: "物品" },
  buff: { page: "Buff", label: "状态" },
  term: { page: "TermData", label: "术语" },
  myth: { page: "MythicalItem", label: "神话效果" },
  icon: {
    page: "Registry",
    resource: 1004,
    label: "物品图标",
    variants: { 1006: "skillIcon", 1021: "alternateIcon" },
  },
  skillIcon: { page: "Registry", resource: 1006, label: "图标 · 1006" },
  alternateIcon: { page: "Registry", resource: 1021, label: "图标 · 1021" },
};
const formatFields = {
  IsMobile: "移动端标记",
  IsTempDiscarded: "临时弃用标记",
  PresetData: "简化配置",
  FullConfigData: "完整配置快照",
  UseSimplifiedConfig: "使用简化配置",
  HasSimplifiedConfigData: "简化配置标记",
  HasFullConfigData: "完整配置标记",
  SheetDataFlags: "表数据标记",
  OnlyOnePerRole: "角色持有上限标记",
  SameItemId: "同类物品编号",
  EnableEquipRequirements: "装备要求开关",
  EquipRequirements: "装备要求",
};
export const itemGroups = [
  [
    "物品资料",
    [
      "ItemName",
      "ItemDes",
      "ItemEffectDes",
      "IconPathReference",
      "IconPath",
      "ItemId",
      "UniqueKey",
      "ItemType",
      "Price",
      "ChargingCount",
      "AutoDestruct",
    ],
  ],
  [
    "拆解与关联",
    [
      "IsCantDisboard",
      "Disassemble",
      "BuffsLink",
      "Terms",
      "MythicalId",
      "IsBindCharacter",
      "ItemAttrValue",
      "DesignTag",
      "TagList",
    ],
  ],
  [
    "装备与武器",
    ["EquipmentConfigData", "ItemStaticAffixList", "ItemDynamicAffixList"],
  ],
  ["使用与投掷", ["ConfigData", "ThrowConfigData", "ReplaceChargingConfig"]],
  [
    "事件与格式",
    [
      "GetItemOpts",
      "EndingOpts",
      "EditorSheetKey",
      "__type",
      ...Object.keys(formatFields),
    ],
  ],
];
export function createItemBook(explore = {}) {
  const fields = [],
    enums = {
      explore: { 0: "无", ...explore },
      category: { 1: "道具", 2: "武器", 3: "装备" },
    };
  const widgets = {
    readonly: "只读",
    group: "字段组",
    list: "可排序列表",
    reference: "搜索选择",
    enum: "下拉选择",
    text: "单行文本",
    textarea: "多行文本",
    integer: "整数输入",
    decimal: "数值输入",
    toggle: "开关",
    dice: "骰式文本",
  };
  const targets = {
    item: "Game/Item，按 UniqueKey 换算后的有效编号匹配。",
    buff: "Game/Buff 的 Id。",
    term: "Game/TermData 的 Id。",
    myth: "Game/MythicalItem 的 Index。",
    icon: "InternalConfigure.txt 的 ResourceMap，沿用记录中的资源类型。",
    category: "ItemType 的已知分类。",
    explore: "GlobalSkills 和 BaseSkillData 的技能名称。",
  };
  function row(
    short,
    name,
    help,
    control = "readonly",
    type = "原始类型",
    lookup = "",
  ) {
    const readOnly = control === "readonly",
      ref = !!itemTargets[lookup];
    const scope = ref
      ? "Both"
      : lookup
        ? "游戏本体"
        : readOnly && !["ItemId", "UniqueKey", "__type"].includes(short)
          ? "待核"
          : "无";
    const group = itemGroups.find(([, keys]) =>
      keys.includes(short.split(/[.\[]/)[0]),
    )?.[0];
    fields.push({
      short,
      zeroUnset:
        short === "MythicalId" || short.endsWith(".TargetFilter.BuffId"),
      path: "Data.value." + short,
      group,
      name,
      help,
      control,
      type,
      lookup,
      readOnly,
      widget: widgets[control],
      scope,
      from:
        (ref ? "当前 Mod、游戏本体和 MDJX 快照。" : "") +
        (targets[lookup] ??
          (readOnly ? "当前记录的原始数据。" : "当前物品记录。")),
      check: readOnly
        ? "表单保留原值。"
        : ref
          ? "选择时核对引用。快照未收录的原值可以保留。"
          : control === "integer"
            ? "输入与保存时检查 32 位整数。"
            : control === "decimal"
              ? "输入与保存时检查有限数值。"
              : control === "dice"
                ? "非常见骰式只提示，允许保留。"
                : "保存时检查已修改字段的类型。",
      reset: readOnly
        ? "可在源码查看原值。"
        : control === "list"
          ? "本次表单中可撤销最近一次删除。"
          : control === "toggle"
            ? "再次点击可切回。"
            : "不自动填入缺失字段。格式错误时恢复上次有效值。",
      evidence: "物品",
    });
  }
  function group(key, title, help) {
    row(key, title, help, "group", "object|null");
  }
  function text(key, title, help) {
    group(key, title, help);
    row(
      key + ".InputText",
      title,
      help + " 其他语言的译文不会跟着改变。",
      key === "ItemName" ? "text" : "textarea",
      "string|null",
    );
    for (const [leaf, label] of [
      ["TarKey", "翻译键"],
      ["SheetKey", "文本表"],
      ["Characteristic", "文本特征"],
    ])
      row(key + "." + leaf, label, "已有本地化信息会随原文保留。");
  }
  function refs(key, title, help, lookup) {
    row(key, title, help, "list", "array", lookup);
    row(key + "[]", title + "编号", help, "reference", "number", lookup);
  }
  text("ItemName", "物品名称", "在物品列表中识别这件物品。");
  text("ItemDes", "物品描述", "描述物品的来历、外观或用途。");
  text(
    "ItemEffectDes",
    "效果说明",
    "这里写给玩家看的效果说明。要改变实际效果，请到下方修改使用或装备效果。",
  );
  group(
    "IconPathReference",
    "物品图标",
    "在这里预览或更换物品的图标。",
  );
  row(
    "IconPathReference.ReferenceType",
    "图标类型",
    "决定查找哪个图标资源表。",
  );
  row(
    "IconPathReference.Key",
    "物品图标",
    "选择背包中显示的小图。也可以描述一张新图，或选择自己的图片。",
    "reference",
    "string|null",
    "icon",
  );
  row("IconPath", "旧版图标路径", "与图标键分开存储。");
  row("ItemId", "原始物品编号", "其他地方需要填写物品编号时，请使用页面顶部的有效编号。");
  row("UniqueKey", "唯一键", "更改这个键可能使背包、商店和掉落中的引用失效。");
  row(
    "ItemType",
    "物品类别",
    "道具、武器和装备需要填写的内容不同。这里可以查看原来的类别。",
    "readonly",
    "number",
    "category",
  );
  row("Price", "价格", "填写物品本身的价格。商店如果单独定了售价，这里的修改不会改变那个售价。", "integer", "number");
  row(
    "ChargingCount",
    "充能次数",
    "设置物品拥有的充能次数。每次使用消耗多少，取决于物品的使用效果。",
    "integer",
    "number",
  );
  row(
    "AutoDestruct",
    "自动销毁",
    "开启后，充能耗尽时游戏会自动拆解或销毁这件物品。想保留用完的物品时请关闭。",
    "toggle",
    "boolean",
  );
  row(
    "IsCantDisboard",
    "禁止拆解",
    "开启后，玩家不能拆解这件物品。关闭后可以再次使用下面的拆解设置。",
    "toggle",
    "boolean",
  );
  group("Disassemble", "拆解结果", "想让玩家拆出 2 个零件，就把下面的“零件数量”填成 2。");
  group("Disassemble.Items", "拆解产物", "选择玩家拆解这件物品后会得到什么。");
  row("Disassemble.Items.Type", "表类别", "保留当前记录的数据表标记。");
  refs("Disassemble.Items.Ids", "产出物品", "选择拆解后得到的物品。", "item");
  row(
    "Disassemble.PartsCount",
    "零件数量",
    "拆解获得的零件数。",
    "integer",
    "number",
  );
  refs(
    "BuffsLink",
    "关联状态",
    "选择和这件物品相关的状态。何时生效还取决于使用或装备效果。",
    "buff",
  );
  refs("Terms", "关联术语", "选择物品说明中用到的术语，方便玩家理解效果。", "term");
  row(
    "MythicalId",
    "神话效果",
    "为神话物品选择特殊效果。普通物品不会因为选了效果就变成神话物品。",
    "reference",
    "number",
    "myth",
  );
  row(
    "IsBindCharacter",
    "绑定角色",
    "开启后这件物品不能被偷走，也不能赠送给别人。",
    "toggle",
    "boolean",
  );
  const eq = "EquipmentConfigData";
  group(
    eq,
    "装备与武器配置",
    "只显示文件中已有的属性。切换类别需要同时核对装备结构。",
  );
  for (const [key, label, help] of [
    ["ShowConfirmEquipPopup", "装备前确认", "开启后，玩家装备时会先看到下方的确认文字。"],
    ["EnableOverrideDesc", "使用自定义说明", "开启后显示下方填写的装备效果说明。改文字不会改变装备属性。"],
    ["DoubleWeapon", "双手武器", "开启后标为需要双手使用的武器。想让角色左右手分别持有武器时请关闭。"],
    ["NeedReloadEffect", "播放装填音效", "开启后装弹时播放声音。这里只控制声音，不会增加弹药。"],
  ])
    row(
      eq + "." + key,
      label,
      help,
      "toggle",
      "boolean",
    );
  text(eq + ".ConfirmEquipDesc", "装备确认文字", "开启装备前确认时使用。");
  text(eq + ".OverrideDesc", "装备效果说明", "启用自定义说明后使用。");
  group(eq + ".Def", "防御配置", "装备的护甲与演出设置。");
  row(
    eq + ".Def.ArmorValue",
    "护甲值",
    "穿上这件装备后提供的防护。增加护甲能抵挡普通伤害，直接伤害会忽略护甲。",
    "integer",
    "number",
  );
  for (const [key, label, help] of [
    ["AttackCount", "每回合攻击次数", "决定武器每回合可攻击几次。想让一次攻击连续出手多次，请改连续攻击次数。"],
    ["ContinuousAttackCount", "连续攻击次数", "一次攻击连续出手几次。例如填 3 表示一次出手连打三下。"],
    ["RandomCount", "随机目标数量", "随机选择不同角色时，指定要选几个目标。使用枪械时还可能受剩余子弹数限制。"],
  ])
    row(
      eq + "." + key,
      label,
      help,
      "integer",
      "number",
    );
  for (const key of ["CheckSkill", "UniteCheckSkill"])
    row(
      eq + "." + key,
      key === "CheckSkill" ? "检定技能" : "联合检定技能",
      key === "CheckSkill"
        ? "用哪项技能判断这次攻击能否成功。选择角色擅长的技能更容易通过检定。"
        : "把第二项技能的数值加到主技能上，结果受主技能上限限制。只用一项技能时选“无”。",
      "enum",
      "number",
      "explore",
    );
  group(eq + ".Damage", "武器伤害", "保留伤害类型和特殊效果。");
  row(
    eq + ".Damage.Value",
    "伤害骰式",
    "例如 1D4。非常见写法会提示。",
    "dice",
    "string|null",
  );
  row(
    "ConfigData",
    "使用效果",
    "逐项修改使用这件物品时的效果。其他地方可能会指定第几项生效，所以这里不能调换顺序。",
    "list",
    "array",
  );
  Object.assign(fields.at(-1), {
    fixedOrder: true,
    widget: "固定顺序列表",
    optional: true,
    initial: [],
    reset: "保留每项的位置，只修改其内部字段。",
  });
  const acquired = () => ({ Checks: [], SuccessOpts: [], FailOpts: [] });
  row("GetItemOpts", "获得物品事件", "角色获得物品时，按顺序检查这里的事件。每个事件可以设置不同的条件。", "list", "array|null");
  Object.assign(fields.at(-1), { optional: true, initial: [acquired()] });
  group("GetItemOpts[]", "获得物品时", "条件都满足时执行第一组步骤。没有条件时直接执行这一组。");
  // These fields share one event control inside the standard list entry.
  fields.at(-1).childrenFor = () => [];
  for (const [key, name] of Object.entries({
    Checks: "获得物品时的条件",
    SuccessOpts: "条件满足时",
    FailOpts: "条件不满足时",
    SourceKey: "效果来源",
  })) row("GetItemOpts[]." + key, name, key === "SourceKey" ? "保留物品原有的来源标识。" : "在对应的获得物品事件中调整剧情，保留其他物品效果。");
  for (const [key, label] of [
    ["ConfigData[]", "使用效果"],
    ["ThrowConfigData", "投掷效果"],
  ]) {
    group(key, label, "在这里修改这条效果的说明和使用条件。");
    row(
      key + ".ExploreSkill",
      "探索技能",
      "选择使用物品时要考验哪项技能。",
      "enum",
      "number",
      "explore",
    );
    row(
      key + ".CanSelectDeathRole",
      "允许选中死亡角色",
      "是否允许选择已经死亡的目标。",
      "toggle",
      "boolean",
    );
    row(
      key + ".EnableOverrideDesc",
      "启用自定义说明",
      "开启后使用当前效果的说明。",
      "toggle",
      "boolean",
    );
    text(
      key + ".OverrideDesc",
      label + "说明",
      "想让玩家看到这段文字，请开启“启用自定义说明”，并关闭“忽略说明”。",
    );
    row(
      key + ".IgnoreInfoDesc",
      "忽略说明",
      "开启时不使用这条效果的说明。",
      "toggle",
      "boolean",
    );
    group(key + ".TargetFilter", "目标筛选", "已有筛选条件会保留。");
    row(
      key + ".TargetFilter.BuffId",
      "筛选状态",
      "按状态记录选择筛选目标。",
      "reference",
      "number",
      "buff",
    );
    row(
      key + ".TargetFilter.EnableBuffLayerFilter",
      "启用状态层数筛选",
      "开启后会比较目标身上的状态层数。请在上方选择要比较的状态。",
      "toggle",
      "boolean",
    );
  }
  row(
    "ThrowConfigData.CanThrowOnNoCharge",
    "无充能时可投掷",
    "如果物品本身可以投掷，开启后即使没有充能也能扔出去。",
    "toggle",
    "boolean",
  );
  row(
    "ThrowConfigData.PlayThrowAnim",
    "播放投掷动画",
    "使用物品时播放的动画。",
    "toggle",
    "boolean",
  );
  for (const [key, label] of Object.entries({
    ItemAttrValue: "物品属性标记",
    DesignTag: "设计标签",
    TagList: "标签列表",
    ItemStaticAffixList: "固定词缀",
    ItemDynamicAffixList: "动态词缀",
    ReplaceChargingConfig: "替代充能配置",
    EndingOpts: "结束事件",
    EditorSheetKey: "编辑器表键",
    __type: "记录类型",
  }))
    row(key, label, label + "保留在原文件中，详细结构请查看源码。");
  function keep(prefix, labels, help) {
    for (const [key, name] of Object.entries(labels)) {
      row(prefix + key, name, help);
      fields.at(-1).secondary = true;
    }
  }
  keep(
    "",
    formatFields,
    "保留文件的版本和配置标记。编辑前先核对简化配置与完整记录的关系。",
  );
  const syncKeys = {
    SyncVersion: "同步版本",
    AutoNetworkSyncNetKey: "网络同步键",
  };
  for (const r of [...fields])
    if (r.short.endsWith(".InputText"))
      keep(
        r.short.slice(0, -"InputText".length),
        syncKeys,
        "文本同步信息，保持与原记录一致。",
      );
  keep(
    "Disassemble.Items.",
    syncKeys,
    "拆解产物的同步信息，保持与原记录一致。",
  );
  const checks = {
    DiceCheckType: "骰子检定类型",
    ResultCheckType: "结果检定类型",
    TargetSelect: "目标选择方式",
  };
  keep(
    eq + ".",
    {
      ...checks,
      __type: "装备配置类型",
      WeaponTypes: "武器类别",
      AttackType: "攻击方式",
      ReloadEffect: "装填效果",
      InfoDatas: "装备触发效果",
      Arrts: "属性与技能修正",
      Skills: "装备技能",
      EquipType: "装备类型",
    },
    "与当前装备或武器配置配套，表单保留原始结构。",
  );
  keep(
    eq + ".Damage.",
    {
      DamageType: "伤害类型",
      AttackType: "攻击类型",
      AddAttrs: "附加属性",
      CommonEffectId: "通用特效编号",
      EffectShow: "特效展示",
      EffectFlags: "效果标记",
      AttributeDamageRole: "属性来源角色",
      AttributeDamageValueMode: "属性取值方式",
      AttributeDamageHeroAttribute: "伤害来源属性",
      AttributeDamageExtraAttribute: "伤害来源附加属性",
      AttributeDamageExploreSkill: "伤害来源技能",
    },
    "用于伤害计算或展示，具体取值依赖攻击配置。",
  );
  for (const [key, name, help] of [
    ["WithSuckBlood", "启用吸血", "开启后，攻击者按造成的伤害和吸血比例恢复生命。"],
    ["UseCommonEffect", "使用通用特效", "开启后使用预设的命中特效，关闭后播放武器单独配置的效果。"],
    ["IsDirectDeath", "致命伤害", "开启后，命中时的伤害会设为目标生命上限再加 1 点。普通武器建议关闭。"],
    ["IsNotBlock", "不等待受击处理", "开启后，不等待目标完成受击或防御就继续下一步。这个开关不影响能否格挡。"],
    ["UseAttributeBasedDamage", "按属性计算伤害", "当前版本未确认这项设置会生效。想调整普通武器的伤害，请修改伤害骰式。"],
  ])
    row(
      eq + ".Damage." + key,
      name,
      help,
      "toggle",
      "boolean",
    );
  for (const [key, name] of [
    ["SuckBloodRatio", "吸血比例"],
    ["AttributeDamageRatio", "属性伤害比例"],
  ])
    row(
      eq + ".Damage." + key,
      name,
      key === "SuckBloodRatio"
        ? "开启吸血后，填 0.2 可按伤害的 20% 回复生命。例如造成 30 点伤害就回复 6 点，不足 1 点的部分舍去。"
        : "当前版本未确认游戏会读取这个比例。建议保留原值。",
      "decimal",
      "number",
    );
  row(
    eq + ".Damage.DB_Bonus",
    "伤害加值",
    "这是伤害加值的倍数。填 1 计入一次加值，填 0 不计入加值。武器本身的伤害另算。",
    "integer",
    "number",
  );
  row(
    eq + ".DifferentRondom",
    "随机选择不同角色",
    "战技沿用武器的目标规则时，开启后可设置随机目标数量。关闭后不使用这里的数量。",
    "toggle",
    "boolean",
  );
  const effects = {
    FxPath: "特效路径",
    PointType: "特效挂点",
    AudioClip: "音频配置",
  };
  keep(
    eq + ".Def.",
    { ...effects, FxPathReference: "防御特效引用", AudioName: "防御音频名" },
    "影响防御表现，需配套资源。",
  );
  keep(
    "ThrowConfigData.",
    { ThrowAnimtorName: "投掷动画名", ThrowSpriteAnimName: "投掷序列帧动画" },
    "投掷时使用的动画名称，尚未确认完整的动画候选范围。",
  );
  for (const prefix of ["ConfigData[].", "ThrowConfigData."]) {
    keep(
      prefix,
      {
        ...checks,
        ...effects,
        UseTag: "使用标签",
        LimitType: "使用限制类型",
        UsageCheck: "使用条件",
        ConfigResultFuncs: "配置结果动作",
        ResultFuncs: "检定结果动作",
        AllowRestrictedOrdinaryTarget: "受限目标标记",
      },
      "属于当前效果的检定、执行或表现配置，依赖配套条件和动作。",
    );
    keep(
      prefix + "TargetFilter.",
      {
        RoleFilter: "角色筛选条件",
        Attribute: "筛选属性",
        Skill: "筛选技能",
        ExtraAttr: "筛选附加属性",
        MaxMinType: "极值比较方式",
        DistanceFilterType: "距离筛选类型",
        BuffLayerMaxMinType: "状态层数比较方式",
        FallbackRoleFilter: "备用角色筛选",
      },
      "限制效果的目标，需与同组筛选开关配合。",
    );
    for (const [key, name] of [
      ["EnableMaxMinFilter", "启用极值筛选"],
      ["EnableDistanceFilter", "启用距离筛选"],
    ])
      row(
        prefix + "TargetFilter." + key,
        name,
        key === "EnableMaxMinFilter" ? "开启后按已有设置挑选某项数值最高或最低的角色。" : "开启后按道具已有的距离条件筛选目标。关闭后不按这项距离条件筛选。",
        "toggle",
        "boolean",
      );
  }
  keep(
    "ConfigData[].",
    { __type: "效果记录类型" },
    "决定使用效果的结构，保留原类型。",
  );
  const rules = createSheetRules({ fields, types: itemTargets, enums });
  const entryRule = (path) => rules.field(path + "[]");
  return {
    ...rules,
    groupNames: itemGroups.map(([name]) => name),
    entryRule,
    childKeys(path, value) {
      const keys = Object.keys(value);
      return path === "ConfigData[]" || path === "ThrowConfigData"
        ? keys.filter(k => !["UsageCheck", "ConfigResultFuncs", "ResultFuncs"].includes(k))
        : keys;
    },
    newEntry(path, key, context) {
      if (path === "GetItemOpts") return acquired();
      const r = rules.field(path);
      if (r?.control !== "list" || r.fixedOrder) return;
      return rules.select(entryRule(path), key, context)?.value;
    },
  };
}
