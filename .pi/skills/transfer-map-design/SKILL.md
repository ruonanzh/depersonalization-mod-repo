---
name: transfer-map-design
description: 制作或修改《人格解体》的传送地图时使用。设置上下级地图、镜头、入口和目的地。
---

# 传送地图

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

设置上下级地图、镜头、入口和目的地。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"samples","query":"WUDOUZHIXIN"})`。从返回的本体模块目录读取 `Room/LUNDUIDETU.txt`，用 `Room.value.__type` 确认房型。

## 重点字段

用 `ParentKey` 和 `BindMapKey` 核对上下级地图。再看 `NextMapKey` 指向哪张地图。相对父物件的位置不能当全局坐标。

- `Room.value.ParentKey`　上级地图。
- `IsRoot`　根地图。
- `MapLevelData`　阶段说明。依次检查 `Checks`，显示第一条满足条件的 `Des`。改说明时只核对条件和文字。
- `Design`　节点。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `ActionPowerTrigger`　行动点。设置地图上的行动预算。各个地点需要扣多少点，请在对应地点设置。
- `BindMapKey`　子地图。从这个地点展开另一张地图时，选择要打开的那张传送地图。要直接进场景，请设置目的房间。
- `NextMapKey`　下一张地图。前往的地图房间。
- `CameraPos`　镜头位置。调整镜头位置，数值以原文件的坐标为准。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 地点图标 · 1012　`find_game_asset({"kind":"image","keywords":["avgMapPanel_nodeIcon_10"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

用 `preview_mod_room` 预览改动的分支。核对底图、地点名称、图标和位置。同一位置的多个地点合并显示，数字表示地点数量。预览不判断当前存档是否满足显示条件。

```js
preview_mod_room({"modDir":"your_mods/London","file":"GameModules/WUDOUZHIXIN/Room/LUNDUIDETU.txt","branchId":0})
```

修改已有传送地图时，用 `edit_mod_room` 编辑房间文件。工具按房间键和地点键，把改动同步到同一模块的 `ModuleForm.txt` 中已有的 `TransferMap.List` 登记。只改需要的字段，不要再手动改登记。登记有变化时，把 `ModuleForm.txt` 一起检查并列入交付。

保留节点相对父物件的坐标。房间启用传送地图的开关留在房间。

涉及其他文件时，按改动选择[探索房](../room-design/SKILL.md)、[区域地图与大地图](../map-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)。

只检查改过的来回路线和目标。动消耗时再核对重复扣费规则。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
