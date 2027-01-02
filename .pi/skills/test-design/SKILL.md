---
name: test-design
description: 制作或修改《人格解体》的试玩起点时使用。更换试玩的起始房间、分支与测试队伍。
---

# 试玩起点

更换试玩的起始房间、分支与测试队伍。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `TestConfig.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

用 `inspect_game_data({"action":"search","source":"mdjx","file":"TestConfig.txt","field":"BornRoom"})` 查 MDJX 的试玩起点。对照 `GameModules/YUANHANGZHIGUO2/ModuleForm.txt`。

## 重点字段

试玩队伍是副本，试玩起点不改变正式开局。

- `Data.value.BornRoom.RoomKey`　房间。
- `Data.value.BornRoom.Branch`　试玩分支。
- `Charators`　试玩人物副本。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 人物外观参考　`find_game_asset({"kind":"character","keywords":["亚南"]})`

## 写入与检查

只改 `TestConfig.txt`。核对试玩队伍的第一名人物。保留正式开局和人物原件。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)。

核对起点和分支存在，确认未写正式角色和开局配置。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
