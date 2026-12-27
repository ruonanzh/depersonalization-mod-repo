---
name: magic-design
description: 制作或查看法术配置，或从法术页编辑名称、法术说明、效果说明和图标时使用。
---

# 法术编辑页

制作法术，调整目标、检定、消耗和效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Magic/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Magic","id":"1"})` 读原版枯萎术，核对 `Name`、`MagicDesc`、`EffectDesc` 和 `MagicEffectList`。

## 重点字段

显示、施放限制、选取目标、消耗、检定和实际效果依次区分。说明文本不能替代技能行为。

- `ShowCheckList`　显示条件。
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

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写法术

在 `Game/Magic/<ID>.txt` 新建或修改法术，按 `Data.value.Id` 定位目标记录。

只修改名称、说明或图标时，保留已有的消耗、检定、目标和动作。新建法术或修改战斗效果时，沿动作引用核对状态与对象所在记录。角色或特质授予法术的记录按所属 SKILL 处理。

按法术名称或图标键查找原版法术时，用 `find_game_asset({"kind":"magic","keywords":["枯萎术"]})`。取得候选 ID 后，用 `inspect_game_data` 的 `record` 核对 `Magic` 表中的完整记录。

**查嵌套字段。** 调用 `inspect_game_data({"action":"search","table":"Magic","id":"1","field":"Duration"})` 查枯萎术中所有同名字段。按 `Path` 区分 `CustomDamage`、`DiffSuccessOptions`、`GreatSuccessOptions` 和其他配置。数组下标从 0 开始。修改前核对目标分支和所在对象。只改目标分支中的字段。

**按需求找样例。** 按目标、施法代价、检定和实际效果筛记录。用 `TargetSelectDatas` 区分目标选择方式，用 `Costs`、`CostRound` 对照代价，从 `MagicEffectList` 核对实际效果类型，再追到引用的状态或技能记录。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作法术编辑页

交付新增或修改的法术时，生成或更新对应的法术编辑页。

从成品总页进入独立法术页。页面放在同一 `.preview` 目录，用相对链接返回总页。用 `node tools/list-magic-fields.mjs <法术文件> [StreamingAssets] [候选图标键...]` 读取字段、图标候选和战斗配置。

按清单的 `field` 作控件名，预填 `value` 并加 `data-field-binding`。名称用文本框，法术说明和效果说明用多行文本域。用「检查并保存」写回工程，三项文字同时写入简体中文本地化。页头和总页入口用固定的法术 ID，当前值只在控件里显示。

法术卡展示当前图标。没有指定图标时，查施法类型和效果最接近的原版法术，从其 `SpritePathReference` 取得图标键。例如读 `inspect_game_data({"action":"record","table":"Magic","id":"1"})` 核对枯萎术的图标。把候选键传给字段清单，使用 `icons` 返回的 `previewFile`。玩家指定颜色、形状或其他外观时，查看候选预览后再选择。没有可核实的预览时，显示资源键并说明无法确认外观。不要根据资源键推断颜色或形状。按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 绑定图标和候选。只读原版法术作为参考时展示图标和来源。

施法目标、消耗、检定和实际效果只展示。根据 `dice`、`effects.damage` 和 `effects.rows` 说明检定与各触发时机执行的动作，把它们和可编辑的效果说明分开。详情关联读 `detailLinks`，实际施加的状态从执行的动作里核对。已有相关状态页时提供相对链接。修改战斗配置通过「发送给 Agent」。

保存后回读法术记录和本地化，再从总页重开，核对新值与图标预览。

生成法术图标或用玩家成品图替换时，按 [magic-art-design](../magic-art-design/SKILL.md) 处理。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对名称、说明、图标、目标和实际效果。保存后核对本地化和重开。
