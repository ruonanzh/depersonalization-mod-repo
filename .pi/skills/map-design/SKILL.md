---
name: map-design
description: 制作或修改《人格解体》的区域地图时使用。调整地点位置、显示条件、选中事件、前往事件和目标房间。传送地图使用 `transfer-map-design`。
---

# 区域地图

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

新增地点或调整底图、点位和目标房间。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

**先确认地图类型。** 已有房间路径时直接使用。只知道地图名称时，按 [mod-creator](../mod-creator/SKILL.md) 查找当前模组的地图。

- 区域地图使用 `MapRoomConfig` 和 `MOD_Data_MapNode`。
- 搜索结果中 `transferMap` 为 `true`，或房间使用 `TransferMapConfig` 时，按 [传送地图](../transfer-map-design/SKILL.md) 处理。传送地图的地点组件是 `MOD_Data_TransferMapNode`。

修改已有地图时，保留房间类型、节点类型和地图登记。

## 修改已有地点

优先用 `edit_mod_room` 读写地图房间。用 `roomStructure.mapNodes` 中的 `inPreviewBranch` 和地点键定位。共用地点的 `branchId` 可以为空。`path` 指向地点组件。去掉最后一个下标就能读取同一物件的组件列表。地点的 `ref` 是组件编号，不能用作 `move` 的物件编号。

查父级变换时，按 `parent._ES3Ref` 的原值搜索当前文件。长编号保留引号。例如 `inspect_game_data({"action":"search","source":"mod","file":"GameModules/MOWUGUIYIZHE/Room/PULUOWEISIDENGCHENGOU.txt","field":"_ES3Ref","value":"7052420821697660083"})`。把 `Owner path` 数组传给 `edit_mod_room` 的 `path`，读取位置、旋转和缩放。

修改前用 `preview_mod_room` 查看目标分支。保存会覆盖同一分支的预览图。写入前把 `path` 指向的 PNG 另存到模组的 `.preview` 目录。每次对照用新文件名。写入时沿用同一 `branchId`。保存后直接查看 `edit_mod_room` 返回的预览图。缺图时再单独预览。成品小结并排展示原图和保存后的图。

### 示例　修改宿舍的位置、显示条件和前往事件

校园的宿舍向右移动 10 像素。取得「去往阿卡姆」线索后才显示。点击「前往」进入图书馆。这里沿用城区大桥的线索条件。宿舍未启用自定义坐标，父级没有旋转或缩放。图书馆的落脚点来自目标房间。

`find_game_asset`、`preview_mod_room`、`edit_mod_room`、`bash`

```js
const result = await tools.find_game_asset({
  kind: "mod",
  keywords: ["普罗维斯登校园"]
})

const map = result.candidates.find(r =>
  r.table === "Room" &&
  r.module === "万物归一者" &&
  r.key === "普罗维斯登校园"
)

const room = {
  modDir: "your_mods/示例",
  file: map.file,
  branchId: 0
}
const before = await tools.preview_mod_room(room)
if (before.preview) image(before.preview)
const { mapNodes } = before.roomStructure ?? (await tools.edit_mod_room(room)).roomStructure
const { path } = mapNodes.find(n => n.inPreviewBranch && n.key === "宿舍")
const partsPath = path.slice(0, -1)
const { value: parts } = await tools.edit_mod_room({ ...room, path: partsPath })
const place = parts[path.at(-1)]
const t = parts.findIndex(c => c.localPosition)
const g = place.OptionsDatas.findIndex(c => c.EType === 3)
const i = place.OptionsDatas[g].Options.findIndex(o =>
  o.__type?.split(",")[0] === "GamePlayEvent.Transfer.EnterRoomOption")
const go = [...path, "OptionsDatas", g, "Options", i]
const clue = { __type: "ClueCheck,Assembly-CSharp", ClueKey: "去往阿卡姆", Type: 0, _key: null }
if (before.path) {
  const q = s => "'" + s.replaceAll("'", "'\\''") + "'"
  const copy = room.modDir + "/.preview/campus-before-" + Date.now() + ".png"
  await tools.bash({ command: "cp -- " + q(before.path) + " " + q(copy) })
  console.log(copy)
}
const saved = await tools.edit_mod_room({ ...room, operations: [
  { op: "set", path: [...partsPath, t, "localPosition", "x"], value: parts[t].localPosition.x + 0.1 },
  { op: "set", path: [...path, "DisplayChecks"], value: [...place.DisplayChecks, clue] },
  { op: "set", path: [...go, "RoomKey"], value: "图书馆" },
  { op: "set", path: [...go, "Target_Node", "TargetNodeKey"], value: "图书馆出生点" }
] })
console.log(saved.text)
if (saved.preview) image(saved.preview)
```

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/MOWUGUIYIZHE/Room/PULUOWEISIDENGCHENGOU.txt","field":"MapBgTrigger"})` 查城区底图。查地点时，按需搜索 `TarUIPos`、`DisplayChecks`、`TriggerChecks` 和 `EnterRoomOpt`。

## 重点字段

显示条件、进入条件和实际跳转分开看。区分底图变换和地点自定义坐标。

- `Room.value.MapBgTrigger`　底图配置。
- `Design`　节点。
- `BgRootLocalPos` / `BgRootLocalScale`　背景变换。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `NodeName`　地点名称。地图上显示的名字。
- 关闭 `UseCustomPoint` 时，移动地点的 `Transform.localPosition`，保留父级变换。开启时只改 `TarUIPos`。地图中心为原点，向右、向上为正，场景 1 单位对应地图 100 像素。切换时按实际位置换算。不要改传送地图登记。
- `EnterRoomOpt` 是独立的进入动作。它的 `RoomKey` 为空时，前往事件仍可以跳转。
- 在 `EType=3` 的目标分支中查找 `GamePlayEvent.Transfer.EnterRoomOption`。动作可以嵌在其他步骤中。只改目标动作的 `RoomKey` 和 `Target_Node.TargetNodeKey`。到目标房间核对落脚点。保留地图自身的 `Room.value.RoomKey`。
- `DisplayChecks` 决定地点是否显示。不要只靠 `TriggerChecks` 阻止进入。逐组核对 `OptionsDatas` 的 `Checks`。手动选中时查看 `EType=1`，前往时查看 `EType=3`。自动选中不执行选中事件。前往时还要核对独立的 `EnterRoomOpt`。`NextMapKey` 只关联地图提示。

区域地图先按顺序查 `MapBgTrigger.TriggerDatas`。使用第一个条件满足且有 `RoomCoverRes` 的分支。没有命中时用 `MapBgTrigger.DefaultMapBg`。`MapBgRes` 属于另一条地图加载路径。换图后核对生效分支和地点位置。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 地图底图 · 1020　`find_game_asset({"kind":"image","keywords":["mapPanel_map_1"]})`

## 写入与检查

先辨认当前底图配置。通过 `Room` 修改地图，不新增独立 `BigMap` 表入口。

涉及其他文件时，按改动选择[传送地图](../transfer-map-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)。

移动图钉时，核对默认底图、地点和重叠位置。预览不判断存档条件。修改条件或前往事件后，回读改动的字段。核对显示条件、目标房间和落脚点。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写地图房

在 `GameModules/<模块目录>/Room/<地图房文件>.txt` 新建或修改区域地图。用 `Room.value` 的 `MapRoomConfig` 配底图及画布，在 `Design.value` 中按 `MOD_Data_MapNode` 定位图钉。分别核对 `DisplayChecks`、`TriggerChecks`、`EnterRoomOpt` 和分场动作，并按 `module-design` 核对地图及目标房登记。默认底图的选图与替换按 [map-art-design](../map-art-design/SKILL.md) 处理。

移动传送地图地点时，按 [传送地图](../transfer-map-design/SKILL.md) 修改房间里的地点。保留未启用的 `TarUIPos` 和 `UseCustomPoint` 原值。

**按需求找样例。** 用 `MapRoomConfig` 筛地图房。无条件点位也要查看前往事件和独立的 `EnterRoomOpt`，按线索或记录解锁的点位查非空的 `DisplayChecks` 或 `TriggerChecks`，进入指定分场时查点位动作并到目标房核对分场。选有相同点位行为的记录。
