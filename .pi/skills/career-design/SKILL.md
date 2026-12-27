---
name: career-design
description: 查看或制作调查员职业，以及从模组总页编辑职业名称、简介和起始物品时使用。
---

# 职业编辑页

制作可选职业，设置初始物品与技能选择。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Career/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Career","id":"1"})` 读原版学者的 `BaseItems`。用 `inspect_game_data({"action":"record","table":"Item","id":"1002"})` 核对携带的螺丝刀。

## 重点字段

区分起始赠送、后续解锁和技能检定。物品列表的顺序及有意重复要保留。

- `Id`　职业。
- `BaseItems`　起始物品。
- `BaseGold`　初始资金。
- `SkillIdsAtLeast` / `SkillIdsAtMost`　选择范围。
- `SkillPointAlgorithm`　技能点计算方式。沿用原文件的计算规则。
- `FocusSkillCheckData1`　专注条件。决定何时检查专注条件。
- `FocusSkillEffectData1`　专注效果。角色原本擅长这项技能时会执行进阶效果，否则执行普通效果。两组不会一起执行。

## 写入与检查

写入有效物品编号，保留未涉及的技能点算法。

涉及其他文件时，按改动选择[物品与装备](../item-design/SKILL.md)、[调查员形象](../investigator-design/SKILL.md)、[特质](../trait-design/SKILL.md)。

改初始道具只查目标职业与有效物品编号。只在调整选择数量时看可选范围。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写职业

在 `Game/Career/<职业ID>.txt` 新建或修改职业，按 `Data.value.Id` 定位 `Name`、`Des`、`BaseItems` 和职业规则。按实际加载的物品 ID 核对起始物品，个别物品的内容按 `item-design` 修改。

**按需求找样例。** 在 `Game/Career/` 按职业名或所需字段找参考。做初始物品时找 `BaseItems` 并追物品 ID。做技能选择时，用 `SkillIdsAtLeast`、`SkillIdsAtMost` 或对应的专属技能配置比较同类职业。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作职业编辑页

交付新增或修改的职业时，生成或更新职业编辑页。

成品总页列出职业编辑入口和可编辑范围。职业名称、简介和当前携带的物品以职业页为准。职业页只说明已核实的字段用途。职业页与总页互用同目录的相对链接。

用 `node tools/list-career-fields.mjs <职业文件> [StreamingAssets] [候选物品ID...]` 读取职业名称、简介、起始物品和技能。`StreamingAssets` 用当前工作区登记的游戏路径核对。候选物品 ID 可根据玩家需求追加。`itemOptions` 里有来源的物品才作为新增选项。已有物品若查不到名称，保留 ID，并提示需要核对。

将回传的 `field` 原样填入控件的 `name`，加 `data-field-binding` 并预填原值。简介用多行文本域。名称和简介用「检查并保存」同步工程文字与简体中文本地化。页面标题若重复显示职业名，可用 `data-career-label` 绑定同一个名称字段。

起始物品用一个 `<select multiple>`，选项显示物品名和来源，`value` 用数字 ID。用选中状态表示是否携带。按 `BaseItems` 的顺序放置当前已选项并标记 `selected`，保留重复出现的条目。未选的已核对物品列在其后。工程内有对应物品页时，按有效物品 ID 为起始物品提供相对链接。职业页维护发放清单，物品页维护物品本身。

```html
<input name="career.720002.name" data-field-binding value="黑客">
<select name="career.720002.baseItems" data-field-binding multiple>
  <option value="1002" selected>螺丝刀 · 原版</option>
</select>
```

按清单分别显示技能下限和职业专长。职业专长的触发条件说明、基础效果说明和进阶效果说明可按清单绑定，用「检查并保存」同步工程和简体中文本地化。调整技能、解锁和其他职业规则时用「发送给 Agent」。收到保存回执后，回读职业记录、物品引用和涉及的本地化，从总页重开核对。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对起始物品名称、来源、选中状态和已有物品页的链接。保存后重开核对。
