---
name: battle-enhance-design
description: 制作或修改《人格解体》的战斗强化时使用。调整基础强化和进阶强化的说明与效果。
---

# 战斗强化

调整基础强化和进阶强化的说明与效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/BattleEnhance/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"BattleEnhance","id":"1"})`。按本次用途换用同类记录。

## 重点字段

基础与进阶各自有描述和效果。先确定修改哪一档。

- `Id`　强化记录。
- `BaseDesc` / `BaseOpts`　基础。
- `AdvanceDesc` / `AdvanceOpts`　进阶。

## 写入与检查

改一档时只同步该档的说明和实际效果。

涉及其他文件时，按改动选择[状态效果](../buff-design/SKILL.md)、[我方与敌方战技](../battle-skill-design/SKILL.md)。

核对目标档的描述与效果，另一档保持原样。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
