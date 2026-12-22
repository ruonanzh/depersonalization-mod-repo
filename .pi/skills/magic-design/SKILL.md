---
name: magic-design
description: 制作或查看法术配置，或从法术页编辑名称、法术说明、效果说明和图标时使用。
---

# 法术编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写法术

在 `Game/Magic/<ID>.txt` 新建或修改法术，按 `Data.value.Id` 定位目标记录。

只修改名称、说明或图标时，保留已有的消耗、检定、目标和动作。新建法术或修改战斗效果时，沿动作引用核对状态与对象所在记录。角色或特质授予法术的记录按所属 SKILL 处理。

按法术名称或图标键查找原版法术时，用 `find_game_asset({"kind":"magic","keywords":["枯萎术"]})`。取得候选 ID 后，用 `inspect_game_data` 的 `record` 核对 `Magic` 表中的完整记录。

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Magic","id":"1"})` 读原版枯萎术，核对 `Name`、`MagicDesc`、`EffectDesc` 和 `MagicEffectList`。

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
