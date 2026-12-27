---
name: investigator-design
description: 制作、修改或查看建卡时可选的调查员形象、名称、头像和模型时使用。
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

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写建卡形象

在 `Game/CharacterCreation/<形象条目>.txt` 新建或修改建卡形象，按 `Data.value.Index` 定位。核对 `Name`、`HeadIconReferenece.Key` 及 `RoleModelName` 或 `RoleModelReference.Key`。职业与玩家建卡时填写的名字按各自入口处理。

**按需求找样例。** 按玩家希望沿用的形象、头像键或模型键去 `Game/CharacterCreation/` 搜记录。只换头像时找模型相同、头像不同的记录对照。需要改模型时，沿 `RoleModelName` 或 `RoleModelReference.Key` 核对实际模型资源。

模型先读 `RoleModelName`，为空再读 `RoleModelReference.Key`。

生成头像或直接用玩家图片换头像时，按 [character-art-design](../character-art-design/SKILL.md) 处理。登记新键后只更新目标头像引用。
