---
name: magic-design
description: 制作或查看法术配置，或编辑名称、法术说明、效果说明和图标时使用。
---

# 法术

制作法术，调整目标、检定、消耗和效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Magic/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Magic","id":"1"})` 读原版枯萎术，核对 `Name`、`MagicDesc`、`EffectDesc` 和 `MagicEffectList`。

## 重点字段

显示、施放限制、选取目标、消耗、检定和实际效果依次区分。说明文本不能替代技能行为。

- `ShowCheckList`　显示条件。
- `CheckList`　施放限制。技能可见时仍可能无法施放。
- `TargetSelectDatas`　目标。
- `Costs`　消耗。
- `NeedDice`　是否检定。
- `Id`　法术编号。
- `CostRound`　吟唱回合。需要吟唱多少回合才施放。若选择每个吟唱回合扣费，回合越多，消耗也越多。
- `DiceConfig`　检定配置。分别设置使用者和目标的检定。
- `NeedDamage`　造成伤害。开启后计算这次行动的伤害。只想施加状态时，可以关闭这里并在效果组里添加状态。
- `MagicEffectList`　效果组。先选择触发时机，再添加条件和实际效果。

先看 `UseSimplifiedConfig`。沿生效的配置查消耗和效果。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 法术图标 · 1008　`find_game_asset({"kind":"image","keywords":["icon_magic_kuweishu"]})`
- 环境音效 · 2　`find_game_asset({"kind":"sound","keywords":["Wood_Boards_Walk"]})`

## 写入与检查

改法术定义只动 `Magic`。给人物学会法术时修改持有关系。

涉及其他文件时，按改动选择[人物战斗配置](../character-battle-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)。

改消耗只查生效分支和对应资源。涉及检定才看成败两路。技能是否命中需实战。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写法术

在 `Game/Magic/<ID>.txt` 新建或修改法术，按 `Data.value.Id` 定位目标记录。

只修改名称、说明或图标时，保留已有的消耗、检定、目标和动作。新建法术或修改战斗效果时，沿动作引用核对状态与对象所在记录。角色或特质授予法术的记录按所属 SKILL 处理。

按法术名称或图标键查找原版法术时，用 `find_game_asset({"kind":"magic","keywords":["枯萎术"]})`。取得候选 ID 后，用 `inspect_game_data` 的 `record` 核对 `Magic` 表中的完整记录。

**查嵌套字段。** 调用 `inspect_game_data({"action":"search","table":"Magic","id":"1","field":"Duration"})` 查枯萎术中所有同名字段。按 `Path` 区分 `CustomDamage`、`DiffSuccessOptions`、`GreatSuccessOptions` 和其他配置。数组下标从 0 开始。修改前核对目标分支和所在对象。只改目标分支中的字段。

**按需求找样例。** 按目标、施法代价、检定和实际效果筛记录。用 `TargetSelectDatas` 区分目标选择方式，用 `Costs`、`CostRound` 对照代价，从 `MagicEffectList` 核对实际效果类型，再追到引用的状态或技能记录。

没有指定图标时，查施法类型和效果最接近的原版法术，从其 `SpritePathReference` 取得图标键。玩家指定颜色、形状或其他外观时，查看候选预览后再选择。没有可核实的预览时，显示资源键并说明无法确认外观。不要根据资源键推断颜色或形状。

生成法术图标或用玩家成品图替换时，按 [magic-art-design](../magic-art-design/SKILL.md) 处理。
