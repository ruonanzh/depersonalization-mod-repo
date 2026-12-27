---
name: item-process-design
description: 制作或修改《人格解体》的物品加工时使用。设置加工结果、失败分支及附加属性。
---

# 物品加工

设置加工结果、失败分支及附加属性。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/ItemProcess/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"ItemProcess","id":"1001"})`。按本次用途换用同类记录。

## 重点字段

区分加工记录、绑定条件与不同结果。按同类记录判断编号指向。

- `Id`　加工记录。
- `BigSuccessId` / `FailureId` / `BigFailureId`　不同结果。
- `ItemAffixDatas`　附加属性。
- `ItemProcessSchemes`　可用方案。每个方案有自己的材料和检定方式。
- `BindingMagic`　绑定法术。与这张配方关联的法术。
- `BindingClueKey`　绑定线索。沿用原来的模组线索。
- `BindingItem`　绑定物品。与这张配方关联的物品。

## 写入与检查

先查物品如何使用加工记录，再调整指定结果。

涉及其他文件时，按改动选择[物品与装备](../item-design/SKILL.md)。

只检查动过的结果分支和绑定引用。未启用的分支保留。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
