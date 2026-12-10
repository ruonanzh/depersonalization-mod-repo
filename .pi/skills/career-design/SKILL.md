---
name: career-design
description: 查看或制作调查员职业，以及从模组总页编辑职业名称、简介和起始物品时使用。
---

# 职业编辑页

在工程 `Game/Career` 的 `Data.value` 按 `Id` 定位。查看原版示例时，用 `inspect_game_data` 查同类职业和物品。成品总页列出职业编辑入口和可编辑范围。职业名称、简介和当前携带的物品以职业页为准。职业页只说明已核实的字段用途。职业页与总页互用同目录的相对链接。

用 `node tools/list-career-fields.mjs <职业文件> [StreamingAssets] [候选物品ID...]` 读取职业名称、简介、起始物品和技能。`StreamingAssets` 用当前工作区登记的游戏路径核对。候选物品 ID 可根据玩家需求追加。`itemOptions` 里有来源的物品才作为新增选项。已有物品若查不到名称，保留 ID，并提示需要核对。

按回传的 `field` 绑定 `career.<Id>.name`、`career.<Id>.description`、`career.<Id>.baseItems`。控件预填原值并加 `data-field-binding`。简介用多行文本域。名称和简介用「检查并保存」同步工程文字与简体中文本地化。页面标题若重复显示职业名，可用 `data-career-label` 绑定同一个名称字段。

起始物品用多选框。选项显示物品名和来源，`value` 用数字 ID。用选中状态表示是否携带。按 `BaseItems` 的顺序放置当前已选项并标记 `selected`，保留重复出现的条目。未选的已核对物品列在其后。若已有独立物品页，用相对链接进入该页查看名称和效果。

技能只展示。按清单分别显示技能下限和职业专长。调整技能、解锁和其他职业规则时用「发送给 Agent」。收到保存回执后，回读职业记录、物品引用和涉及的本地化，从总页重开核对。
