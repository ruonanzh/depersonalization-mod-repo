---
description: 根据当前外观页的动作要求生成一段候选动画或一张战斗动作候选图
argument-hint: "<当前页路径> <动画目标> <动画SKILL>"
---

玩家请求生成动画。只处理会话绑定模组的当前页 `$1` 和目标 `$2`。

1. 核对外观页的 `data-role-id`、`data-role-code` 和工程当前引用。读取 `pi-page-feedback.controls` 中的 `assetPrompt.$2`。仅待机、通用移动、行走和奔跑读取 `frameCount.$2`、`frameDuration.$2`。提示词仅作动作描述。目标或数据不符时保留反馈并停止。
2. 读取 `.pi/skills/$3/SKILL.md`，按目标末段确定 type，用实际外观名作 `replacementModel`，idle、move、walk、run 的帧数和每帧秒数转成数字。attack、shoot、magic、throw、brawl、death 按单帧战斗动作处理，只传动作要求和已确认的设计，不传帧数和时长。核对当前人物的已确认起始帧和调色板。读取 `data-approved-starting-frame` 区域的 `data-first-frame-path` 和 `data-palette-path`，用前者作 `firstFramePath`。缺少确认或要求更换整体外观时，先按 `animation-art-design` 取得确认，保留动作请求。只生成一次，展示返回的候选页面后等玩家确认。付费确认只授权生成。
3. 确认应用前重读页面，核对人物、外观、首帧和上述反馈仍与本次相同。变更或清除后停止。用相同的 `type` 和本次 `manifestPath` 调用 `apply_2d_animation`。写入后按角色外观页指导刷新，给出外观页和动画页链接。拒绝时只清除本次仍匹配的反馈，保留原工程。
