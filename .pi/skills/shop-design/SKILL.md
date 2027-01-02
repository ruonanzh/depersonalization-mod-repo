---
name: shop-design
description: 查看模组内的商店、货架和入口，编辑售价、初始库存和店铺初始资金，或展示商店面板插画时使用。
---

# 商店

按开店动作找到实际店铺，调整库存、价格和资金。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/ModuleForm.txt`
- `Game/CommonShop/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/MOWUGUIYIZHE/ModuleForm.txt","field":"ShopKey","value":"药店"})` 定位药店。核对 `ShopMoney` 和 `ShopItemData`。对照同级 `Room/PULUOWEISIDENGCHENGOU.txt` 的 `EnterShopOption.OpenKey`。

`inspect_game_data({"action":"record","table":"CommonShop","id":"LIANJISHANGDIANCESHI"})`。按本次用途换用同类记录。

## 重点字段

模块商店和通用商店的来源不同。按实际入口定位，区分物品表价格与店铺售价。

- `Module.value.Shop[]` 或 `CommonShop` 的 `Data.value`　店铺。
- `ShopKey`　店号。
- `ShopItemData`　货架。
- `ShopMoney`　资金。
- `ItemId`　商品。玩家可以购买的物品。
- `Price`　价格。购买一件商品要付多少钱。
- `Count`　库存。商店出售多少件这种物品。
- `ShopRoleId`　店主。选择担任店主的人物。
- `RoleImgReference`　店主图片。选择商店界面中显示的人物图片。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 商店人物图 · 1019　`find_game_asset({"kind":"image","keywords":["zhahuodian_role_1"]})`

## 写入与检查

按 `OpenKey` 判断实际来源。只改目标货架行。`Count` 写入初始库存。不要把零库存改为无限供应。已有存档可能保留之前的库存。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

只核对一条货架、库存和物品。入口改动才查开店事件。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写商店

在 `GameModules/<模块目录>/ModuleForm.txt` 的 `Module.value.Shop[]` 新建或修改商店，按 `ShopKey` 定位店铺，再按货架条目定位售价、库存和资金。核对房间中的 `EnterShopOption.OpenKey` 与商店键一致。保留同一文件中的阶段、任务和结局。

**按需求找样例。** 普通货架找 `ShopItemData` 和 `ShopMoney`，需要回收商品查 `CanSell`，需要议价或特殊价格查 `OverridePriceConfig` 及相关动作。沿示例的 `ShopKey` 找使用它的 `EnterShopOption.OpenKey`，核对入口条件。

生成或替换商店插画时，按 [shop-art-design](../shop-art-design/SKILL.md) 处理。
