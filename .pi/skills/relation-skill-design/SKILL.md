---
name: relation-skill-design
description: 制作或修改《人格解体》的关系技能时使用。设置关系技能的选择、补救和行动消耗。
---

# 关系技能

设置关系技能的选择、补救和行动消耗。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/RelationSkill/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"RelationSkill","id":"1"})`。按本次用途换用同类记录。

## 重点字段

把互动检定、能否补救和行动消耗分开。现有字段表只提供部分入口。

- `Id`　技能。
- `RelationSprite`　图标。
- `CheckSelectOperation`　替代技能配置。需要改变检定使用的技能时查这里。
- `CanRemedy`　补救。

核对规则模式下的行动消耗限制 `RuleModuleActionCostLimit`。保留其他模式的设置。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 关系技能图标 · 1010　`find_game_asset({"kind":"image","keywords":["npcActionIcon_steal"]})`

## 写入与检查

改行动力消耗时，先查互动是否有 `OverrideRuleModuleActionCostLimit`。没有覆盖时，再读 `RuleModuleActionCostLimit`。

涉及其他文件时，按改动选择[人物与敌人](../character-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

改图标核对资源类型。改补救行为时对照成功和失败选择。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
