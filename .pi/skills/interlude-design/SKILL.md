---
name: interlude-design
description: 制作或修改《人格解体》的幕间学习与休整时使用。区分学习检定和休整条件，配置费用及结果。
---

# 幕间学习与休整

区分学习检定和休整条件，配置费用及结果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/InterludeStudy/<记录>.txt`
- `Game/InterludeVacat/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"InterludeStudy","id":"1"})`。按本次用途换用同类记录。

`inspect_game_data({"action":"record","table":"InterludeVacat","id":"1"})`。按本次用途换用同类记录。

## 重点字段

学习成功与失败分支分开。休整的条件和效果另读。职业优惠值按实际支付金额核对。

- `VacatId`　记录。
- `Consume`　消耗。
- 学习用 `SkillDatas`、`SucOpt`、`FailOpt`。
- 休整用 `Checks`、`Opts`。
- `discounts`　职业优惠。为不同职业设置优惠后的费用。
- `AssociationData`　界面展示。仅影响玩家看到的成长方向。实际变化由效果决定。

## 写入与检查

保持两个表的结构。职业优惠按实际支付金额写，显示方向与实际效果分别处理。

涉及其他文件时，按改动选择[职业](../career-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)、[文字幕间](../text-module-design/SKILL.md)。

改费用核对目标职业和实付值，改效果才看结果分支。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
