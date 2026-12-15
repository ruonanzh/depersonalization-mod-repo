---
name: investigator-design
description: 制作、修改或查看建卡时可选的调查员形象，或在模组总页编辑形象条目名、头像和模型时使用。
---

# 调查员建卡形象

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写建卡形象

在 `Game/CharacterCreation/<形象条目>.txt` 新建或修改建卡形象，按 `Data.value.Index` 定位。核对 `Name`、`HeadIconReferenece.Key` 及 `RoleModelName` 或 `RoleModelReference.Key`。职业与玩家建卡时填写的名字按各自入口处理。

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"CharacterCreation","id":"1"})`，看原版「通用模型1」的头像、模型和索引。

**按需求找样例。** 按玩家希望沿用的形象、头像键或模型键去 `Game/CharacterCreation/` 搜记录。只换头像时找模型相同、头像不同的记录对照。需要改模型时，沿 `RoleModelName` 或 `RoleModelReference.Key` 核对实际模型资源。

模型先读 `RoleModelName`，为空再读 `RoleModelReference.Key`。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作总页编辑区

交付新增或修改的调查员形象时，在成品总页生成或更新这些形象的编辑区。

沿用 [mod-page](../mod-page/SKILL.md) 的通用规则。方案页使用当前设计稿。工程已有形象记录时，在总页预填形象条目名、头像和当前模型。给控件加 `data-field-binding`，字段名用 `investigator.<Index>.name`、`investigator.<Index>.portrait` 和 `investigator.<Index>.model`。头像和模型用当前工程或原版能核对的资源键。

面板为每个字段提供「检查并保存」。按记录现有格式写回，保留索引和其他字段。收到保存回执后回读记录，从总页重开确认值。两条形象共用模型时，核对另一条形象的记录。

为形象挑选新素材时按 [asset-design](../asset-design/SKILL.md) 查最接近的原版形象。用 `node tools/list-character-art.mjs <人物记录.txt> [StreamingAssets] [--portrait <候选键>]...` 取头像和模型的当前预览，头像选项用 `portraitOptions` 的 `previewFile`。把可核实的图片放在形象卡内。可保存选择按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 绑定。候选可从同类原版形象记录核实。

生成头像或直接用玩家图片换头像时，按 [character-art-design](../character-art-design/SKILL.md) 处理。登记新键后只更新目标头像引用。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对总页形象区的名称、头像和模型是否对应同一索引。保存一项后重开核对。
