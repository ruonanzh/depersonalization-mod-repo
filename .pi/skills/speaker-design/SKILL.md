---
name: speaker-design
description: 制作或修改《人格解体》的说话人时使用。配置角色的配音身份和语音参数。
---

# 说话人

配置角色的配音身份和语音参数。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Speaker/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"Speaker","id":"ADAOFU"})`。按本次用途换用同类记录。

## 重点字段

说话人身份、试听文字和单句参数分开，已生成的录音不会因名称变更自动更新。

- `RoleName`　说话人。
- `Parames`　参数。
- `TestStr`　试听文字。

## 写入与检查

只改说话人定义，已有录音和单句覆盖独立保留。

涉及其他文件时，按改动选择[模块配音与配音总表](../voice-design/SKILL.md)、[角色外观配置](../role-model-design/SKILL.md)。

核对改动的参数及使用者。改试听文字不要求合成音频。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
