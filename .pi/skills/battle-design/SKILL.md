---
name: battle-design
description: 查看房间里的战斗遭遇、角色和结果，或编辑能否逃脱与单波遭遇中的敌人时使用。
---

# 战斗与敌人

在事件中安排战斗，设置敌人、逃跑和胜负去向。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/HUANGYANYUQIZHA/Room/JIAOTANGRUKOU.txt","query":"GamePlayEvent.NPC.EnterFightOption"})` 查进战动作。核对 `MonsterCfgIds` 和 `ConfigSuc_Opt`。用 `inspect_game_data({"action":"record","table":"MonsterBattleSkill","id":"1"})` 另看原版敌方战技的结构。

## 重点字段

沿动作类型找到正确遭遇。场地、波次、战斗角色和胜负行为分开处理。

- `GamePlayEvent.NPC.EnterFightOption`　战斗动作。
- `MonsterCfgIds`　敌人。
- `ConfigSuc_Opt`　胜利后动作。

直接进入战斗时，读当前动作。使用 NPC 战斗配置时，读目标 NPC 的 `OverrideFight`。用 `CanEscape` 核对能否逃跑。

选择战场时，先看房间的 `Battlefield`。按顺序查 `OverrideBattleScenes`，取第一个满足条件且 `OverrideBattleScene` 非空的配置。没有命中时，用 `Battlefield.DefaultBattleScene`。只有 `Battlefield` 为空时才查房间的旧配置。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

按事件定位，只改该场战斗。不要顺带改敌人模板或战场布局。

涉及其他文件时，按改动选择[战斗房](../battle-room-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)、[人物战斗配置](../character-battle-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)。

换敌人核对目标波次和人物引用。改胜负才核对相应去向，未改的波次保留。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写遭遇、敌人与战技

在 `GameModules/<模块目录>/Room/<房间文件>.txt` 中定位对应的 `NPC.EnterFightOption`，写遭遇的敌人、逃脱、战场和胜负去向。敌人战斗字段写在 `Game/Charator/<角色ID>.txt`。我方和敌方战技分别写 `Game/BattleSkill/<ID>.txt` 和 `Game/MonsterBattleSkill/<ID>.txt`，按各自 `Id` 定位。房间触发条件按所属房间 SKILL 处理。

**按需求找样例。** 在房间中筛 `EnterFightOption`，按玩家所需的单波、多波、可逃脱与胜负结果核对实际赋值。单波找 `MonsterCfgIds`，多波查非空的 `CustomWaveMonsters`。需要战后剧情时读 `ConfigSuc_Opt`、`ConfigFail_Opt` 或 `ConfigEscape_Opt` 中对应的分支。改敌人技能时再按其角色记录追到实际战技。

查找原版特效时，用 `find_game_asset`，将 `kind` 设为 `effect`。核对目标字段。特效预制件使用 `ReferenceType=10001`，通用战斗表现使用 `CommonEffectId`，帧特效使用 `EffectName`。

生成或替换战技图标时，按 [battle-art-design](../battle-art-design/SKILL.md) 处理。
