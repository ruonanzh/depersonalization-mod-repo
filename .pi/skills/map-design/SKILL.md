---
name: map-design
description: 制作区域地图，或编辑地图点位、显示条件、进入条件和目标房间时使用。
---

# 区域地图编辑页

新增地点或调整底图、点位和目标房间。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"MOWUGUIYIZHE"})`，从 `ModuleForm.txt` 同级读取 `Room/PULUOWEISIDENGCHENGOU.txt`，查 `MapBgTrigger`、`TarUIPos`、`DisplayChecks`、`TriggerChecks` 和 `EnterRoomOpt`。

## 重点字段

显示条件、进入条件和实际跳转分开看。区分底图变换和地点自定义坐标。

- `Room.value.MapBgTrigger`　底图配置。
- `Design`　节点。
- `BgRootLocalPos` / `BgRootLocalScale`　背景变换。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `NodeName`　地点名称。地图上显示的名字。
- `TarUIPos`　玩家标记位置。调整玩家标记位置，数值以原文件的坐标为准。
- `UseCustomPoint`　指定玩家标记位置。开启后把地图上的玩家标记移到下方指定的位置。关闭后标记跟随地点。不会改变进房后的落脚点。
- `EnterRoomOpt`　进入房间。设置目的地。
- `TargetNodeKey`　落脚点。填写目的房间中的位置名称。更换房间后请一起修改这里。
- `DisplayChecks`　显示条件。
- `TriggerChecks`　进入条件。

改底图时，先在生效的配置中查 `MapBgRes`。保留地点的相对位置。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 地图底图 · 1020　`find_game_asset({"kind":"image","keywords":["mapPanel_map_1"]})`
- 地点图标 · 1012　`find_game_asset({"kind":"image","keywords":["avgMapPanel_nodeIcon_10"]})`

## 写入与检查

先辨认当前底图配置。通过 `Room` 修改地图，不新增独立 `BigMap` 表入口。

涉及其他文件时，按改动选择[传送地图](../transfer-map-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)。

移动图钉只看位置。改目标才看配对动作与落脚点。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写地图房

在 `GameModules/<模块目录>/Room/<地图房文件>.txt` 新建或修改区域地图。用 `Room.value` 的 `MapRoomConfig` 配底图及画布，在 `Design.value` 中按 `MOD_Data_MapNode` 定位图钉。分别核对 `DisplayChecks`、`TriggerChecks`、`EnterRoomOpt` 和分场动作，并按 `module-design` 核对地图及目标房登记。默认底图的选图与替换按 [map-art-design](../map-art-design/SKILL.md) 处理。

区域地图使用 `MapRoomConfig` 和 `MOD_Data_MapNode`。传送地图使用 `TransferMapConfig` 和 `MOD_Data_TransferMapNode`。修改已有地图时，保留房间类型、节点类型和地图登记。不要为了使用区域地图编辑页而转换节点类型。

`TarUIPos` 是区域地图的自定义 UI 坐标。`Transform.localPosition` 是场景中的局部坐标。两者使用不同的坐标系。不要直接复制坐标值，也不要按固定比例换算。修改自定义 UI 坐标时，保留场景坐标和传送地图登记。

移动已有的传送地图节点时，按房间键和节点键核对 `ModuleForm.txt` 中的 `TransferMap.List[].NodeList[].Pos`。如果原有登记坐标与节点的 `Transform.localPosition` 一致，移动时同步修改对应的坐标分量。如果两者不同，先核对该工程的其他节点和登记方式。保留未启用的 `TarUIPos` 和 `UseCustomPoint` 原值。

**按需求找样例。** 用 `MapRoomConfig` 筛地图房。无条件点位看 `EnterRoomOpt`，按线索或记录解锁的点位查非空的 `DisplayChecks` 或 `TriggerChecks`，进入指定分场时查点位动作并到目标房核对分场。选有相同点位行为的记录。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作地图编辑页

交付新增或修改的地图房时，生成或更新对应的区域地图编辑页。

从成品总页进入独立区域地图页。用 `node tools/list-map-fields.mjs <地图房文件>` 读取底图、点位、显示条件、进入条件和目标。用当前底图叠加点位，逐项列出目标房间及分场，并链接到已有房间页。底图文件缺失时说明缺失的资源键。

清单给出的字段用 `field` 作控件名，预填 `value`，加 `data-field-binding`。编辑页可直接保存已有的自定义 UI 坐标、线索或记录的存在条件，以及普通目标房和单一的无条件分场切换。坐标控件标明「地图显示位置」。保存坐标时只修改 `TarUIPos`。新增条件或处理多分支动作时用「发送给 Agent」。显示条件和进入条件分别说明。

区域地图的房间名和点位名用 `node tools/list-text-room-fields.mjs <地图房文件>` 读取。按位置匹配，用 `field` 绑定，预填 `text` 并加 `data-field-binding`。「检查并保存」会同步本地化。

点位的补充说明从 `list-map-fields.mjs` 的 `description` 字段读取。预填返回的 `value`。保存说明时同步简体中文本地化，保留点位和导航。

在地图叠加图旁预览当前底图。生成或替换时保留原图、点位和跳转，等玩家确认后应用。

新选底图时，找主题、布局和画布比例相近的原版地图。从原版 `MapRoomConfig` 核对实际引用，再预览底图。

默认底图的目标用 `map/<模块目录>/<房间键>/DefaultMapBg`。按 [素材控件](../mod-page/SKILL.md#素材控件) 在可换图的预览下方添加「生成提示词」文本域。用目标填写 `data-asset-prompt-for`，用 `assetPrompt.<目标>` 填写 `name`。文本域不加 `data-field-binding`。换图后核对图钉和点击位置。

坐标用数字输入框。用 `preview_mod_room` 取得地图底图，按 `list-map-fields` 返回的 `canvas` 和 `previewPosition` 绘制点位。图钉位置直接使用 `previewPosition.leftPercent` 和 `.topPercent`，把 `.inside` 的相反值填入 `data-map-outside`。点位标记保留 `data-map-x` 和 `data-map-y`，值为对应坐标字段名，供保存后刷新。底图范围外的点位在列表中标明「底图外」，保留原坐标和编辑控件。底图上只绘制范围内的点位。

目标和条件用下拉框。目标值用 `[房间键,分场索引]`，沿用房间当前分场时用 `[房间键,null]`。条件值用 `[键,状态]`，`0` 为存在，`1` 为不存在。目标选项有对应房间页时，加 `data-room-page`，值为该页相对文件名。目标链接加 `data-map-target`，值为该目标字段名。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对底图、CLI 计算的图钉位置、底图外标记、目标页链接和重开后的值。
