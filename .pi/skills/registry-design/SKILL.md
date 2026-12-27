---
name: registry-design
description: 制作或修改《人格解体》的资源登记时使用。登记资源键、文件和类型，查找已有引用。
---

# 资源登记

登记资源键、文件和类型，查找已有引用。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `InternalConfigure.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

用 `inspect_game_data({"action":"resources","limit":4})` 查资源键。要看登记位置，读工程的 `InternalConfigure.txt`。可对照 MDJX 的同名文件。

## 重点字段

按资源类型和键成对查找。先辨别当前映射与旧列表，修改一处引用不同于替换共享文件。

- `ResourceReferenceConfigure.value.ResourceMap`　按资源类型分组。映射为空时，游戏会合并旧列表。
- `Key` / `Path` / `Ext`　引用键、路径及扩展名。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 场景贴图 · 1021　`find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`
- 环境音效 · 2　`find_game_asset({"kind":"sound","keywords":["Wood_Boards_Walk"]})`

## 写入与检查

优先沿用资源工具。区分新登记、改一处引用和覆盖所有使用者。

涉及其他文件时，按改动选择[角色外观配置](../role-model-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)、[场景模板](../scene-template-design/SKILL.md)。

新增登记只核对类型、键和实际路径。替换共享文件时再查其他使用者。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
