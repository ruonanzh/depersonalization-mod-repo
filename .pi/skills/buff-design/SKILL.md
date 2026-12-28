---
name: buff-design
description: 制作或修改《人格解体》的状态效果时使用。调整持续时间、叠层、属性变化或触发事件。
---

# 状态效果

调整持续时间、叠层、属性变化或触发事件。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Buff/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"Buff","id":"1"})`。按本次用途换用同类记录。

## 重点字段

先认配置分支，再解释叠加方式、初始层数、持续和清除时机。不要按字段名猜持续时间单位。

- `UseSimplifiedConfig`　配置分支。
- `Duration`　持续回合数。清除条件另查。
- `InitLayer` / `MaxLayer`　层数。
- `Events`　事件。
- `Id`　状态效果编号。
- `LayerCount`　叠加层数。重复获得时叠加多少层。
- `OverrideInitLayer`　单独设置初始层数。首次获得时想用不同的层数就开启。例如初始 3 层，以后每次只加 1 层。关闭后通常按叠加层数起步。
- `OverlayType`　重复获得时。叠加层数会在原状态上加层。独立会忽略重复获得。替换会移除旧状态再添加。共存会另加一份。
- `Arrts`　属性变化。用 `inspect_game_data({"action":"record","table":"Buff","id":"125"})` 查「掩体」。`RoleExAttr.Type=112` 表示护甲，`Value` 是变化量。只加护甲时，省去远程攻击的惩罚骰。
- 战斗结束时移除状态，参考「掩体」的 `Events`。`EBuffTrigger=12` 表示战斗结束。沿用移除自身的动作，核对目标状态编号。
- `Priority`　触发优先级。战斗中通常先执行优先级较高的状态。还要看实例顺序。`DisplayPriority` 只影响显示，不能用图标顺序判断触发顺序。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 状态图标 · 1007　`find_game_asset({"kind":"image","keywords":["buffIcon_armor"]})`

## 写入与检查

先确认生效的是哪套配置。只改目标分支，保留旧分支和引用者。

涉及其他文件时，按改动选择[特质](../trait-design/SKILL.md)、[法术](../magic-design/SKILL.md)、[我方与敌方战技](../battle-skill-design/SKILL.md)。

改叠层对照首次施加与再次施加。只改描述不触发叠层试验。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
