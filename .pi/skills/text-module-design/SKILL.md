---
name: text-module-design
description: 制作或修改《人格解体》的文字幕间时使用。调整幕间段落和选项跳转。
---

# 文字幕间

调整幕间段落和选项跳转。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/TextModule/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"search","table":"TextModule","id":"YUYESHANWU","query":"ChooseKey","limit":2})`。按本次用途换用同类记录。

## 重点字段

常规幕间入口从 `Data.value` 读取。原版 `YUYESHANWU.txt` 同时保留两个根。改常规入口时保留 `TextModule.value`，不要同步改写。只有其他根时，先核对实际加载入口。

- `Data.value`　常规入口读取的记录。
- `ModuleKey`　标识。
- `Config.All[]`　段落。
- `InterludeOptions`　选项。
- `ChooseKey`　段落编号。其他选项通过这个编号跳到这里，开头的零也算在内。
- `Segments`　段落内容。按顺序播放每一段旁白或角色对白。
- `StartInterludeInfo`　开场介绍。用几句话交代这段故事的背景。
- `LockCheckList`　解锁条件。在这里决定什么时候可以触发。先选择条件类型，再点添加，填好要检查的内容。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 特写 · 1003　`find_game_asset({"kind":"image","keywords":["closeUp_Blueprint"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

沿用原有根键。保留段落编号的前导零，不改文字房事件。

涉及其他文件时，按改动选择[幕间学习与休整](../interlude-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)。

改选项核对目标段落和前导零。改旁白只回读目标文本。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
