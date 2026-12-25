import { legacyResourceLists } from "./editor-assets.ts";
import { extraSheets, shopFields } from "./extra-fields.mjs";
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
    title: "文字房、区域地图或传送地图",
    root: "Room",
    type: "BaseRoomConfig",
    paths: ["GameModules/*/Room/*.txt"],
  },
};
export const projectTargets = {
  room: ["Room", "房间"],
  speaker: ["Speaker", "说话人"],
  career: ["Career", "职业"],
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
    block(p, "声音设置", "不同配音服务使用不同的参数。只调整你正在用的那组。");
    add(p + ".Type", "配音服务", "沿用原来的配音服务。");
    num(p + ".speaker", "音色编号", "配音服务中的声音编号。");
    num(p + ".speed", "语速", "调整念台词的快慢。");
    num(p + ".pitch", "音调", "调整声音的高低。");
    num(p + ".TSpeaker", "备用音色编号", "另一组配音参数使用的音色。");
    decimal(
      p + ".TSpeed",
      "备用语速",
      "可填写小数，保留原值可沿用之前的语速。",
    );
    str(p + ".EmotionCategory", "情绪", "沿用服务支持的情绪名称。");
    num(p + ".EmotionIntensity", "情绪强度", "调整情绪的明显程度。");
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
      list("Modules", "模块", "每个模块单独保存一组配音记录。", "", () => ({
        ModuleName: "",
        DubbingForm: [],
      }));
    str(p + "ModuleName", "模块名称", "这些台词所属的故事。");
    list(
      p + "DubbingForm",
      "配音记录",
      "修改记录不会生成、移动或删除音频。",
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
      "选择与这句台词关联的声音名称。已有参数单独保留。",
      "speaker",
    );
    add(
      q + ".Content",
      "台词",
      "需要配音的文字。修改后请核对已有录音。",
      "textarea",
    );
    str(q + ".FileName", "录音文件名", "填写已有录音的文件名，包含扩展名。");
    voiceParams(q + ".SpeakerParams");
  }
  if (id === "extra_anim") {
    str("EffectName", "动画名称", "其他文件通过这个名字找到动画。");
    Object.assign(
      add(
        "DefaultPlayAnim",
        "默认动作",
        "从下方的动作中选择要先播放的动作。",
        "text",
        "animation",
      ),
      { control: "local", widget: "下拉选择" },
    );
    decimal("AnimSpeed", "播放速度", "调整整段动画的播放快慢。");
    point("AnimSize", "画面大小");
    str("SortName", "显示层", "同一显示层的图片按显示顺序排列。");
    num("SortOrder", "显示顺序", "调整动画在同层图片中的前后位置。");
    flag("UseLightEffect", "受光照影响", "让场景光照影响这段动画。");
    group("动作与图片");
    list(
      "AnimationList",
      "动作",
      "每个动作由一组连续显示的图片组成。",
      "",
      () => ({ AnimName: "新动作", IsLoop: false, ExtraAnims: [] }),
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
      (key) => ({
        AnimSprite: { ReferenceType: 1023, Key: key },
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
    decimal(f + ".ShowCount", "停留时长系数", "数值越大，画面停留越久。可以在时间轴上直接设置秒数。");
    flag(f + ".IsInternal", "使用内置图片", "启用后请核对内置资源路径。");
    str(f + ".ResLoadPath", "内置资源路径", "仅在使用内置图片时修改。");
    flag(f + ".UseAtals", "使用图集", "从同一张大图中取出指定的小图。");
    str(f + ".SpriteName", "图中名称", "填写图集中小图的名字。");
  }
  if (id === "registry") {
    block(
      "ResourceMap",
      "资源目录",
      "按类型选择资源。删除登记不会删除实际文件。",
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
        "供其他文件选择。改名后请核对使用它的地方。",
      );
      str(
        p + "[].Path",
        "资源路径",
        "从资源目录开始填写，不含扩展名，例如 Resources/Images/logo。",
      );
      str(p + "[].Ext", "扩展名", "包括开头的点，例如 .png。");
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
    block("IntroduceConfig", "模组介绍", "玩家在选择模组时看到的内容。");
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
    num("ShowOrder", "显示顺序", "调整模组在列表中的位置。");
    num("TeamLimit", "队伍人数上限", "控制队伍最多可以有多少人。");
    flag("IsLock", "锁定模组", "标记模组为锁定状态。");
    flag("IsGuide", "新手引导", "将此模组标记为引导内容。");
    flag("IsTutorial", "教程", "将此模组标记为教程。");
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
      "进入时使用房间中的哪条分支。",
    );
    block("Map", "地图", "设置移动点数和地图。");
    num("Map.MovePower", "移动点数", "在地图上移动时可用的点数。");
    local("Map.BigMapKey", "大地图", "选择大地图房间。", "room");
    block("TransferMap", "传送地图", "模组中已登记的传送地图。");
    fixed("TransferMap.List", "地图登记", "调整前请同时核对地图房间。");
    local(
      "TransferMap.List[].MapDataKey",
      "地图房间",
      "引用已登记的传送地图。",
      "room",
    );
    local(
      "TransferMap.List[].ParentMapKey",
      "上级地图",
      "当前地图的上一级。",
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
    flag("TransferMap.List[].IsRoot", "根地图", "这是地图的最上层。");
    group("规则模组地图");
    block("MeshMap", "规则地图", "规则模组按行动次数触发事件或进入不同阶段。");
    for (const [key, title] of [
      ["ActionCostTriggerEvents", "行动事件"],
      ["RuleModuleStageTriggers", "地图阶段"],
    ]) {
      const p = "MeshMap." + key;
      fixed(p, title, "修改已有触发规则，原有剧情条件和效果会保留。");
      choice(
        p + "[].TriggerType",
        "如何计算行动数",
        "按已用次数或可用次数判断。",
        "actionCount",
        ["未指定", "累积行动数", "剩余行动数"],
      );
      num(
        p + "[].TriggerActionCost",
        "触发所需行动数",
        "达到这个行动数时检查触发条件。",
      );
      flag(p + "[].CanClear", "允许清零", "允许清除已累积的行动数。");
      if (key === "RuleModuleStageTriggers") {
        add(p + "[].StageKey", "阶段名称", "剧情用这个名称找到阶段。");
        flag(p + "[].IsDefaultStage", "默认阶段", "将此阶段设为默认阶段。");
      }
    }
    group("模组商店");
    list(
      "Shop",
      "剧情中的商店",
      "编辑已有商店的资金和商品。商店开关和剧情事件会保留。",
      ".ShopKey",
      null,
      true,
    );
    shopFields({ add, ref, resource, group, list }, "Shop[].");
    group("模组记录");
    block("Records", "模组记录", "记录和线索保存在同一份文件中。");
    add("Records.ChaptRecordConfigs", "剧情记录", "保留已有记录。");
    add("Records.ChaptClueConfigs", "线索", "保留已有线索。");
  }
  if (id === "test") {
    block("BornRoom", "试玩起点", "从这里进入试玩。");
    local("BornRoom.RoomKey", "起始房间", "选择试玩时进入的房间。", "room");
    num("BornRoom.Branch", "起始分支", "填写要测试的房间分支编号。");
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
    for (const [k, n] of Object.entries({
      Strength: "力量",
      Dexterity: "敏捷",
      Intelligence: "智力",
      WillPower: "意志",
      Constitution: "体质",
      HP_Extra: "额外生命",
      MP_Extra: "额外魔力",
      Gold: "金钱",
      Bullets: "子弹",
      Luck: "幸运",
      Armor: "护甲",
    }))
      num(p + k, n, "设置试玩开始时的" + n + "。");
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
    decimal("ResTrigger.CoverYOffest", "背景上下偏移", "沿竖直方向移动背景。");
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
    point("BgRootLocalPos", "背景位置", true);
    point("BgRootLocalScale", "背景缩放", true);
    flag("IsRoot", "根地图", "标记为最上层地图。");
    local("ParentKey", "上级地图", "从这张地图返回哪一张地图。", "room");
    decimal("CameraSize", "镜头大小", "调整镜头显示的范围。");
    point("CameraPos", "镜头位置");
    block("Auido", "声音", "设置房间音乐。");
    audio("Auido.DefaultAudio");
    block("ActionPowerTrigger", "行动点", "设置地图行动点。");
    num(
      "ActionPowerTrigger.MaxPower",
      "行动点上限",
      "地图上最多可以储存的行动点数。",
    );
    fixed("MapLevelData", "阶段说明", "保留每段说明原来的触发条件。");
    loc("MapLevelData[].Des", "阶段内容", "进入这一阶段时的说明。", true);
    group("房间内容");
    fixed(
      "Lines",
      "对白与选项",
      "按文字查找对白、旁白和按钮。由脚本生成的台词请在源码中查看。",
    );
    loc("Lines[].slot", "文字", "修改玩家看到的文字，不改变执行顺序。", true);
    fixed("Nodes", "地图地点", "在这里编辑各地点的位置、消耗和去向。");
    const p = "Nodes[].";
    add(p + "Key", "地点标识", "供事件引用。");
    loc(p + "NodeName", "地点名称", "地图上显示的名字。");
    loc(
      p + "AddExtraTips",
      "地点提示",
      "向玩家补充说明前往这里的注意事项。",
      true,
    );
    flag(p + "IsStartNode", "初始地点", "设置地图上的起点。");
    flag(p + "IsRoot", "根地点", "标记为根节点。");
    local(p + "BindMapKey", "子地图", "选择下一级地图。", "room");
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
    num(p + "Branch.Index", "分支编号", "请确认目标房间有这个分支。");
    fixed(p + "ExtraDesList", "条件提示", "保留提示对应的触发条件。");
    loc(
      p + "ExtraDesList[].Des",
      "提示文字",
      "满足已有条件时显示的内容。",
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
    flag(p + "IsRepeatConsume", "重复扣点", "再次前往时仍消耗行动点。");
    flag(p + "IsRepeatedly", "可重复进入", "允许玩家多次前往这里。");
    flag(
      p + "UseCustomPoint",
      "指定显示位置",
      "开启后可以修改地点在地图上的位置。",
    );
    point(p + "TarUIPos", "显示位置");
    for (const [k, n] of [
      ["DisplayChecks", "显示条件"],
      ["TriggerChecks", "进入条件"],
    ])
      add(p + k, n, "保留原有的" + n + "。");
  }
}
