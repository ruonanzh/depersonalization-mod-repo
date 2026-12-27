---
name: achievement-design
description: 制作或修改《人格解体》的成就条件时使用。设置成就触发条件和说明。
---

# 成就条件

设置成就触发条件和说明。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Achievement/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"Achievement","id":"1"})`。按本次用途换用同类记录。

## 重点字段

成就条件和展示表分开。按具体配置判断触发依据，不能从描述推断解锁机制。

- `AchievementId`　成就编号。
- `Config`　触发配置。
- `Introduction`　说明。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 成就图标 · 1017，仅预览　`find_game_asset({"kind":"image","keywords":["achievementIcon_1"]})`

## 写入与检查

先核对 `AchievementId` 和 `Config`。单文件检查通过不能证明成就已解锁。先找同类触发条件，区分 `Achievement` 与原版 `GameAchievement` 展示表。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[任务与线索](../quest-design/SKILL.md)。

核对编号与所改条件。只有实际触发后才报告已解锁。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
