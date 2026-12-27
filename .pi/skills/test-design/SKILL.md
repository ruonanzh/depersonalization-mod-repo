---
name: test-design
description: 制作或修改《人格解体》的试玩起点时使用。更换试玩的起始房间、分支与测试队伍。
---

# 试玩起点

更换试玩的起始房间、分支与测试队伍。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `TestConfig.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

未确认可用的本体样例。先用 `inspect_game_data` 查关联模块，例如 `inspect_game_data({"action":"samples","query":"HUANGYANYUQIZHA"})`。模块目录只能帮助定位。字段写法以当前工程或参考工程中的同类文件为准。

## 重点字段

试玩队伍是副本，试玩起点不改变正式开局。

- `Data.value.BornRoom.RoomKey`　房间。
- `Branch`　分支。
- `Charators`　试玩人物副本。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 人物外观参考　`find_game_asset({"kind":"character","keywords":["亚南"]})`

## 写入与检查

只改 `TestConfig`，不动正式开局和角色原件。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)。

核对起点和分支存在，确认未写正式角色和开局配置。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
