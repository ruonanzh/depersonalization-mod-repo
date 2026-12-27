---
name: item-design
description: 制作或修改背包物品，或从物品页编辑物品名称、描述和图标时使用。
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

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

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

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 物品与装备编辑页

交付新增或修改的物品或装备时，生成或更新对应的物品编辑页，并从成品总页链接。

从成品总页或职业页进入独立物品页。页面放在同一 `.preview` 目录，用相对链接返回总页和已有的职业页。用 `node tools/list-item-fields.mjs <物品文件> [StreamingAssets] [候选图标键...]` 读取可编辑字段、有效物品 ID、分类和装备配置。

按 `field` 绑定名称、描述和图标，把 `value` 预填到控件并加 `data-field-binding`。描述用多行文本域。用「检查并保存」写回工程。名称和描述同时写入简体中文本地化。页面标题重复显示物品名时，用 `data-item-label` 绑定名称字段。

清单返回 `effectDescription` 时，在物品页提供装备效果说明文本域，保存时同步简体中文本地化。

装备确认提示、使用和投掷说明按清单返回的文字字段编辑。独立神话条目和探索主动技能用 `node tools/list-catalog-text-fields.mjs <记录文件>` 读取，以 `field` 绑定，预填 `text`，加 `data-field-binding`。用「检查并保存」同步工程和简体中文本地化。

物品卡展示当前图标。用 `list-item-fields.mjs` 返回的 `icons[].previewFile` 读取原尺寸 PNG。按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 绑定图标和候选。选项显示已核实的资源键或名称及来源。没有可核实的预览时，显示资源键。旧式 `IconPath` 可以作为现有图标的参考。

道具、武器、装备按 `ItemType` 的 `1`、`2`、`3` 分别展示。普通／神话取 `mythical`。分类和装备规则用只读表展示。当前图标只用下拉框和预览展示。保存图标时沿用记录的资源类型。改分类、装备效果或加工时用「发送给 Agent」。保存后回读物品记录和涉及的本地化，从总页重开核对。

生成物品图标或用玩家成品图替换时，按 [item-art-design](../item-art-design/SKILL.md) 处理。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对来源链接、分类、当前图标预览和一项名称或说明保存后重开的结果。
