---
name: voice-design
description: 制作或修改《人格解体》的模块配音与配音总表时使用。定位单个模块台词，或整理语言目录下的配音汇总。
---

# 模块配音与配音总表

定位单个模块台词，或整理语言目录下的配音汇总。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Voice/<语言>/AISpeaker/[<模块>/]Record.txt`
- `Voice/<语言>/Config/All.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

用 `inspect_game_data({"action":"samples","query":"YUANHANGZHIGUO2"})` 找 MDJX 的 `ModuleForm.txt`。从模块目录向上两级回到 `Config/`。对照 `Voice/Chinese/AISpeaker/YUANHANGZHIGUO2/Record.txt` 和 `Voice/Chinese/Config/All.txt`。

总表用同语言的 `All.txt` 作对照。

## 重点字段

先选语言，再选模块和台词。总表和分表分别存储。不要把编辑器的 `Modules` 包装写回文件。

- `Data.value.DubbingForm[]`　模块记录。
- `VoiceDubbingForm.value[]`　总表。
- `FileName` / `Speaker` / `Content`　单句定位。
- `ModuleName`　模块名称。填写这些台词所属的模块名，便于与对应的配音记录核对。
- `RoleName`　角色名称。这句台词是谁说的。
- `SpeakerParams`　声音设置。只改当前配音服务对应的参数。更改设置不会重新生成已有的录音。

## 写入与检查

按语言、模块和台词定位。核对目标表的根键与 `FileName`。分表和总表单独存储，不自动双写。

涉及其他文件时，按改动选择[说话人](../speaker-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)。

检查本次台词与文件名。动说话人才核对对应引用。不要重建全库。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
