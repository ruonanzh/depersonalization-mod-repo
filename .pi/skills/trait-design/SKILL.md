---
name: trait-design
description: 查看特质触发和状态引用，或编辑特质与状态的名称、描述、建卡候选和持续规则时使用。
---

# 特质与状态编辑页

编辑建卡候选、特质触发及效果。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Trait/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Trait","id":"10001"})` 读原版「仪式改造」，再用 `inspect_game_data({"action":"record","table":"Buff","id":"201"})` 追 `BuffsLink`。

## 重点字段

建卡候选、唤醒和沉睡为不同阶段。关联状态说明与施加状态的动作分开。

- `IsCanCreateGet`　建卡可得。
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

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写特质和状态

在 `Game/Trait/<ID>.txt` 新建或修改特质，按 `Data.value.Id` 定位特质文案、建卡候选和触发。状态写在 `Game/Buff/<ID>.txt`，按自己的 `Id` 定位持续回合、死亡清理、叠层和效果。区分 `BuffsLink` 的详情关联和事件中的实际引用，核对状态的使用者。

**按需求找样例。** 按玩家要的触发时机查 `CreateEvent`、`WakeEvent` 或 `SleepyEvent`，继续读动作里实际应用的状态。改持续、叠层或死亡清理时，分别查 `Duration`、`OverlayType` 或 `IsDeathClear`，并核对谁在用该状态。

**查单条状态记录。** 查原版 1 号状态的持续配置时，调用 `inspect_game_data({"action":"search","table":"Buff","id":"1","field":"Duration"})`。对照 `Path` 区分 `$.Data.value.PresetData.BasicConfig.Duration` 和 `$.Data.value.Duration`。查 `Duration` 出现的所有位置时，保持 `table` 和 `id` 的值不变。把 `field` 换成 `query`。`FieldName` 中的 `"Duration"` 只表示字段名称。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作特质和状态编辑页

交付新增或修改的特质或状态时，按本次涉及的记录分别生成或更新特质页和状态页。

从成品总页进入独立特质页和状态页。页面放在同一 `.preview` 目录，用相对链接返回总页。用 `node tools/list-trait-fields.mjs <Trait 或 Buff 文件> [--game <StreamingAssets>]` 读取字段和引用。按记录 `Id` 定位。

用 `field` 作控件名，预填 `value` 并加 `data-field-binding`。名称、描述用文本控件，描述可用多行文本域。建卡候选和死亡清理用下拉框，值为 `true` 或 `false`。持续回合用非负整数，零表示回合数本身不会让状态到期。当前值只在控件里显示。用「检查并保存」写回工程。名称和描述同时写入简体中文本地化。清单返回的创建、唤醒和沉睡效果说明也可直接保存。保存时同步工程和简体中文本地化。

特质页分别展示详情关联 `detailLinks`、创建／唤醒／沉睡事件及其中的 `eventReferences`。状态页从 `users` 展示本工程内找到的初始状态、详情关联、条件和事件引用。已有状态页时，给相关状态提供相对链接。触发、叠层和实际效果只展示，修改通过「发送给 Agent」。

按 [trait-art-design](../trait-art-design/SKILL.md) 核实并展示当前状态图标。状态页只用 `buff.<正整数ID>.IconPathReference`，核对 `Game/Buff/<ID>.txt` 的 `Data.value.IconPathReference`。

特质页只展示关联状态的图标，标明所属状态并链接到已有状态页。只为本页负责的状态记录提供入口。用记录的 `Id` 替换 `<正整数ID>`。当前独立图标为空或来源不明时只展示。按 [素材控件](../mod-page/SKILL.md#素材控件) 在可换图的预览下方添加「生成提示词」文本域。用目标填写 `data-asset-prompt-for`，用 `assetPrompt.<目标>` 填写 `name`。文本域不加 `data-field-binding`。

回读特质或状态记录和涉及的本地化。核对原有详情关联、触发动作和战技引用，再从总页重开对应编辑页。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对详情关联与实际触发是否分别显示。检查两页的保存、引用链接和重开。
