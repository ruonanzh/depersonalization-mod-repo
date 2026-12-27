---
name: investigator-design
description: 制作、修改或查看建卡时可选的调查员形象，或在模组总页编辑形象条目名、头像和模型时使用。
---

# 调查员建卡形象

修改建卡时出现的形象、头像和模型。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/CharacterCreation/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"CharacterCreation","id":"1"})`，看原版「通用模型1」的头像、模型和索引。

## 重点字段

以建卡条目为对象，核对头像和模型各自的来源。沿用原始拼写。

- `Index`　条目索引。
- `Name`　名称。
- `RoleModelReference`　外观。
- `HeadIconReferenece`　头像引用。
- `RoleModelName`　人物外观。按名称选择人物外观。已有外观名称时，优先在这里修改。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 人物外观参考　`find_game_asset({"kind":"character","keywords":["亚南"]})`

## 写入与检查

保留原始字段拼写。只改建卡形象时不改同名 NPC。

涉及其他文件时，按改动选择[角色外观配置](../role-model-design/SKILL.md)、[职业](../career-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

换头像只查对应图片和建卡展示，保留角色默认图。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写建卡形象

在 `Game/CharacterCreation/<形象条目>.txt` 新建或修改建卡形象，按 `Data.value.Index` 定位。核对 `Name`、`HeadIconReferenece.Key` 及 `RoleModelName` 或 `RoleModelReference.Key`。职业与玩家建卡时填写的名字按各自入口处理。

**按需求找样例。** 按玩家希望沿用的形象、头像键或模型键去 `Game/CharacterCreation/` 搜记录。只换头像时找模型相同、头像不同的记录对照。需要改模型时，沿 `RoleModelName` 或 `RoleModelReference.Key` 核对实际模型资源。

模型先读 `RoleModelName`，为空再读 `RoleModelReference.Key`。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作总页编辑区

交付新增或修改的调查员形象时，在成品总页生成或更新这些形象的编辑区。

沿用 [mod-page](../mod-page/SKILL.md) 的通用规则。方案页使用当前设计稿。工程已有形象记录时，在总页预填形象条目名、头像和当前模型。给控件加 `data-field-binding`，字段名用 `investigator.<Index>.name`、`investigator.<Index>.portrait` 和 `investigator.<Index>.model`。头像和模型用当前工程或原版能核对的资源键。

面板为每个字段提供「检查并保存」。按记录现有格式写回，保留索引和其他字段。收到保存回执后回读记录，从总页重开确认值。两条形象共用模型时，核对另一条形象的记录。

为形象挑选新素材时，先从原版 `CharacterCreation` 记录中找外形最接近的形象，核对头像和模型键。用 `node tools/list-character-art.mjs <人物记录.txt> [StreamingAssets] [--portrait <候选键>]...` 取头像和模型的当前预览，头像选项用 `portraitOptions` 的 `previewFile`。把可核实的图片放在形象卡内。可保存选择按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 绑定。候选可从同类原版形象记录核实。

生成头像或直接用玩家图片换头像时，按 [character-art-design](../character-art-design/SKILL.md) 处理。登记新键后只更新目标头像引用。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对总页形象区的名称、头像和模型是否对应同一索引。保存一项后重开核对。
