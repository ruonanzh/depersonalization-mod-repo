---
name: term-design
description: 制作或修改《人格解体》的术语与关键词时使用。按记录子类型编辑名称、说明和归类。
---

# 术语与关键词

按记录子类型编辑名称、说明和归类。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/TermData/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"TermData","id":"31"})`。核对 `TermData` 的记录类型。

`inspect_game_data({"action":"record","table":"TermData","id":"11"})`。核对 `TraitTermData` 的记录类型。

`inspect_game_data({"action":"record","table":"TermData","id":"2"})`。核对 `WeaponTermData` 的记录类型。

`inspect_game_data({"action":"record","table":"TermData","id":"21"})`。核对 `ItemKeyWord` 的记录类型。

## 重点字段

先读值内类型，再确定是普通术语、特质、武器或物品关键词。子类型不混写。

- `Id` / `Name` / `Des`　通用字段。
- `TraitType` / `WeaponType` / `ItemAttr`　子类型专属字段。

## 写入与检查

四种记录共用 `TermData` 目录。先看值内类型，再选择归类字段。

涉及其他文件时，按改动选择[特质](../trait-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

只核对当前类型、编号与归类。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
