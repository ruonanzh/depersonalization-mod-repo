---
description: 根据当前外观页的动作要求生成一段待机、行走或奔跑候选动画
argument-hint: "<当前页路径> <动画目标> <动画SKILL>"
---

玩家请求生成动画。只处理会话绑定模组的当前页 `$1` 和目标 `$2`。

1. 核对外观页的 `data-role-id`、`data-role-code` 和工程当前引用。读取 `pi-page-feedback.controls` 中的 `assetPrompt.$2`、`frameCount.$2`、`frameDuration.$2`。提示词仅作动作描述。目标或数据不符时保留反馈并停止。
2. 读取 `.pi/skills/$3/SKILL.md`，按目标末段 idle、walk 或 run 确定 type，用实际外观名作 `replacementModel`，帧数和每帧秒数转成数字。动作文本域的 `data-first-frame-path` 非空时用它作为 `firstFramePath`，否则复用当前待机首帧。只生成一次，展示返回的动画页面后等玩家确认。付费确认只授权生成。
3. 确认应用前重读页面，核对人物、外观、首帧和上述反馈仍与本次相同。变更或清除后停止。用相同的 `type` 和本次 `manifestPath` 调用 `apply_2d_animation`。写入后按角色外观页指导刷新，给出外观页和动画页链接。拒绝时只清除本次仍匹配的反馈，保留原工程。
