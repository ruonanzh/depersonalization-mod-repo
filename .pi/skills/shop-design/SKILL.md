---
name: shop-design
description: 查看模组内的商店、货架和入口，编辑售价、初始库存和店铺初始资金，或展示商店面板插画时使用。
---

# 商店编辑页

按开店动作找到实际店铺，调整库存、价格和资金。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/ModuleForm.txt`
- `Game/CommonShop/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"MOWUGUIYIZHE"})`，在 `ModuleForm.txt` 中找 `ShopKey`「药店」，读 `ShopMoney` 和 `ShopItemData`。对照同级 `Room/PULUOWEISIDENGCHENGOU.txt` 的 `EnterShopOption.OpenKey`。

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

按 `OpenKey` 判断实际来源。只更新命中店铺的货架行，保留零库存语义。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

只核对一条货架、库存和物品。入口改动才查开店事件。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写商店

在 `GameModules/<模块目录>/ModuleForm.txt` 的 `Module.value.Shop[]` 新建或修改商店，按 `ShopKey` 定位店铺，再按货架条目定位售价、库存和资金。核对房间中的 `EnterShopOption.OpenKey` 与商店键一致。保留同一文件中的阶段、任务和结局。

**按需求找样例。** 普通货架找 `ShopItemData` 和 `ShopMoney`，需要回收商品查 `CanSell`，需要议价或特殊价格查 `OverridePriceConfig` 及相关动作。沿示例的 `ShopKey` 找使用它的 `EnterShopOption.OpenKey`，核对入口条件。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作商店编辑页

交付新增或修改的商店时，生成或更新商店编辑页。

从成品总页进入独立商店页。页面放在同一 `.preview` 目录，用相对链接返回总页。用 `node tools/list-shop-fields.mjs <ModuleForm.txt> [商店键]` 读取商店、货架和房间入口。

按清单的 `field` 绑定货架售价、初始库存和店铺初始资金。用 `value` 预填数值输入框，再加 `data-field-binding`。售价、库存和店铺资金的当前值各显示一次，放在对应输入框里。说明文字只说明字段用途。售价和库存用整数，库存可以是零。用「检查并保存」局部写入 `Module.value.Shop`。字段使用商店键、货架行位置和商品 ID 定位。回读工程，核对同文件的任务、结局和其他店铺，再从总页重开商店页。

商店页显示商品名和 ID。已有物品页时，商品名链接到对应物品页。货架售价是本店的标价，物品的基础价格到物品页核对。商店初始库存和资金用于建立交易记录，已有记录可能沿用保存的值。已有开店房间页时，入口链接到该房间页。

店主、入口条件、议价和商品增删通过「发送给 Agent」。房内的开店动作由所属房间页维护。成品总页只提供商店入口和可编辑范围。当前货架和资金以商店页为准。

商店配置插画时，在商店页展示 `RoleImgReference` 对应的现图。商品可以引用 [item-design](../item-design/SKILL.md) 的已核实预览。

按 [素材生成控件](../mod-page/SKILL.md#素材控件) 在可换的商店插画下方手写「生成提示词」文本域。目标用 `shop/<模块目录>/<商店键>/RoleImgReference`。旧页的 `shop.<商店键>.RoleImgReference` 须从来源页唯一确定模块和商店。`data-asset-prompt-for` 填目标，`name` 用 `assetPrompt.<目标>`，不加 `data-field-binding`。绘制、预览和换图按 [shop-art-design](../shop-art-design/SKILL.md) 处理。

店主闲聊和议价事件里的显示文字，按 [text-room-design](../text-room-design/SKILL.md) 的事件文字保存方法读取本模块的 `ModuleForm.txt`。把控件放在所属商店和事件旁。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对入口、目标货架和重开后的数值，同时核对共享文件的任务和结局。
