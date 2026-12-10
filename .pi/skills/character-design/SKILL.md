---
name: character-design
description: 制作或修改房间 NPC、选择角色条目、场内模型或头像，或制作模组总页的人物编辑区时使用。
---

# 选择和制作房间 NPC

## 查角色和模型

使用游戏本体或随包工程的素材。找不到完全匹配的素材时，选外形或用途最接近的一项。只有玩家明确要求时，才使用其他素材。

制作或修改房间 NPC 时，调用 `find_game_asset`，将 `kind` 设为 `character`，在 `keywords` 中填写关键词。用身份、外观、近义词或模型键查候选，读取角色条目和出场房间。

## 核对外观

查看场内模型预览，头像单独核对。缺图时记录可试玩的房间。

## 接入房间并试玩

复制合适角色，核对角色 ID、房间模型和互动对象。试玩确认外观和交谈对象。

## 制作总页人物区

人物区沿用 [mod-page](../mod-page/SKILL.md) 的通用页面规则。方案页按当前设计稿预填名字和简介，沿用方案页反馈流程。已有工程时，从 `Game/Charator/<角色ID>.txt` 读取 `CharacterName.InputText` 和 `CharacterDes.InputText`。

总页人物区为每个 NPC 提供名字和简介两个写回字段。分别使用 `name="npc.<角色ID>.name"` 和 `name="npc.<角色ID>.description"`，并加 `data-field-binding`。预填工程原文。面板为每个字段提供「检查并保存」。收到保存回执后，才能报告角色条目和中文本地化已更新。

核对房间实例的 `Localization_OverrideName`。有显示名覆盖时，在名字字段旁用普通文字说明房间里显示的称呼。修改房间称呼请通过聊天发送。
