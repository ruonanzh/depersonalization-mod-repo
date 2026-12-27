---
name: battle-random-event-design
description: 制作或修改《人格解体》的战斗随机事件时使用。配置触发条件和事件效果，区分事件定义与事件池。
---

# 战斗随机事件

配置触发条件和事件效果，区分事件定义与事件池。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/BattleRandomEvent/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"tables","query":"BattleRandomEvent"})`。若只查到事件池，改查已有工程中的单条事件。

## 重点字段

分清事件定义和场景事件池。不能从测试样例推断当前本体一定使用这条记录。

- `Id`　事件。
- `CheckList`　条件。
- `EventEffects`　效果。
- `DisposableInBattle`　每战限次。

## 写入与检查

样例缺失时查已有模组 和加载实验。不可把原版事件池当单条事件写入。

涉及其他文件时，按改动选择[战斗房](../battle-room-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

核对条件、效果和关联入口。抽取概率与触发次数留给战斗验证。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。
