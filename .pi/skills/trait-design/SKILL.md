---
name: trait-design
description: 查看特质触发和状态引用，或编辑特质与状态的名称、描述、建卡候选和持续规则时使用。
---

# 特质与状态

编辑建卡候选、特质触发及效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Trait/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Trait","id":"10001"})` 读原版「仪式改造」，再用 `inspect_game_data({"action":"record","table":"Buff","id":"201"})` 追 `BuffsLink`。

## 重点字段

建卡候选、唤醒和沉睡为不同阶段。关联状态说明与施加状态的动作分开。

- `IsCanCreateGet`　建卡可得。开启后，`Type=1` 对应遭遇，`Type=2` 对应人格。
- `CreateEvent.Triggers`　用 `inspect_game_data({"action":"record","table":"Trait","id":"21"})` 查进入战斗时施加状态的写法。`TriggerType=211` 表示进入战斗。把 `Options` 中施加状态的 `BuffId` 改为目标状态编号。只触发一次时，设 `TriggerLimit=1`，并保留该例的 `NotTriggerCountAdd=false`。
- `CreateEvent` / `WakeEvent` / `SleepyEvent`　触发阶段。
- `BuffsLink`　状态关联。
- `Id`　特质编号。
- `TriggerLimit`　触发次数限制。限制这项特质在同一个模组中能触发几次。填 1 只触发一次，填 0 不限制次数。
- `ConceptTraitTriggerDatas`　信念触发细节。
- `CrazyTraitTriggerDatas`　疯狂特质沉睡条件。

## 写入与检查

分清说明中的关联状态与真正施加状态的动作。改状态定义转 `Buff`。

涉及其他文件时，按改动选择[状态效果](../buff-design/SKILL.md)、[术语与关键词](../term-design/SKILL.md)。

改触发只核对目标时机、条件和动作。改名称不检查全部触发树。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写特质和状态

在 `Game/Trait/<ID>.txt` 新建或修改特质，按 `Data.value.Id` 定位特质文案、建卡候选和触发。状态写在 `Game/Buff/<ID>.txt`，按自己的 `Id` 定位持续回合、死亡清理、叠层和效果。区分 `BuffsLink` 的详情关联和事件中的实际引用，核对状态的使用者。

**按需求找样例。** 按玩家要的触发时机查 `CreateEvent`、`WakeEvent` 或 `SleepyEvent`，继续读动作里实际应用的状态。改持续、叠层或死亡清理时，分别查 `Duration`、`OverlayType` 或 `IsDeathClear`，并核对谁在用该状态。

**查单条状态记录。** 查原版 1 号状态的持续配置时，调用 `inspect_game_data({"action":"search","table":"Buff","id":"1","field":"Duration"})`。对照 `Path` 区分 `$.Data.value.PresetData.BasicConfig.Duration` 和 `$.Data.value.Duration`。查 `Duration` 出现的所有位置时，保持 `table` 和 `id` 的值不变。把 `field` 换成 `query`。`FieldName` 中的 `"Duration"` 只表示字段名称。

生成或替换状态图标时，按 [trait-art-design](../trait-art-design/SKILL.md) 处理。
