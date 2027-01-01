---
name: map-design
description: 制作区域地图，或编辑地图点位、显示条件、进入条件和目标房间时使用。
---

# 区域地图

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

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
- 关闭 `UseCustomPoint` 时，移动地点的 `Transform.localPosition`，保留父级变换。开启时只改 `TarUIPos`。地图中心为原点，向右、向上为正，场景 1 单位对应地图 100 像素。切换时按实际位置换算。不要改传送地图登记。
- `EnterRoomOpt`　进入房间。设置目的地。
- `TargetNodeKey`　落脚点。填写目的房间中的位置名称。更换房间后请一起修改这里。
- `DisplayChecks` 决定地点是否显示。不要只靠 `TriggerChecks` 阻止进入。逐组核对 `OptionsDatas` 的 `Checks`。手动选中时查看 `EType=1`，前往时查看 `EType=3`。自动选中不执行选中事件。前往时还要核对独立的 `EnterRoomOpt`。`NextMapKey` 只关联地图提示。

区域地图先按顺序查 `MapBgTrigger.TriggerDatas`。使用第一个条件满足且有 `RoomCoverRes` 的分支。没有命中时用 `MapBgTrigger.DefaultMapBg`。`MapBgRes` 属于另一条地图加载路径。换图后核对生效分支和地点位置。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 地图底图 · 1020　`find_game_asset({"kind":"image","keywords":["mapPanel_map_1"]})`

## 写入与检查

先辨认当前底图配置。通过 `Room` 修改地图，不新增独立 `BigMap` 表入口。

涉及其他文件时，按改动选择[传送地图](../transfer-map-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)。

移动图钉只看位置。改目标才看配对动作与落脚点。用 `preview_mod_room` 核对同一分支的默认底图、地点和重叠位置。预览不判断存档条件。

`preview_mod_room({"modDir":"your_mods/示例","file":"GameModules/MOWUGUIYIZHE/Room/PULUOWEISIDENGCHENGOU.txt","branchId":0})`

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写地图房

在 `GameModules/<模块目录>/Room/<地图房文件>.txt` 新建或修改区域地图。用 `Room.value` 的 `MapRoomConfig` 配底图及画布，在 `Design.value` 中按 `MOD_Data_MapNode` 定位图钉。分别核对 `DisplayChecks`、`TriggerChecks`、`EnterRoomOpt` 和分场动作，并按 `module-design` 核对地图及目标房登记。默认底图的选图与替换按 [map-art-design](../map-art-design/SKILL.md) 处理。

区域地图使用 `MapRoomConfig` 和 `MOD_Data_MapNode`。传送地图使用 `TransferMapConfig` 和 `MOD_Data_TransferMapNode`。修改已有地图时，保留房间类型、节点类型和地图登记。

移动传送地图地点时，按 [传送地图](../transfer-map-design/SKILL.md) 修改房间里的地点。保留未启用的 `TarUIPos` 和 `UseCustomPoint` 原值。

**按需求找样例。** 用 `MapRoomConfig` 筛地图房。无条件点位看 `EnterRoomOpt`，按线索或记录解锁的点位查非空的 `DisplayChecks` 或 `TriggerChecks`，进入指定分场时查点位动作并到目标房核对分场。选有相同点位行为的记录。
