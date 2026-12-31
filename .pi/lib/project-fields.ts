import { legacyResourceLists } from "./editor-assets.ts";
import { extraSheets, shopFields } from "./extra-fields.ts";
export const projectSheets = {
  ...extraSheets,
  speaker: {
    title: "说话人",
    type: "SpeakerConfigData",
    paths: ["Game/Speaker/*.txt"],
  },
  extra_anim: {
    title: "贴图动画",
    type: "CustomSpriteConfigData",
    paths: ["Game/ExtraAnim/*.txt"],
  },
  registry: {
    title: "资源登记",
    root: "ResourceReferenceConfigure",
    type: "ResourceReferenceConfigure",
    paths: ["InternalConfigure.txt"],
  },
  voice: {
    title: "模块配音",
    type: "VoiceDubbingForm",
    paths: ["Voice/*/AISpeaker/*/Record.txt", "Voice/*/AISpeaker/Record.txt"],
  },
  voice_list: {
    title: "配音总表",
    root: "VoiceDubbingForm",
    type: "VoiceDubbingForm",
    paths: ["Voice/*/Config/All.txt"],
  },
  module: {
    title: "模组总览",
    root: "Module",
    type: "ModuleConfig",
    paths: ["GameModules/*/ModuleForm.txt"],
  },
  test: {
    title: "试玩起点",
    type: "RTE_TestConfig",
    paths: ["TestConfig.txt"],
  },
  room: {
    title: "房间、地图与场景模板",
    root: "Room",
    type: "BaseRoomConfig",
    paths: ["GameModules/*/Room/*.txt"],
  },
};
export const projectTargets = {
  room: ["Room", "房间"],
  speaker: ["Speaker", "说话人"],
  career: ["Career", "职业"],
  relationIcon: ["Registry", "关系技能图标", 1010],
  shopPicture: ["Registry", "商店人物", 1019],
  closeUp: ["Registry", "特写", 1003],
  music: ["Registry", "背景音乐", 1],
  cover: ["Registry", "模组封面", 1009],
  marker: ["Registry", "地点图标", 1012],
  scene: ["Registry", "文字房背景", 1013],
  mapBg: ["Registry", "地图背景", 1020],
  effectFrame: ["Registry", "动画图片", 1023],
};
const resourceNames = [
  "头像",
  "插画",
  "特写",
  "物品图标",
  "神话图标",
  "战技图标",
  "状态图标",
  "法术图标",
  "模组封面",
  "关系技能",
  "人物图片",
  "地点图标",
  "文字房背景",
  "探索技能",
  "标志",
  "选项提示",
  "成就",
  "人物动作",
  "商店人物",
  "地图背景",
  "场景贴图",
  "场景预览",
  "贴图动画",
];
export function resourceName(type) {
  return (
    { 1: "背景音乐", 2: "音效", 10002: "人物模型" }[type] ??
    resourceNames[type - 1001] ??
    "资源分类 " + type
  );
}
export function projectFields(
  id,
  { add, ref, group, list, block, loc, numbers, point, resource, refs, choice },
) {
  const str = (p, n, h) => add(p, n, h, "text"),
    flag = (p, n, h) => add(p, n, h, "toggle"),
    num = (p, n, h) => add(p, n, h, "integer"),
    decimal = (p, n, h) => add(p, n, h, "decimal");
  const local = (p, n, h, k) =>
    Object.assign(ref(p, n, h, k), {
      scope: "Mod",
      type: "string|null",
      from:
        k === "speaker" ? "当前 Mod 的说话人名称。" : "当前 Mod 的房间标识。",
    });
  const fixed = (p, n, h) => list(p, n, h, "", () => {}, true);
  function voiceParams(p) {
    block(p, "声音设置", "只改当前配音服务对应的参数。更改设置不会重新生成已有的录音。");
    add(p + ".Type", "配音服务", "沿用原来的配音服务。");
    num(p + ".speaker", "讯飞音色编号", "使用讯飞配音时，按游戏里的讯飞发音人编号选声音。腾讯有单独的编号。");
    num(p + ".speed", "讯飞语速", "讯飞的语速从 0 到 10，默认 5。想让角色说慢些，可以先试 4。");
    num(p + ".pitch", "讯飞音调", "讯飞的音调默认是 50。调高会让声音更尖，调低会更低沉。");
    num(p + ".TSpeaker", "腾讯音色编号", "使用腾讯配音时填写对应的音色编号。和讯飞的编号分开设置。");
    decimal(
      p + ".TSpeed",
      "腾讯语速",
      "腾讯语速默认是 0。负数放慢，正数加快。游戏的配音面板允许从 -2 调到 6。",
    );
    str(p + ".EmotionCategory", "腾讯情绪", "填写所选腾讯音色支持的情绪名称。默认的 neutral 表示中性语气。");
    num(p + ".EmotionIntensity", "腾讯情绪强度", "默认是 100。游戏里可从 50 调到 200，数值越大，情绪越明显。");
  }
  function audio(p) {
    block(p, "背景音乐", "进入时播放的音乐。");
    resource(
      p + ".AudioReference",
      "音乐",
      "从已登记的背景音乐中选择。",
      "music",
    );
    decimal(p + ".Volume", "音量", "调整这段音乐的响度。");
    decimal(p + ".FadeTime", "淡入淡出时间", "调整音乐切换时的过渡时间。");
  }
  if (id === "speaker") {
    str(
      "RoleName",
      "说话人名称",
      "配音记录通过这个名字找到声音。改名后请检查对应台词。",
    );
    add(
      "TestStr",
      "试读台词",
      "保存供试读的句子。这里不会合成声音。",
      "textarea",
    );
    voiceParams("Parames");
  }
  if (id === "voice" || id === "voice_list") {
    const p = id === "voice" ? "" : "Modules[].",
      q = p + "DubbingForm[]";
    if (p)
      list("Modules", "模块", "这里按模块汇总台词。修改总表不会自动改写各模块单独保存的配音记录。", "", () => ({
        ModuleName: "",
        DubbingForm: [],
      }));
    str(p + "ModuleName", "模块名称", "填写这些台词所属的模块名，便于与对应的配音记录核对。");
    list(
      p + "DubbingForm",
      "配音记录",
      "修改这里只影响当前文件。不会同步改写其他配音表，也不会生成、移动或删除录音。",
      "",
      () => ({
        FileName: "",
        RoleName: "",
        Speaker: "",
        Content: "",
        SpeakerParams: null,
      }),
    );
    str(q + ".RoleName", "角色名称", "这句台词是谁说的。");
    local(
      q + ".Speaker",
      "说话人",
      "选择给这句台词配音的说话人。更换说话人不会覆盖这条记录里单独保存的声音设置。",
      "speaker",
    );
    add(
      q + ".Content",
      "台词",
      "需要配音的文字。修改后请核对已有录音。",
      "textarea",
    );
    str(q + ".FileName", "录音文件名", "填已有录音的完整文件名，包含扩展名。改这里不会重命名磁盘上的文件。");
    voiceParams(q + ".SpeakerParams");
  }
  if (id === "extra_anim") {
    str("EffectName", "动画名称", "其他文件通过这个名字找到动画。");
    Object.assign(
      add(
        "DefaultPlayAnim",
        "默认动画段",
        "在没有指定动画段时，先播放这里选的那一段。",
        "text",
        "animation",
      ),
      { control: "local", widget: "下拉选择" },
    );
    decimal("AnimSpeed", "播放速度", "影响全部动作。填 1 原速播放，2 加快一倍，0.5 放慢一半，负数反向播放。");
    point("AnimSize", "画面大小");
    str("SortName", "显示层", "选择动画和哪些图片排在同一层。想调整同层图片之间的遮挡，请改显示顺序。");
    num("SortOrder", "显示顺序", "同一层里，数值较大的图片通常挡在数值较小的图片前面。");
    flag("UseLightEffect", "受光照影响", "用于标记动画是否受光照影响。当前版本未确认它会改变画面亮度，建议保留原值。");
    group("动作与图片");
    list(
      "AnimationList",
      "动作",
      "每个动作由一组连续显示的图片组成。",
      "",
      (key) => ({ AnimName: key || "新动作", IsLoop: false, ExtraAnims: [] }),
    );
    const a = "AnimationList[]",
      f = a + ".ExtraAnims[]";
    str(a + ".AnimName", "动作名", "默认动作按这个名字匹配。");
    flag(a + ".IsLoop", "循环播放", "播完最后一张后再从头播放。");
    list(
      a + ".ExtraAnims",
      "画面帧",
      "按顺序播放这些图片。",
      ".AnimSprite.Key",
      (key, _, type = 1023) => ({
        AnimSprite: { ReferenceType: type, Key: key },
        IsInternal: false,
        ResLoadPath: null,
        UseAtals: false,
        SpriteName: null,
        ShowCount: 1,
      }),
    );
    resource(
      f + ".AnimSprite",
      "帧图片",
      "这一帧显示哪张图片。",
      "effectFrame",
    );
    decimal(f + ".ShowCount", "停留时长系数", "原速时填 1 停留 0.1 秒，填 2 停留 0.2 秒。也可以在预览中直接填写秒数。");
    flag(f + ".IsInternal", "使用内置图片", "启用后请核对内置资源路径。");
    str(f + ".ResLoadPath", "内置资源路径", "仅在使用内置图片时修改。");
    flag(f + ".UseAtals", "使用图集", "从同一张大图中取出指定的小图。");
    str(f + ".SpriteName", "图中名称", "同一张图集里有多张小图时，填这一帧对应的小图名。使用单张图片时不用填。");
  }
  if (id === "registry") {
    block(
      "ResourceMap",
      "资源目录",
      "先按用途选分类，例如人物头像或物品图标，再登记文件。删除登记会影响引用，磁盘上的图片仍会保留。",
    );
    function entries(p, n) {
      list(p, n, "每项把游戏用的名字指向实际文件。", "", () => ({
        Key: "",
        Path: "",
        Ext: "",
      }));
      str(
        p + "[].Key",
        "引用名称",
        "其他页面通过这个名字找到文件。改名后请重新选择对应资源，否则原来的引用可能找不到它。",
      );
      str(
        p + "[].Path",
        "资源路径",
        "从当前 Mod 的 Assets 文件夹里面开始写。例如图片在 Assets/Resources/Images/logo.png，这里填 Resources/Images/logo，扩展名另填。",
      );
      str(p + "[].Ext", "扩展名", "填文件名最后一段，带上开头的点。例如 logo.png 填 .png。");
    }
    for (const [type, name] of Object.entries(legacyResourceLists)) {
      entries("ResourceMap." + type, resourceName(type));
      entries(name, resourceName(type));
    }
    for (const n of [10001, 10003])
      entries("ResourceMap." + n, resourceName(n));
  }
  if (id === "module") {
    choice(
      "Type",
      "模组类型",
      "选择探索、文字或规则玩法。更改类型不会自动生成相应地图。",
      "moduleType",
      ["探索模组", "文字模组", "规则模组"],
    );
    add("ModuleKey", "模组标识", "房间通过这个标识关联模组。");
    block("IntroduceConfig", "模组介绍", "玩家选择模组时看到的内容和开场事件。").initial = {
      BeforeStartConfig: { ConfigOpts: [], ConfigAfterOpts: [] },
    };
    loc(
      "IntroduceConfig.Localization_Name",
      "模组名称",
      "显示在模组列表中的标题。",
    );
    loc(
      "IntroduceConfig.Localization_Des",
      "模组介绍",
      "让玩家了解故事背景和目标。",
      true,
    );
    resource(
      "IntroduceConfig.ModuleCoverReference",
      "模组封面",
      "选择展示在列表中的图片。",
      "cover",
    );
    audio("IntroduceConfig.Audio");
    num("ShowOrder", "显示顺序", "数值小的模组排在前面。想把模组往前移，可以试着调低这个数字。");
    num("TeamLimit", "队伍人数上限", "控制队伍最多可以有多少人。");
    flag("IsLock", "锁定模组", "开启后，普通模组选择列表会跳过这个模组。想让玩家能找到它，请关闭并检查其他解锁条件。");
    flag("IsGuide", "新手引导", "让游戏在寻找新手引导时能选到这个模组。普通剧情一般关闭。");
    flag("IsTutorial", "教程", "开启后按教程处理，普通模组选择列表会跳过它。制作常规剧情时请关闭。");
    flag(
      "IsTransferMapOn",
      "启用地图快速旅行功能",
      "让玩家通过地图前往其他地点。请先设置传送地点，再到各个房间选择是否允许从那里出发。",
    );
    group("阶段与房间");
    list("Stages", "阶段", "按剧情顺序安排不同阶段。", "", () => ({
      Name: "新阶段",
      Rooms: [],
    }));
    str("Stages[].Name", "阶段名称", "给这段剧情起个便于识别的名字。");
    list(
      "Stages[].Rooms",
      "阶段房间",
      "选择此阶段可以用到的房间。",
      "",
      (key, v) => ({
        IsBornRoom: false,
        ModuleKey: v.ModuleKey,
        DataKey: "",
        ActiveBranchId: 0,
      }),
    );
    local(
      "Stages[].Rooms[].DataKey",
      "房间",
      "选择这个阶段使用的房间。",
      "room",
    );
    flag(
      "Stages[].Rooms[].IsBornRoom",
      "起始房间",
      "玩家从这个房间开始。请核对本阶段的其他起点。",
    );
    num(
      "Stages[].Rooms[].ActiveBranchId",
      "起始分支",
      "同一房间可以有多套布置。填房间里已有的分支编号，决定进入时看到哪一套。",
    );
    block("Map", "地图", "设置移动点数和地图。");
    num("Map.MovePower", "移动点数", "在地图上移动时可用的点数。");
    local("Map.BigMapKey", "大地图", "选择模组使用的大地图房间。要设置快速旅行时先显示哪张地图，请看传送地图中的“根地图”。", "room");
    block("TransferMap", "传送地图", "模组中已登记的传送地图。");
    fixed("TransferMap.List", "地图登记", "调整前请同时核对地图房间。");
    local(
      "TransferMap.List[].MapDataKey",
      "地图房间",
      "选择这张传送地图对应的房间。要改地图里的地点和去向，请打开这个房间。",
      "room",
    );
    local(
      "TransferMap.List[].ParentMapKey",
      "上级地图",
      "玩家从这张子地图返回时，回到这里选择的地图。",
      "room",
    );
    fixed(
      "TransferMap.List[].NodeList",
      "地图地点",
      "这里的图标用于模组中登记的传送地图。",
    );
    resource(
      "TransferMap.List[].NodeList[].NodeReference",
      "地点图标",
      "选择这个地点在地图上显示的图标。",
      "marker",
    );
    flag("TransferMap.List[].IsRoot", "根地图", "没有指定其他地图时，快速旅行会从这张地图打开。游戏选列表中第一张勾选的地图。");
    group("规则模组地图");
    block("MeshMap", "规则地图", "规则模组按行动次数触发事件或进入不同阶段。").initial = {
      ActionCostTriggerEvents: [], RuleModuleStageTriggers: [],
    };
    for (const [key, title] of [
      ["ActionCostTriggerEvents", "行动事件"],
      ["RuleModuleStageTriggers", "地图阶段"],
    ]) {
      const p = "MeshMap." + key;
      const stage = key === "RuleModuleStageTriggers";
      const triggers = list(
        p,
        title,
        stage ? "例如剩余 13 点行动力时进入黄昏。每个阶段可以有自己的条件和步骤。" : "设置行动点数，再选择满足条件时执行的步骤。",
        "",
        () => ({
          ...(stage ? { IsDefaultStage: false, StageKey: "新阶段" } : {}),
          TriggerType: 2,
          TriggerActionCost: 0,
          CanClear: false,
          TriggerLimitCount: 1,
          TriggerLoc: { TarKey: null, SheetKey: "", InputText: null, Characteristic: null },
          Checks: [],
          Opts: [],
        }),
      );
      triggers.initial = [];
      triggers.optional = true;
      choice(
        p + "[].TriggerType",
        "如何计算行动数",
        "累积行动数看已经用了几次，剩余行动数看还能用几次。请配合下方的触发次数设置。",
        "actionCount",
        ["未指定", "累积行动数", "剩余行动数"],
      );
      num(
        p + "[].TriggerActionCost",
        "触发所需行动数",
        "例如上面选累积行动数，这里填 3，就在用到第 3 次行动时检查条件。",
      );
      flag(p + "[].CanClear", "允许清零", "按累积行动数触发时，允许清除已累积的行动数。");
      num(p + "[].TriggerLimitCount", "最多触发几次", "按累积行动数触发时，限制这条规则可以触发的次数。");
      loc(p + "[].TriggerLoc", "触发提示", "按剩余行动数触发时，用一句话说明这个时间点会发生什么。");
      if (stage) {
        str(p + "[].StageKey", "阶段名称", "剧情用这个名称找到阶段。改名后也要修改引用它的事件。");
        flag(p + "[].IsDefaultStage", "默认阶段", "将此阶段设为默认阶段。");
      }
    }
    group("模组商店");
    list(
      "Shop",
      "剧情中的商店",
      "编辑已有商店的资金、商品和剧情。每家商店的事件单独设置。",
      ".ShopKey",
      null,
      true,
    );
    shopFields({ add, ref, resource, group, list }, "Shop[].");
    flag("Shop[].OverridePriceConfig", "自定义议价结果", "开启后，游戏会根据议价成功或失败的结果，检查对应的条件并执行步骤。").optional = true;
    const itemEvents = "Shop[].ItemOptDatas";
    const triggers = list(itemEvents, "商品事件", "玩家点击、买入或卖出商品时，按顺序检查这里的事件。", "", () => ({
      TarItemId: 0, AnyItme: true, TriType: 1, Checks: [], options: [],
    }));
    triggers.initial = [];
    triggers.optional = true;
    choice(itemEvents + "[].TriType", "触发时机", "选择玩家对商品做什么时触发。买入和卖出都从玩家的角度看。",
      "itemTrigger", ["未指定", "点击商品", "买入商品", "卖出商品"]);
    flag(itemEvents + "[].AnyItme", "任意商品", "开启后所有商品都可触发。请将下方商品设为「未指定」，避免重复触发。");
    ref(itemEvents + "[].TarItemId", "指定商品", "只想对这件商品触发时，先关闭「任意商品」。", "item").zeroUnset = true;
    group("模组记录");
    block("Records", "模组记录", "记录和线索保存在同一份文件中。");
    add("Records.ChaptRecordConfigs", "剧情记录", "保留已有记录。");
    add("Records.ChaptClueConfigs", "线索", "保留已有线索。");
  }
  if (id === "test") {
    block("BornRoom", "试玩起点", "从这里进入试玩。");
    local("BornRoom.RoomKey", "起始房间", "直接从这里开始试玩，方便跳到想测试的剧情。不会改变玩家正式开局的房间。", "room");
    num("BornRoom.Branch", "起始分支", "填所选房间里已有的分支编号。想看同一房间的另一套布置时，只改这里即可。");
    group("试玩队伍");
    fixed("Charators", "试玩人物", "只改这次试玩中的人物副本。");
    const p = "Charators[].";
    add(p + "CharacterId", "人物编号", "核对正在修改的试玩人物。");
    block(p + "CharacterName", "人物名称", "试玩角色的名字。");
    add(
      p + "CharacterName.InputText",
      "人物名称",
      "保留角色原来的名称与翻译。",
    );
    resource(
      p + "CharacterIconReference",
      "人物头像",
      "选择试玩角色的头像。",
      "portrait",
    );
    ref(
      p + "RoleModeName",
      "人物外观",
      "选择试玩人物在场景中的外观。",
      "model",
    );
    for (const [k, n, help] of [
      ["Strength", "力量", "影响试玩角色空手攻击的伤害。"],
      ["Dexterity", "敏捷", "影响试玩角色的基础闪避和战斗速度。"],
      ["Intelligence", "智力", "影响初始魔法值。想直接增加几点魔法值，请改额外魔力。"],
      ["WillPower", "意志", "影响试玩角色初始的精神值。"],
      ["Constitution", "体质", "影响初始生命值。只想多给几点生命，请改额外生命。"],
      ["HP_Extra", "额外生命", "在基础生命上再增加多少点。填 10 多 10 点，填 0 不额外增加。"],
      ["MP_Extra", "额外魔力", "在基础魔法值上再增加多少点。填 0 不额外增加。"],
      ["Gold", "金钱", "试玩开始时角色带多少钱，方便测试购买商品。"],
      ["Bullets", "子弹", "试玩开始时携带的弹药。测试枪械时还要配好武器。"],
      ["Luck", "幸运", "试玩开局的幸运点数。测试消耗幸运的行动时可以调高。"],
      ["Armor", "护甲", "试玩角色的基础防护。测试普通伤害时可以调高，直接伤害会忽略护甲。"],
    ]) num(p + k, n, help);
    ref(p + "BaseWeapon", "基础武器", "选择试玩时使用的基础武器。", "item");
    for (const [k, n, kind] of [
      ["ItemBagList", "背包物品", "item"],
      ["ItemWeaponList", "武器", "item"],
      ["ItemEquipmentList", "装备", "item"],
      ["Magiclist", "法术", "magic"],
      ["Bufflist", "状态", "buff"],
    ]) {
      block(p + k, n, "试玩时带入的" + n + "。");
      refs(p + k + ".Ids", n, "从列表选择试玩时带入的" + n + "。", kind);
    }
    for (const [k, n] of [
      ["Clues", "线索"],
      ["RuleClues", "规则线索"],
      ["GlobalRecords", "全局记录"],
    ])
      add(k, n, "保留原来的试玩条件。");
  }
  if (id === "room") {
    add("RoomKey", "房间标识", "其他房间通过这个名字找到这里。");
    loc("Localization_RoomName", "房间名称", "玩家看到的房间名。");
    flag(
      "IsActiveTransferMap",
      "允许从这里快速旅行",
      "先在模组总览开启快速旅行。勾选后，玩家默认可以从这里用地图离开。取消勾选后，通常要走门或出口。剧情可以改变这项设置。",
    );
    block("ResTrigger", "画面", "控制文字房的默认画面。");
    resource(
      "ResTrigger.DefaultRoomCover",
      "房间背景",
      "未触发其他画面时显示的背景。",
      "scene",
    );
    fixed(
      "ResTrigger.TriggerDatas",
      "条件画面",
      "满足对应条件时，房间会切换背景。",
    );
    resource(
      "ResTrigger.TriggerDatas[].RoomCoverRes",
      "条件背景",
      "选择触发这项条件后显示的背景。",
      "scene",
    );
    decimal("ResTrigger.CoverYOffest", "背景上下偏移", "调整背景图在画面中的上下位置。上下留白不合适时可以小幅调整，图片大小不变。");
    resource(
      "ResTrigger.DefaultIcon",
      "地点图标",
      "选择这个房间的默认图标。",
      "marker",
    );
    block("MapBgTrigger", "地图画面", "设置默认背景。");
    resource(
      "MapBgTrigger.DefaultMapBg",
      "地图背景",
      "选择区域地图的底图。",
      "mapBg",
    );
    fixed("MapBgTrigger.TriggerDatas", "条件背景", "满足对应条件时，改用这张地图背景。");
    resource("MapBgTrigger.TriggerDatas[].RoomCoverRes", "替换背景", "选择满足条件时显示的背景。", "mapBg");
    point("BgRootLocalPos", "背景位置", true);
    point("BgRootLocalScale", "背景缩放", true);
    flag("IsRoot", "根地图", "把这张地图作为最上层。快速旅行会打开模组总览里第一张设为根地图的地图。");
    local("ParentKey", "上级地图", "在子地图点返回时要回到哪张图。保存后会同步到模组总览里已登记的地图。", "room");
    decimal("CameraSize", "镜头大小", "决定画面能看到多大一片区域。想移动取景中心请改镜头位置，想改底图大小请改背景缩放。");
    point("CameraPos", "镜头位置");
    block("Auido", "声音", "设置房间音乐。");
    audio("Auido.DefaultAudio");
    fixed("Auido.AudioTriggers", "条件音乐", "为每首备选音乐设置切换条件。");
    audio("Auido.AudioTriggers[].Audio");
    block("ActionPowerTrigger", "行动点", "设置地图上的行动预算。各个地点需要扣多少点，请在对应地点设置。");
    num(
      "ActionPowerTrigger.MaxPower",
      "行动点上限",
      "地图上最多可以储存的行动点数。",
    );
    fixed("MapLevelData", "阶段说明", "根据条件决定打开传送地图时显示哪段说明。");
    loc("MapLevelData[].Des", "阶段内容", "进入这一阶段时的说明。", true);
    group("房间内容");
    fixed(
      "Lines",
      "对白与选项",
      "按文字查找对白、旁白和按钮。由脚本生成的台词请在源码中查看。",
    );
    loc("Lines[].slot", "文字", "修改玩家看到的文字，不改变执行顺序。", true);
    fixed("Nodes", "地图地点", "在这里编辑各地点的位置、消耗和去向。保存传送地图时，已登记地点的位置、名称、图标、去向和条件提示会同步到模组总览。");
    const p = "Nodes[].";
    add(p + "Key", "地点标识", "供事件引用。");
    loc(p + "NodeName", "地点名称", "地图上显示的名字。");
    loc(
      p + "AddExtraTips",
      "地点提示",
      "向玩家补充说明前往这里的注意事项。",
      true,
    );
    flag(p + "IsStartNode", "初始地点", "没有上次地点记录时，地图会先选中这里。已有记录时优先选上次的地点。");
    flag(p + "IsRoot", "根地点", "建议保留原值。要设置第一次选中的地点，请改“初始地点”。要设置最上层地图，请改“根地图”。");
    local(p + "BindMapKey", "子地图", "从这个地点展开另一张地图时，选择要打开的那张传送地图。要直接进场景，请设置目的房间。", "room");
    resource(
      p + "NodeReference",
      "地点图标",
      "选择显示在传送地图上的图标。",
      "marker",
    );
    block(p + "EnterRoomOpt", "进入房间", "设置目的地。");
    local(
      p + "EnterRoomOpt.RoomKey",
      "目的房间",
      "改变地点指向的房间。已配对的跳转动作会一起更新。",
      "room",
    );
    str(
      p + "EnterRoomOpt.TargetNodeKey",
      "落脚点",
      "填写目的房间中的位置名称。更换房间后请一起修改这里。",
    );
    block(p + "Branch", "目的分支", "进入房间后切换分支。");
    num(p + "Branch.Index", "分支编号", "填目的房间里已有的分支编号，决定到达后显示哪套布置。落脚点决定人物站在哪里。");
    fixed(p + "ExtraDesList", "条件提示", "玩家选中地点时，显示满足条件的提示。");
    loc(
      p + "ExtraDesList[].Des",
      "提示文字",
      "满足条件时显示的内容。",
      true,
    );
    point(p + "Position", "相对父物体的位置", true);
    add(p + "spawn", "落脚点", "到达房间后出现在哪里。");
    add(
      p + "destination",
      "目的房间",
      "该地点还有其他跳转设置，请在源码中一并处理。",
    );
    local(p + "NextMapKey", "下一张地图", "前往的地图房间。", "room");
    num(p + "Consume", "消耗行动点", "前往这里需要花费的行动点数。");
    flag(p + "IsRepeatConsume", "重复扣点", "开启后每次前往都扣行动点。关闭后再次前往不重复扣点。能否再进由“可重复进入”决定。");
    flag(p + "IsRepeatedly", "可重复进入", "允许玩家多次前往这里。");
    flag(
      p + "UseCustomPoint",
      "指定玩家标记位置",
      "开启后把地图上的玩家标记移到下方指定的位置。关闭后标记跟随地点。不会改变进房后的落脚点。",
    );
    point(p + "TarUIPos", "玩家标记位置");
    list(p + "OptionsDatas", "地点事件", "可以为同一个地点添加多个事件。触发时按列表顺序分别检查条件。", "", () => ({
      EType: 1, Checks: [], Options: [],
    })).initial = [];
    choice(p + "OptionsDatas[].EType", "触发时机", "选中地点时可显示线索，前往地点时可安排剧情。打开地图时的事件用于更新地图。", "mapEvent", {
      0: "未指定", 1: "选中地点时", 3: "前往地点时", 4: "打开地图时",
    });
  }
}
