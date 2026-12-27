---
name: item-design
description: 制作或修改背包物品，或编辑物品名称、描述和图标时使用。
---

# 选择和制作背包物品

新增物品、调整装备效果或修改物品文字。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Item/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"Item","id":"1002"})`，读原版螺丝刀的 `ItemId`、`ItemName` 和 `IconPathReference`。查其他表的写法时，同一调用可用 `ItemProcess` 和 `1001`、`MythicalItem` 和 `1`、`ExploreInitiativeSkill` 和 `1`。

## 重点字段

物品身份按有效编号解析。图标键不是物品编号。使用、装备、投掷、获得是不同效果入口。

- `ItemId` / `UniqueKey`　有效编号来源。
- `ItemName` / `ItemDes`　显示文本。
- `IconPathReference.Key`　图标。
- `GetItemOpts`　获得时效果。
- `ItemType`　物品类别。
- `Price`　价格。填写物品本身的价格。商店如果单独定了售价，这里的修改不会改变那个售价。
- `ConfigData`　使用效果。逐项修改使用这件物品时的效果。其他地方可能会指定第几项生效，所以这里不能调换顺序。
- `EquipmentConfigData`　装备与武器配置。只显示文件中已有的属性。切换类别需要同时核对装备结构。
- `ThrowConfigData`　投掷效果。在这里修改这条效果的说明和使用条件。
- `UseSimplifiedConfig`　使用简化配置。保留文件的版本和配置标记。编辑前先核对简化配置与完整记录的关系。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 物品图标 · 1004　`find_game_asset({"kind":"image","keywords":["icon_item_luosidao"]})`

## 写入与检查

使用查询结果中的有效物品编号。修改说明时保留效果、编号和其他语言。

涉及其他文件时，按改动选择[物品加工](../item-process-design/SKILL.md)、[神话条目](../mythical-item-design/SKILL.md)、[模块商店与通用商店](../shop-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

改售价只核对价格和目标记录。改身份时再查受影响引用。改行为只查命中的配置分支。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写物品和装备

在 `Game/Item/<记录>.txt` 新建或修改物品，按 `Data.value.ItemId` 定位字段，核对文件键与有效物品 ID。加工、独立神话条目和探索主动技能分别在 `Game/ItemProcess/`、`Game/MythicalItem/` 和 `Game/ExploreInitiativeSkill/` 写各自的记录。图标核对资源键，发放、商店货架与职业携带各自维护物品引用。

**按字段值反查物品。** 查哪些原版背包物品关联神话条目 1 时，调用 `inspect_game_data({"action":"search","table":"Item","field":"MythicalId","value":1})`。查整张 `Item` 表时，不传 `id`。`value` 传数字 `1`。字符串 `"1"` 和数字 `1` 匹配不同的值。按返回的记录编号用 `record` 核对 `ItemId`、`ItemName` 和 `MythicalId`。

**按需求找样例。** 按物品用途、名称或外观找候选。先核对 `ItemType`，再看要复用的使用或装备字段。加工沿材料和产物 ID 找 `ItemProcess`，独立神话效果或探索主动能力用对应的记录表。需要核对获得方式时，到相关房间、职业或商店找该物品 ID。

### 查物品和图标

先查外形或用途最接近的原版图标和物品素材。

原版背包图标的尺寸是 25 × 25 像素。

1. 调用 `find_game_asset`，普通物品和装备使用 `kind=item`，神话物品使用 `kind=mythicalItem`。在 `keywords` 中填写物品名称。引用神话物品时区分 `Index` 和背包物品的 `ItemId`。
2. 找不到合适的图标时，用别名、形状或用途查同类物品。
3. 打开候选图标的预览。优先选与目标物品一致的图标。没有对应图标时，选外形接近、玩家能认出的原版图标。

### 引用图标

读取所选图标的原版物品配置。把图标的资源类型和资源键填入模组物品配置。重读成品，核对它引用的是预览中选定的图标。

### 核对获得和使用

核对物品 ID、获得和使用或交付动作，试玩检查背包图标、数量和重复使用。

生成物品图标或用玩家成品图替换时，按 [item-art-design](../item-art-design/SKILL.md) 处理。
