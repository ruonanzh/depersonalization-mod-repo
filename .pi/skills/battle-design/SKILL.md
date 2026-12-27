---
name: battle-design
description: 查看房间里的战斗遭遇、角色和结果，或编辑能否逃脱与单波遭遇中的敌人时使用。
---

# 战斗与敌人编辑页

在事件中安排战斗，设置敌人、逃跑和胜负去向。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"HUANGYANYUQIZHA"})`，从 `ModuleForm.txt` 同级读取 `Room/JIAOTANGRUKOU.txt`，查 `GamePlayEvent.NPC.EnterFightOption`、`MonsterCfgIds` 和 `ConfigSuc_Opt`。用 `inspect_game_data({"action":"record","table":"MonsterBattleSkill","id":"1"})` 另看原版敌方战技的结构。

## 重点字段

沿动作类型找到正确遭遇。场地、波次、战斗角色和胜负行为分开处理。

- `GamePlayEvent.NPC.EnterFightOption`　战斗动作。
- `MonsterCfgIds`　敌人。
- `ConfigSuc_Opt`　胜利后动作。

查 `OverrideFight` 所在的动作。核对 `CanEscape` 和 `Battlefield`。需要确认默认战场时，查看房间的 `DefaultBattleScene`。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

按事件定位，只改该场战斗。不要顺带改敌人模板或战场布局。

涉及其他文件时，按改动选择[战斗房](../battle-room-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)、[人物战斗配置](../character-battle-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)。

换敌人核对目标波次和人物引用。改胜负才核对相应去向，未改的波次保留。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写遭遇、敌人与战技

在 `GameModules/<模块目录>/Room/<房间文件>.txt` 中定位对应的 `NPC.EnterFightOption`，写遭遇的敌人、逃脱、战场和胜负去向。敌人战斗字段写在 `Game/Charator/<角色ID>.txt`。我方和敌方战技分别写 `Game/BattleSkill/<ID>.txt` 和 `Game/MonsterBattleSkill/<ID>.txt`，按各自 `Id` 定位。房间触发条件按所属房间 SKILL 处理。

**按需求找样例。** 在房间中筛 `EnterFightOption`，按玩家所需的单波、多波、可逃脱与胜负结果核对实际赋值。单波找 `MonsterCfgIds`，多波查非空的 `CustomWaveMonsters`。需要战后剧情时读 `ConfigSuc_Opt`、`ConfigFail_Opt` 或 `ConfigEscape_Opt` 中对应的分支。改敌人技能时再按其角色记录追到实际战技。

查找原版特效时，用 `find_game_asset`，将 `kind` 设为 `effect`。核对目标字段。特效预制件使用 `ReferenceType=10001`，通用战斗表现使用 `CommonEffectId`，帧特效使用 `EffectName`。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作战斗编辑页

交付新增或修改的遭遇时，为涉及的遭遇生成或更新战斗编辑页，并从成品总页链接。

从成品总页或房间页进入独立战斗页。页面放在同一 `.preview` 目录，用相对链接返回总页和已有的房间页。用 `node tools/list-battle-fields.mjs <房间文件> [筛选] [--game <StreamingAssets>] [候选角色ID...]` 读取遭遇、战斗场景、敌人技能引用和胜负去向。筛选可用触发文字或动作位置。

敌人卡沿角色 ID 找 `Game/Charator`，按 [character-design](../character-design/SKILL.md) 展示该位置实际使用的头像或模型。场内单位有外观覆盖时按实例核对。新选敌人外观或战斗场景时，先核对同类原版素材。

敌人已有战斗能力页时，链接到该页。需要配置敌人自身的属性、技能或战斗 AI 时，按 [角色战斗能力](../character-battle-design/SKILL.md) 处理。

按 [battle-art-design](../battle-art-design/SKILL.md) 核实并展示当前战技图标。敌方战技用 `MonsterBattleSkill.<正整数ID>.MonsterSkillIconReference`，我方战技用 `BattleSkill.<正整数ID>.BattleSkillIconReference`。核对 `Game/MonsterBattleSkill/<ID>.txt` 或 `Game/BattleSkill/<ID>.txt` 中对应的引用。

敌人头像和模型只展示，链接到已有的人物页。只为本页负责的战技记录提供入口。按 `BattleSkillData.GetIcon` 核对实际图标。怪物战技且 `MonsterSkillIconReference` 非空时用该引用。否则，仅在 `UseCustomIcon` 为真且 `BattleSkillIconReference` 非空时用后者。按 `ActionType` 取得的公共图标只展示。保留 `UseCustomIcon` 原值。用记录的 `Id` 替换 `<正整数ID>`。当前独立图标为空或来源不明时只展示。按 [素材控件](../mod-page/SKILL.md#素材控件) 在可换图的预览下方添加「生成提示词」文本域。用目标填写 `data-asset-prompt-for`，用 `assetPrompt.<目标>` 填写 `name`。文本域不加 `data-field-binding`。

用 `escapeField` 绑定「能否逃脱」下拉框。选项值用 `true`、`false`，按 `canEscape` 预选。自定义单波遭遇使用角色配置生成敌人时，给每个位置单独放一个下拉框。用 `enemies[].field` 绑定，选项值用角色 ID，只提供 `characters` 中已核对来源的角色。按当前位置预选，保留顺序和重复条目。没有返回字段的内容只展示。

把字段用作控件名，再加 `data-field-binding`。当前值只在控件里显示。点「检查并保存」局部写回房间。回读时核对敌人位置、战技引用和胜利、失败、逃脱动作，再从总页重开战斗页。

多波、场内角色、战斗场景、战技引用和胜败动作只展示，变更通过「发送给 Agent」。没有配置结果动作时，按实际记录说明。房间页维护触发条件和按钮。成品总页提供战斗页入口和可编辑范围。

我方和敌方战技的名称、说明和效果说明用 `node tools/list-catalog-text-fields.mjs <战技文件>` 读取。用清单中的 `field` 绑定，预填 `text`，加 `data-field-binding`。用「检查并保存」同步工程和简体中文本地化。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对敌人顺序、重复条目、战技引用和胜负或逃脱去向。保存后核对重开和其他房间动作。
