---
name: career-design
description: 查看或制作调查员职业，编辑职业名称、简介和起始物品时使用。
---

# 职业

制作可选职业，设置初始物品与技能选择。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Career/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Career","id":"1"})` 读原版学者的 `BaseItems`。用 `inspect_game_data({"action":"record","table":"Item","id":"1002"})` 核对携带的螺丝刀。

只改职业名称、说明或起始物品时，沿用相近职业的技能和解锁设置。例如用 `inspect_game_data({"action":"record","table":"Career","id":"8"})` 查技术员。其 `BaseItems` 包含 `10675`，用 `inspect_game_data({"action":"record","table":"Item","id":"10675"})` 核对修理工具。

## 重点字段

区分起始赠送、后续解锁和技能检定。物品列表的顺序及有意重复要保留。

- `Id`　职业。
- `BaseItems`　起始物品。
- `Coin`　新角色选择这个职业时携带的钱币。按玩家刚保存的值增减。
- `BaseGold`　职业资料中的基础金币。只改开局钱币时保留原值。
- `SkillIdsAtLeast`　保底职业技能编号列表。
- `SkillIdsAtMost`　本职技能编号列表。两组都填技能编号，不填选择数量。
- `SkillPointAlgorithm`　技能点计算方式。沿用原文件的计算规则。
- `FocusSkillCheckData1`　专注条件。决定何时检查专注条件。
- `FocusSkillEffectData1`　专注效果。角色原本擅长这项技能时会执行进阶效果，否则执行普通效果。两组不会一起执行。

## 写入与检查

写入有效物品编号，保留未涉及的技能点算法。

涉及其他文件时，按改动选择[物品与装备](../item-design/SKILL.md)、[调查员形象](../investigator-design/SKILL.md)、[特质](../trait-design/SKILL.md)。

改初始道具只查目标职业与有效物品编号。改职业技能时，分别核对保底技能和本职技能。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写职业

在 `Game/Career/<职业ID>.txt` 新建或修改职业，按 `Data.value.Id` 定位 `Name`、`Des`、`BaseItems` 和职业规则。按实际加载的物品 ID 核对起始物品，个别物品的内容按 `item-design` 修改。

**按需求找样例。** 在 `Game/Career/` 按职业名或所需字段找参考。做初始物品时找 `BaseItems` 并追物品 ID。做技能选择时，用 `SkillIdsAtLeast`、`SkillIdsAtMost` 或对应的专属技能配置比较同类职业。
