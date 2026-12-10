---
name: partner-design
description: 查看或制作伙伴资料，以及在模组总页编辑伙伴名字、简介和头像时使用。
---

# 伙伴资料

在 `Game/PartnerData` 按 `PartnerId` 定位伙伴。读取角色条目和现有解锁条件。默认解锁、结局键和房间入队动作在本页只核对。

## 制作总页伙伴区

沿用 [mod-page](../mod-page/SKILL.md) 的通用规则。方案页用当前设计稿。工程已有伙伴条目时，预填名字、简介和头像。给控件加 `data-field-binding`，字段名用 `partner.<PartnerId>.name`、`partner.<PartnerId>.description` 和 `partner.<PartnerId>.portrait`。名字和简介读取 `CharacterName.InputText` 与 `CharacterDes.InputText`。头像读取 `HeadCoverIcon.Key`，候选项用当前工程或原版能核对的资源键。

面板为每个字段提供「检查并保存」。名字和简介保存时同步中文本地化。改过的显式翻译键使用独立新键，保留旧键所在的翻译表。头像写 `HeadCoverIcon.Key`。收到保存回执后回读伙伴记录和本地化表，从总页重开核对。
