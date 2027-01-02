---
name: module-design
description: 查看模块入口、阶段和结局，或修改模块标题、简介、封面、结局显示标题和结算正文时使用。
---

# 模块与结局

确定开始房间、阶段、房间登记和结局。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/ModuleForm.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/HUANGYANYUQIZHA/ModuleForm.txt","field":"Stages"})` 查阶段。核对 `IsBornRoom` 和 `EndingConfig`。对照同级 `Room/JIAOTANGDATING.txt` 的 `ModuleClearOption`。《旧裁缝铺》可对照旧式结局。

## 重点字段

区分模块资料、阶段、任务和商店分区。正式开局从阶段找，不从试玩文件找。

- `Module.value`　模块设置。
- `Stages`　阶段。
- `IsBornRoom`　开局标记。
- `EndingConfig`　结局。
- `ModuleKey`　模组标识。房间通过这个标识关联模组。
- `Type`　模组类型。选择探索、文字或规则玩法。更改类型不会自动生成相应地图。
- `IntroduceConfig`　模组介绍。玩家在选择模组时看到的内容。
- `TeamLimit`　队伍人数上限。控制队伍最多可以有多少人。
- `IsTransferMapOn`　启用地图快速旅行功能。让玩家通过地图前往其他地点。请先设置传送地点，再到各个房间选择是否允许从那里出发。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 模块封面 · 1009　`find_game_asset({"kind":"image","keywords":["icon_module_03"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`
- 地点图标 · 1012　`find_game_asset({"kind":"image","keywords":["avgMapPanel_nodeIcon_10"]})`

## 写入与检查

在已有模块里只改目标区段。新房间要核对阶段登记。测试起点或指定入口可以覆盖 `IsBornRoom`。验收正式开局时，从模块入口进入。

涉及其他文件时，按改动选择[探索房](../room-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)、[任务与线索](../quest-design/SKILL.md)、[模块商店与通用商店](../shop-design/SKILL.md)、[试玩起点](../test-design/SKILL.md)。

改标题只回读标题及翻译。改入口检查目标房间。改结局才查实际触发和结局键。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写模块和结局

在 `GameModules/<模块目录>/ModuleForm.txt` 新建或修改模块。`Module.value` 写作品资料、阶段和房间登记，`ModuleRecord.value.EndingConfig` 写显式结局。回读 `Room/*.txt` 中实际执行的结算动作。遇到沿用旧式结局的工程时，先核对原识别键和正文，再按现有结局保存规则调整登记及动作。保留任务和商店记录。

**按需求找样例。** 首房或阶段变更按相同的 `Stages`、`Rooms`、`IsBornRoom` 和 `ActiveBranchId` 查。多结局先找有多条 `EndingConfig` 的模块，再追各房间 `ModuleClearOption` 的分支和结局键。已有工程用实际结算动作判断结局写法。

生成模组封面或用玩家成品图替换时，按 [module-art-design](../module-art-design/SKILL.md) 处理。
