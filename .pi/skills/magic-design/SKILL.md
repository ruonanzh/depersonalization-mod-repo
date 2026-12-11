---
name: magic-design
description: 制作或查看法术配置，或从法术页编辑名称、法术说明、效果说明和图标时使用。
---

# 法术编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写法术

在 `Game/Magic/<ID>.txt` 新建或修改法术，按 `Data.value.Id` 定位名称、说明、图标以及消耗、检定、目标和动作。沿动作引用核对状态与对象所在记录。角色或特质授予法术的记录按所属 SKILL 处理。

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Magic","id":"1"})` 读原版枯萎术，核对 `Name`、`MagicDesc`、`EffectDesc` 和 `MagicEffectList`。

**按需求找样例。** 按目标、施法代价、检定和实际效果筛记录。用 `TargetSelectDatas` 区分目标选择方式，用 `Costs`、`CostRound` 对照代价，从 `MagicEffectList` 核对实际效果类型，再追到引用的状态或技能记录。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作法术编辑页

交付新增或修改的法术时，生成或更新对应的法术编辑页。

从成品总页进入独立法术页。页面放在同一 `.preview` 目录，用相对链接返回总页。用 `node tools/list-magic-fields.mjs <法术文件> [StreamingAssets] [候选图标键...]` 读取字段、图标候选和战斗配置。

按清单的 `field` 作控件名，预填 `value` 并加 `data-field-binding`。名称用文本框，法术说明和效果说明用多行文本域。用「检查并保存」写回工程，三项文字同时写入简体中文本地化。页头和总页入口用固定的法术 ID，当前值只在控件里显示。

图标用单选下拉框，选项的 `value` 为已核对的资源键，保留记录的资源类型。有 `previewFile` 时，从 PNG 文件生成 data URL，写入选项的 `data-magic-preview`。用带 `data-magic-icon` 的 `img` 显示选中图标，属性值用图标字段的 `field`。没有可核实的预览时，显示资源键。页面布局样式用本页容器类限定作用范围。

施法目标、消耗、检定和实际效果只展示。根据 `dice`、`effects.damage` 和 `effects.rows` 说明检定与各触发时机执行的动作，把它们和可编辑的效果说明分开。详情关联读 `detailLinks`，实际施加的状态从执行的动作里核对。已有相关状态页时提供相对链接。修改战斗配置通过「发送给 Agent」。

保存后回读法术记录和本地化，再从总页重开，核对新值与图标预览。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对名称、说明、图标、目标和实际效果。保存后核对本地化和重开。
