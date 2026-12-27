---
name: explore-skill-design
description: 制作或修改《人格解体》的探索主动技能时使用。配置探索时可用的技能、显示条件和使用效果。
---

# 探索主动技能

配置探索时可用的技能、显示条件和使用效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/ExploreInitiativeSkill/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"ExploreInitiativeSkill","id":"1"})`。按本次用途换用同类记录。

## 重点字段

显示条件决定是否出现，动作列表决定使用后的变化。

- `Id`　技能。
- `DisplayChecks`　显示条件。
- `Opts`　执行效果。
- `Sprite`　图标。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 探索技能图标 · 1010　`find_game_asset({"kind":"image","keywords":["icon_Explore_stealth"]})`

## 写入与检查

把出现条件和执行效果分开。不要写进战斗技能表。

涉及其他文件时，按改动选择[探索房](../room-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

改条件对照显示与隐藏，改效果核对执行目标。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
