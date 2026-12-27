---
name: mythical-item-design
description: 制作或修改《人格解体》的神话条目时使用。设置神话条目、关联物品和两种图像引用。
---

# 神话条目

设置神话条目、关联物品和两种图像引用。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/MythicalItem/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"MythicalItem","id":"1"})`。按本次用途换用同类记录。

## 重点字段

条目索引、物品编号和两种图片键分别定位。投影与主图不自动互换。

- `Index`　条目索引。
- `ItemId`　物品。
- `IconReference`　主图。
- `ProjectionIconReference`　投影。
- `Localization_Name`　名称。玩家在游戏中看到的名称。
- `Localization_Des`　说明。向玩家说明何时适合使用。修改文字不会改变下面配置的效果。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 神话主图 · 1005　`find_game_asset({"kind":"image","keywords":["icon_mythological_116"]})`

## 写入与检查

仅改指定引用。制作投影仍用 编辑器，保留现有美术流程。

涉及其他文件时，按改动选择[物品与装备](../item-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

只核对改过的物品或图片引用，不重新生成素材。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
