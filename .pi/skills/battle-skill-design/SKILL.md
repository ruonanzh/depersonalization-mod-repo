---
name: battle-skill-design
description: 制作或修改《人格解体》的我方与敌方战技时使用。按使用方选择战技表，修改技能定义和效果。
---

# 我方与敌方战技

按使用方选择战技表，修改技能定义和效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/BattleSkill/<记录>.txt`
- `Game/MonsterBattleSkill/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"BattleSkill","id":"10"})`。按本次用途换用同类记录。

`inspect_game_data({"action":"record","table":"MonsterBattleSkill","id":"1"})`。按本次用途换用同类记录。

## 重点字段

根据引用方选我方或敌方表。检定、伤害可能沿用武器，先看对应开关。

- `Id`　表内编号。
- `TargetSelectDatas`　目标。
- 敌方战技先读 `MonsterSkillIconReference`。
- 我方战技启用 `UseCustomIcon` 后才读 `BattleSkillIconReference`。例如本体 `Game/BattleSkill/10.txt` 的开关关闭。只改自定义图片键不会改变显示。
- `IsMonster`　敌方战技标记。保留文件现有的阵营设置。
- `SkillType`　战技类型。
- `ActionType`　行动类型。选择执行战技时使用的行动类别。
- `NeedDice`　需要检定。开启后掷骰判断结果。关闭后跳过这项检定，招式仍受使用条件限制。
- `UseWeaponDiceConfig`　沿用武器检定。开启后按武器的检定技能来掷骰。想单独设置这招的检定时请关闭。
- `NeedDamage`　造成伤害。开启后计算这次行动的伤害。只想施加状态时，可以关闭这里并在效果组里添加状态。
- `UseWeaponDamage`　沿用武器伤害。开启后使用装备的武器计算伤害。想让这招使用自己的伤害数值时请关闭。
- `EffectList`　效果组。先选择触发时机，再添加条件和实际效果。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 战技图标 · 1006　`find_game_asset({"kind":"image","keywords":["icon_skill_pistolShot"]})`

## 写入与检查

先看引用方和真实类型。同编号跨表不能互换。敌方表保留原有类型变体。

涉及其他文件时，按改动选择[人物战斗配置](../character-battle-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)。

换图标时核对使用方、开关和图片键。改一招只查对应表与持有者。不要按同编号同步另一张表。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
