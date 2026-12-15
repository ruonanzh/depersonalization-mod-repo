---
description: 将《人格解体》模组页面上的编辑和批注应用到方案或工程
argument-hint: "[页面路径]"
---

玩家已在模组页面上留下反馈。页面路径为 ${1:-not supplied}。

1. 在当前绑定目录的 `.preview/` 中读取指定页面的 `pi-page-feedback`。未提供路径且无法唯一定位时，请玩家指出页面。指定页面就是来源页。仅当旧反馈带有 `sourcePage` 时，到同目录的对应页面定位反馈。始终在原文件处理反馈块。
2. 用来源页的选区和控件名定位反馈，比较控件原值和提交值，识别实际改动。`controls.piModPageFeedback` 是玩家针对来源页填写的总体意见，结合该页和批注处理。根据来源页和反馈内容选对应的 SKILL。修改前先打开并读取该 SKILL 的相关段落，以及它为本次操作引用的其他 SKILL。遇到冲突或需要确认时，保留相关反馈。
3. 按对应 SKILL 修改、核对并刷新受影响的页面。涉及游戏显示文字时，按 [mod-creator](../skills/mod-creator/SKILL.md) 同步本地化，核对后再清理反馈。只在核对成功后清理已处理的反馈。按 [mod-page](../skills/mod-page/SKILL.md) 和 [how-to-speak](../skills/how-to-speak/SKILL.md) 交付更新后的页面链接。
