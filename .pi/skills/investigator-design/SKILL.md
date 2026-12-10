---
name: investigator-design
description: 制作、修改或查看建卡时可选的调查员形象，或在模组总页编辑形象条目名、头像和模型时使用。
---

# 调查员建卡形象

建卡形象从 `Game/CharacterCreation` 按 `Index` 定位。查原版形象时，用 `inspect_game_data` 读取该表的记录。头像读取 `HeadIconReferenece.Key`。模型先读 `RoleModelName`，为空再读 `RoleModelReference.Key`。职业与玩家建卡时填写的姓名走各自入口。

## 制作总页编辑区

沿用 [mod-page](../mod-page/SKILL.md) 的通用规则。方案页使用当前设计稿。工程已有形象记录时，在总页预填形象条目名、头像和当前模型。给控件加 `data-field-binding`，字段名用 `investigator.<Index>.name`、`investigator.<Index>.portrait` 和 `investigator.<Index>.model`。头像和模型用当前工程或原版能核对的资源键。

面板为每个字段提供「检查并保存」。按记录现有格式写回，保留索引和其他字段。收到保存回执后回读记录，从总页重开确认值。两条形象共用模型时，核对另一条形象的记录。
