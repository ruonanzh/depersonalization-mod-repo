---
name: chat-param-design
description: 制作或修改《人格解体》的对话参数时使用。编辑对话背景、开场、回复和记忆参数。
---

# 对话参数

编辑对话背景、开场、回复和记忆参数。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/ChatParam/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"search","table":"ChatParam","field":"Key","context":0,"limit":1})`。按本次用途换用同类记录。

## 重点字段

区分开场、回复设置和记忆设置。凭据只保留，禁止展示样例值。

- `Key`　配置键。
- `Instruction0`　指令文本。
- `Model` / `FallbackModel`　模型配置。
- `Instruction1`　说话方式。说明角色应该怎样回答玩家。
- `StaticOpenings`　开场白。每行写一句可以用来开始对话的话。
- `EnableLongTermMemory`　长期记忆。开启后用摘要保留早期对话的要点。下方可以设置聊多少轮后生成摘要。

## 写入与检查

只查非敏感字段和当前目标片段。若字符串检查报错，对照未修改的原件。原件也报错时，说明检查范围，保留无关文本。不要在回复或示例中输出凭据。

涉及其他文件时，按改动选择[人物与敌人](../character-design/SKILL.md)、[说话人](../speaker-design/SKILL.md)。

只回读改动字段，不连接服务，不导出凭据。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
