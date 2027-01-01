import { createSheetRules } from "./sheet-fields.ts";
import { createCharacterBook } from "./character-fields.ts";
import { openSheet, checkSheetChanges } from "./sheet-document.ts";
import { int32 } from "./character-battle-fields.ts";
import {
  registerEffectList,
  diceConditions,
  attributeChanges,
} from "./combat-effects.ts";
import { combatFields } from "./combat-fields.ts";
import { isGameType } from "./editor-types.ts";

import {
  projectFields,
  projectSheets,
  projectTargets,
} from "./project-fields.ts";
import { extraFields } from "./extra-fields.ts";
export const profileSheets = {
  trait: { table: "Trait", title: "特质", type: "MOD.TraitData", key: "Id" },
  item_process: {
    table: "ItemProcess",
    title: "物品加工",
    type: "MOD.ItemProcessData",
    key: "Id",
  },
  mythical_item: {
    table: "MythicalItem",
    title: "神话条目",
    type: "MOD.MythicalItemData",
    key: "Index",
  },
  explore_skill: {
    table: "ExploreInitiativeSkill",
    title: "探索主动技能",
    type: "MOD.ExploreInitiativeSkillData",
    key: "Id",
  },
  magic: { table: "Magic", title: "法术", type: "MOD.MagicData", key: "Id" },
  battle_skill: {
    table: "BattleSkill",
    title: "我方战技",
    type: "MOD.BattleSkillTableData",
    key: "Id",
  },
  monster_battle_skill: {
    table: "MonsterBattleSkill",
    title: "敌方战技",
    type: "MOD.BattleSkillTableData",
    key: "Id",
  },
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
const profileIcons = {
  effectFrame: { 1013: "textFrame", 1021: "sceneFrame" },
  statusIcon: {
    1006: "skillIcon",
    1001: "portrait",
    1004: "itemIcon",
    1011: "characterArt",
    1021: "otherIcon",
  },
  skillIcon: { 1007: "statusIcon", 1004: "itemIcon" },
  mythIcon: { 1004: "itemIcon" },
  magicIcon: { 1004: "itemIcon", 1001: "portrait" },
  activeIcon: { 1014: "activeAlt", 1007: "statusIcon" },
};
const profileTargets = {
  textFrame: ["Registry", "文字房图片", 1013],
  sceneFrame: ["Registry", "场景贴图", 1021],
  sound: ["Registry", "音效", 2],
  spellFx: ["Registry", "特效", 10001],
  itemIcon: ["Registry", "物品图标", 1004],
  characterArt: ["Registry", "人物图片", 1011],
  otherIcon: ["Registry", "其他图标", 1021],
  partner: ["PartnerData", "伙伴"],
  mythIcon: ["Registry", "神话图标", 1005],
  skillIcon: ["Registry", "战技图标", 1006],
  magicIcon: ["Registry", "法术图标", 1008],
  activeIcon: ["Registry", "探索技能图标", 1010],
  activeAlt: ["Registry", "探索技能备用图标", 1014],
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
  dice: "数值或骰式",
  decimal: "数值输入",
  reference: "搜索选择",
  enum: "下拉选择",
  group: "字段组",
  list: "可排序列表",
};
export function profileBook(id, explore = {}) {
  const spec = profileSheets[id] ?? projectSheets[id],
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
      const [page, label, resource] =
        profileTargets[lookup] ?? projectTargets[lookup];
      types[lookup] = { page, label, resource };
      const variants = profileIcons[lookup];
      if (variants) {
        types[lookup].variants = variants;
        for (const [type, key] of Object.entries(variants))
          types[key] ??= {
            page: "Registry",
            label: profileTargets[key][1],
            resource: Number(type),
          };
      }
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
    if (!profileSheets[id]) {
      const root = spec.root ?? "Data";
      r.path = root + ".value." + short;
      if (short.startsWith("Records."))
        r.path = "ModuleRecord.value." + short.slice(8);
      if (id === "voice_list")
        r.path = "VoiceDubbingForm.value" + short.slice("Modules".length);
      if (id === "room" && short.startsWith("Nodes"))
        r.path =
          "Design.value.…components[]" +
          short
            .slice("Nodes[]".length)
            .replace(".Position.", ".localPosition.");
      if (id === "room" && short.startsWith("Lines"))
        r.path =
          "Design.value.…" + (short.endsWith("InputText") ? ".InputText" : "");
    }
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
    const row = block(p, n, h);
    add(p + ".InputText", n, h, multi ? "textarea" : "text");
    for (const key of ["TarKey", "SheetKey", "Characteristic"])
      add(p + "." + key, "翻译关联", "保留与其他语言的对应关系。");
    return row;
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
    return r;
  }
  function refs(p, n, h, k) {
    const row = list(p, n, h);
    ref(p + "[]", n, h, k);
    return row;
  }
  function choice(p, n, h, k, values) {
    enums[k] = values;
    return add(p, n, h, "enum", k);
  }
  function numbers(rows, kind = "integer") {
    for (const [p, n, h] of rows) add(p, n, h, kind);
  }
  function point(p, n, z = false) {
    const size = /大小|缩放/.test(n);
    const directions = size
      ? {
          x: "调整宽度，高度不变。",
          y: "调整高度，宽度不变。",
          z: "控制前后方向的缩放。只改宽高时保留原值。",
        }
      : {
          x: "左右移动，上下位置不变。",
          y: "上下移动，左右位置不变。",
          z: "调整前后位置。只在平面内移动时保留原值。",
        };
    block(p, n, "调整" + n + "，数值以原文件的坐标为准。");
    for (const axis of z ? ["x", "y", "z"] : ["x", "y"])
      add(
        p + "." + axis,
        { x: "横向", y: "纵向", z: "深度" }[axis],
        directions[axis],
        "decimal",
      );
  }
  // Event cards can link to records even when the sheet has no matching scalar field.
  function eventTargets(...kinds) {
    for (const kind of kinds) {
      const [page, label] = profileTargets[kind];
      types[kind] ??= { page, label };
    }
  }
  const ui = {
    buff: id === "buff",
    fields,
    add,
    ref,
    refs,
    choice,
    block,
    resource,
    loc,
    list,
    group,
    explore,
    numbers,
  };
  const effects = (path, name, family) =>
    registerEffectList(ui, path, name, family);
  group(spec.title + "资料");
  if (!profileSheets[id] && spec.table) extraFields(id, ui);
  else if (!profileSheets[id]) projectFields(id, { ...ui, point });
  else if (id === "item_process")
    ref(
      "Id",
      "成功产物",
      "加工成功时得到的物品。更换后请核对引用这张配方的文件。",
      "item",
    );
  else
    add(
      spec.key,
      spec.title + (id === "role_model" ? "名称" : "编号"),
      "其他文件通过它找到这条记录。改名或改号可能让引用失效。",
    );
  combatFields(id, { ...ui, effects, eventTargets });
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
      "选择调查员资料里显示的头像。想改人物在场景里的样子，请调整下方的外观。",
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
      "开启后游戏用旧版头像信息作为配置名称，关闭后使用调查员编号。只想换头像时请直接改上方图片，保留这个开关原值。",
      "toggle",
    );
    add("HeadIcon", "旧版头像", "保留旧版头像路径。");
  }
  if (id === "partner") {
    add(
      "DefaultUnLock",
      "默认解锁",
      "开启后无需达成指定结局就能解锁这名伙伴。关闭后请检查下方的解锁条件。",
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
      [
        "BaseGold",
        "基础金币",
        "职业资料中的基础金币。要改变新角色开局携带的钱，请调整“钱币”。",
      ],
      ["Coin", "钱币", "新角色选择这个职业后，开始游戏时带多少钱。"],
      ["Parts", "零件", "配置职业携带的零件数。"],
      [
        "Luck",
        "幸运",
        "选择该职业后获得的幸运点数。玩家可以在战斗中消耗幸运点强化攻击。",
      ],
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
      [
        "SkillIdsAtLeast",
        "保底技能",
        "创建人物时，这些技能使用游戏设定的保底点数作为最低值。只想把技能列为本职技能时，请用下一组。",
      ],
      [
        "SkillIdsAtMost",
        "本职技能",
        "把技能列为这个职业的专长。需要提高创角时的最低点数，请同时检查保底技能。",
      ],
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
      block(c, "专注条件", "专注 1 使用本栏的职业条件。满足条件后，执行所选技能的公用效果。");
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
      eventTargets("buff", "person");
      list(c + ".CheckData.Checks", "具体条件", "在选定的检查时机判断这些条件。");
      block(
        e,
        "专注效果",
        "专注 2 使用所选技能的公用条件。满足条件后，执行本栏的职业效果。角色原本擅长这项技能时执行进阶效果，否则执行普通效果。",
      );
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
        list(e + "." + key, label + "效果", "按列表顺序执行" + label + "效果。");
      for (const prefix of [c + ".", e + ".", e + ".GoodAt"]) {
        const n = prefix.endsWith("GoodAt") ? "擅长时" : "";
        refs(
          prefix + "BufffLinkList",
          n + "关联状态",
          "供玩家在说明里查看状态。要实际施加状态，请在效果里添加。",
          "buff",
        );
        refs(
          prefix + "TermLinkList",
          n + "关联术语",
          "供玩家查看术语解释。添加术语不会改变这项能力的效果。",
          "term",
        );
      }
    }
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
      [
        "Duration",
        "持续回合",
        "例如填 3，持续满 3 回合后移除。填 0 不按回合数移除，仍可能被其他效果清除。",
      ],
      [
        "Priority",
        "触发优先级",
        "多个状态同时触发时，数值大的先执行。例如要先加护甲再承受伤害，就把加护甲的状态设得更高。",
      ],
    ]);
    add("IsDeathClear", "死亡时移除", "开启后角色死亡时清除状态。", "toggle");
    choice(
      "OverlayType",
      "重复获得时",
      "叠加层数会在原状态上加层。独立会忽略重复获得。替换会移除旧状态再添加。共存会另加一份。",
      "stack",
      ["无", "叠加层数", "独立", "替换", "允许多个共存"],
    );
    block("LayerCount", "叠加层数", "重复获得时叠加多少层。");
    add("LayerCount.Value", "叠加层数", "例如填 1 表示每次叠加一层。", "text");
    add(
      "OverrideInitLayer",
      "单独设置初始层数",
      "首次获得时想用不同的层数就开启。例如初始 3 层，以后每次只加 1 层。关闭后通常按叠加层数起步。",
      "toggle",
    );
    numbers([
      ["InitLayer", "初始层数", "首次获得这个状态时的层数。"],
      [
        "MaxLayer",
        "层数上限",
        "限制同一份状态最多累积多少层。想让多份状态同时存在，请查看“重复获得时”。",
      ],
    ]);
    group("属性与触发事件");
    attributeChanges(ui, "Arrts");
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
        "无|创建状态|回合开始|回合结束|行动开始|行动结束|攻击|命中|被击|||层数增加|战斗结束|死亡|受伤扣血后|回合开始前|战斗开始|选定技能|检定后|装备武器|死亡前|计算额外骰后|计算额外骰前|理智变化|模组结算（玩家）|获得战斗骰结果|死亡后|规则模组消耗行动力|层数减少|层数变化|友方队伍变化|离开友方队伍|生命变化|受到治疗|指定触发|免疫死亡|进入房间|精神状态改变|自身状态改变|战斗行动后|线索变化|进入战斗|被偷窃后|从储存箱拿取物品|探索行动后|自动选定技能后|特质状态改变|触发信念|消灭敌人|反击开始|反击结束|投掷开始|投掷结束|激活疯狂特质|受击计算伤害前|清除敌人行动|自身属性变化|使角色属性改变|给角色增加状态|首次进入新房间|加工成功|与人物交互检定后|闪避成功|战斗中他人属性变化|生命状态变化后检查战果前|敌方离队|卸下装备|战斗行动造成伤害|探索偷窃前|探索偷窃后|回合结束前|复活|增加召唤物|召唤物死亡|其他状态层数增加|燃运重投扣幸运前|幸运强化前|燃运重投|移除自身|战斗开始前|被转移道具后|增加幸运|扣除幸运|法术触发前|法术生效后|队友状态变化|战斗消耗弹药|完成模组（友方）|敌方增员|受伤扣血前|攻击效果作用于原目标前|状态附加效果|自身获得状态前（含叠层）|攻击方计算伤害前|攻击方算出伤害后、扣血前|受击方算出伤害后、扣血前|自身层数变化前|本回合行动最终确认后|所有角色的回合末效果结束后|选择行动前|最终确定行动目标时|触发绝对免伤的攻击结束后"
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
    add(
      "Events[].OncePerBattleRecordKey",
      "每场战斗一次的记录名",
      "留空不限次数。填写后每场战斗只在首次满足条件时执行。同一份状态里填相同名字的事件共用这一次机会。",
      "text",
    ).optional = true;
    add(
      "Events[].TickWhenRoleSkipsRound",
      "跳过回合时仍结算",
      "持有者跳过回合时，也按战斗回合处理这条事件。",
      "toggle",
    ).optional = true;
    diceConditions(ui, "Events[].DiceCheckElements");
    effects("Events[].Checks", "触发条件", "buffCheck");
    effects("Events[].Funcs", "执行效果", "buffAction");
    group("声音与特效");
    choice(
      "FxPlayType",
      "特效播放方式",
      "选择在状态持续期间一直播放，或只在生效时播放一次。选“无”时不播放特效。",
      "fx",
      ["无", "持续播放", "生效时播放"],
    );
    for (const [p, n] of [
      ["PlayFxInBattle", "仅战斗时播放"],
      ["PlayFxInExplore", "仅探索时播放"],
      ["IsClipLoop", "循环音效"],
    ])
      add(p, n, "开启后" + n + "。", "toggle");
    add(
      "DelayTime",
      "音效延迟",
      "状态生效后等多少秒再播放音效。例如填 0.5 表示等半秒，填 0 立即播放。",
      "decimal",
    );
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
    add(
      "Speaker",
      "发音人",
      "填写这个人物使用的说话人名称。需要改音色或语速时，请到说话人页面调整。",
      "text",
    );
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
    add(
      "AnimSpeed",
      "动画速度",
      "影响全部动作。填 1 原速播放，2 加快一倍，0.5 放慢一半，负数反向播放。",
      "decimal",
    );
    add(
      "IsRandomNoise",
      "随机起始帧",
      "开启后随机挑一帧作为起点，能让多个角色的动作错开。关闭后正向从第一帧开始，倒放从最后一帧开始。",
      "toggle",
    );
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
    choice(
      "HeadIcons[].Type",
      "表情",
      "对白没有指定头像关键词时，游戏按这里的表情编号选图。",
      "expression",
      ["默认", ...Array.from({ length: 9 }, (_, i) => "表情 " + (i + 1))],
    );
    point("HeadIcons[].Offset", "头像偏移");
    list("HeadIcons[].MatchParames", "匹配关键词", "设置用来匹配头像的词。");
    add(
      "HeadIcons[].MatchParames[]",
      "关键词",
      "填写对白里指定的头像关键词，文字要完全一致。对白没有指定关键词时按表情选择头像。",
      "text",
    );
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
      "原速时填 1 停留 0.1 秒，填 2 停留 0.2 秒。也可以在预览中直接填写秒数。",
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
      "为一组动作单独调整挂点、阴影和碰撞框。多个动作共用这一组时，改一次都会生效。",
      "",
      null,
      true,
    );
    block("PointPosDatas[]", "位置配置", "这组位置作用于下列动作。");
    list(
      "PointPosDatas[].AnimKeys",
      "适用动作",
      "选中的动作共用这组位置。未单独指定位置的动作沿用默认位置。",
    );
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
  if (id !== "partner" && profileSheets[id]) {
    add("__type", "记录类型", "游戏用它识别记录。");
    add("EditorSheetKey", "表格标识", "保留原文件的标识。");
    if (id === "buff") add("IconPath", "旧版图标路径", "保留旧版路径。");
  }
  if (id === "module") {
    const [page, label, resource] = projectTargets.marker;
    types.marker = { page, label, resource };
  }
  if (id === "room") {
    eventTargets("item", "person");
    types.sceneImage = { page: "Registry", label: "布景图片", resource: 1021 };
    types.sceneTemplate = { page: "SceneTemplate", label: "场景模板" };
    types.sceneBattle = { page: "Room", label: "战斗房" };
  }
  const groupNames = groups.map(([title]) => title);
  const rules =
    id === "partner"
      ? createCharacterBook(explore, { fields, types, enums, groupNames })
      : createSheetRules({ fields, types, enums });
  if (id === "buff" || id === "module" || fields.some(r => r.short.endsWith(".RoleAttrs"))) {
    // ES3 can omit a field at its default value. Showing it must not write it.
    const optional = new Map();
    for (const row of fields) {
      if (!row.optional) continue;
      const pos = row.short.lastIndexOf(".");
      const parent = row.short.slice(0, pos);
      if (!optional.has(parent)) optional.set(parent, []);
      optional.get(parent).push(row.short.slice(pos + 1));
    }
    rules.childKeys = (path, value, owner) => {
      const rule = rules.field(path);
      if (rule?.childrenFor) return rule.childrenFor(owner);
      // OnConfigReady appends populated singular values to the native lists.
      // Empty legacy slots on a list record are not additional changes.
      const keys = Object.keys(value).filter((key) => {
        if (id === "trait" && value.UseCrazyTraitCount && key === "TargetType")
          return false;
        if (id === "buff" && value.BuffLayerChangeMode === 2 &&
            ["LayerCount", "ChangeToSpecLayer", "SpecLayer"].includes(key))
          return false;
        if (!Array.isArray(value[key + "s"])) return true;
        if (key === "ExDiceData")
          return Object.values(value[key] ?? {}).some((x) => x?.Type);
        return (
          !["RoleAttr", "RoleExAttr", "RoleSkill", "RoleSystemAttr"].includes(
            key,
          ) || !!value[key]?.Type
        );
      });
      for (const key of optional.get(rule?.short) ?? [])
        if (!Object.hasOwn(value, key)) keys.push(key);
      return keys;
    };
  }
  // Branch results reuse their parent's action schema.
  const recursive = id === "trait" ? /\[\d*\]\.(?:SuccessOpts|FailOpts)(?=\[)/g : [
    "text_module",
    "interlude_vacat",
    "interlude_study",
  ].includes(id) && /\[\d*\]\.(?:SucOpt|FailOpt|OptionSucList|OptionFailList|Localization_Dialog\.Complete_Opt)(?=\[)/g;
  const actionPath = (path) => recursive ? path.replace(recursive, "") : path;
  if (recursive) {
    const lookup = rules.field;
    rules.field = (path) => lookup(actionPath(path));
  }
  function entryRule(path) {
    path = actionPath(path);
    const entry = entries.get(path);
    return entry
      ? rules.field(path + "[]" + entry.child)
      : rules.entryRule?.(path);
  }
  function newEntry(path, key, context) {
    path = actionPath(path);
    const entry = entries.get(path);
    if (!entry) return rules.newEntry?.(path, key, context);
    const field = rules.field(path);
    if (field.fixedOrder) return;
    if (
      id === "buff" &&
      field.variant &&
      context.owner?.__type &&
      !field.variant.some((type) => isGameType(context.owner.__type, type))
    )
      return;
    const rule = entryRule(path);
    if (!rule?.lookup)
      return entry.make ? entry.make(key, context.character) : "";
    const resource = rules.target(rule, context.owner)?.resource;
    const hit = rules.select(
      rule,
      key,
      resource ? { ...context, owner: { ReferenceType: resource } } : context,
    );
    if (hit) return entry.make ? entry.make(hit.value, undefined, resource) : hit.value;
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
            (tag &&
              !isGameType(tag, type) &&
              !(
                id === "monster_battle_skill" &&
                isGameType(tag, "MOD.MonsterBattleSkillTableData")
              )) ||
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
