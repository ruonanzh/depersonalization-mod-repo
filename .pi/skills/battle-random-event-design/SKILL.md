---
name: battle-random-event-design
description: 制作或修改《人格解体》的战斗随机事件时使用。配置触发条件和事件效果，区分事件定义与事件池。
---

# 战斗随机事件

配置触发条件和事件效果，区分事件定义与事件池。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/BattleRandomEvent/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

先查当前工程的 `Game/BattleRandomEvent/`。本体和 MDJX 未找到单条样例。需要核对事件池时，用 `inspect_game_data({"action":"tables","query":"BattleSceneRandomEvent"})` 找 `MOD_BattleSceneRandomEventTable.txt`。这是事件池，不能当作单条事件模板。

## 重点字段

分清事件定义和场景事件池。不能从测试样例推断当前本体一定使用这条记录。

- `Id`　事件。
- `CheckList`　条件。
- `EventEffects`　效果。
- `DisposableInBattle`　启用后，本场战斗中只能使用一次。

## 写入与检查

按同类单条记录写入。没有可靠样例时，说明还缺哪些依据。

涉及其他文件时，按改动选择[战斗房](../battle-room-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

核对条件、效果和关联入口。抽取概率与触发次数留给战斗验证。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
