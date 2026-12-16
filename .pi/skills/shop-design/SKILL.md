---
name: shop-design
description: 查看模组内的商店、货架和入口，编辑售价、初始库存和店铺初始资金，或展示商店面板插画时使用。
---

# 商店编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写商店

在 `GameModules/<模块目录>/ModuleForm.txt` 的 `Module.value.Shop[]` 新建或修改商店，按 `ShopKey` 定位店铺，再按货架条目定位售价、库存和资金。核对房间中的 `EnterShopOption.OpenKey` 与商店键一致。保留同一文件中的阶段、任务和结局。

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"MOWUGUIYIZHE"})`，在 `ModuleForm.txt` 中找 `ShopKey`「药店」，读 `ShopMoney` 和 `ShopItemData`。对照同级 `Room/PULUOWEISIDENGCHENGOU.txt` 的 `EnterShopOption.OpenKey`。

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
