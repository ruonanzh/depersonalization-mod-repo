---
name: transfer-map-design
description: 制作或修改《人格解体》的传送地图时使用。调整不同剧情分支的地点位置、图标、显示条件和目的地。设置上下级地图、镜头和入口。
---

# 传送地图

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

设置上下级地图、镜头、入口和目的地。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 定位地点

已有房间路径时直接使用。只知道地图名称时，按 [mod-creator](../mod-creator/SKILL.md) 查找当前模组的地图。关键词搜索和房间列表返回的传送地图记录中，`table` 为 `Room`，`transferMap` 为 `true`。

用 `edit_mod_room` 读取房间。根据 `roomStructure.nodes` 中的节点层级和 `branchId` 找到玩家指定的分支，再按 `NodeName.InputText` 查找地点。

地点键末尾的数字不代表剧情幕数或分支编号。不要根据数字猜测地点。

同一分组里有多个目标时，在一次 `codemode` 调用中先找分组，再读分组的 `path`。从 `value.components` 查看父级变换，从子物件的 `components` 取地点和坐标。只输出相关字段。沿用另一个地点的图标时，复制完整的 `NodeReference`。

例如，核对「第二天下午」的警察局和展览馆。已知文件时直接使用路径。

`edit_mod_room`

```js
const room = { modDir: "your_mods/MapTrip", file: "GameModules/YUANHANGZHIGUO2/Room/KUOYONGXINGDETU.txt" }
const { roomStructure } = await tools.edit_mod_room(room)
const group = roomStructure.nodes.find(n => n.node.endsWith("第二天下午"))
const { value } = await tools.edit_mod_room({ ...room, branchId: group.branchId, path: group.path })
for (const [i, child] of value.children.entries()) {
  const parts = child.components
  const place = parts.find(c => ["警察局", "展览馆"].includes(c.NodeName?.InputText))
  if (!place) continue
  const path = [...group.path, "children", i, "components"]
  console.log(path, place.Key, parts.find(c => c.localPosition)?.localPosition, place.NodeReference)
}
```

### 示例：移动指定分支的地点

玩家要求把「梦境归来后」的警察局向上移动 1 个单位。

| 分组 | 分支编号 | 地点键 |
|---|---:|---|
| 第二天下午 | 1 | 警察局 |
| 第三幕 | 2 | 警察局2 |
| 梦境归来后 | 4 | 警察局3 |
| 第四幕 | 5 | 警察局4 |

选择「梦境归来后」分组下的警察局。读取该节点的组件，确认地点键为 `警察局3`。将 `Transform.localPosition.y` 从 `-1.87` 改为 `-0.87`。保留其他坐标和其他分支。

修改前用 `preview_mod_room` 查看目标分支。保存会覆盖同一分支的预览图。写入前把 `path` 指向的 PNG 另存到模组的 `.preview` 目录。每次对照用新文件名。写入时沿用同一 `branchId`。保存后直接查看 `edit_mod_room` 返回的预览图。缺图时再单独预览。成品小结并排展示原图和保存后的图。

`find_game_asset`、`edit_mod_room`、`preview_mod_room`、`bash`

```js
const result = await tools.find_game_asset({
  kind: "mod",
  keywords: ["适用性地图"]
})

const map = result.candidates.find(r =>
  r.table === "Room" &&
  r.module === "远航之国2" &&
  r.key === "适用性地图"
)

const room = {
  modDir: "your_mods/MapTrip",
  file: map.file
}
const { roomStructure } = await tools.edit_mod_room(room)
const nodes = roomStructure.nodes.filter(n => n.node.includes("警察局"))
console.log(nodes.map(n => [n.node, n.branchId]))
const target = nodes.find(n => n.node.endsWith("梦境归来后/警察局"))
const branch = { ...room, branchId: target.branchId }
const path = [...target.path, "components"]
const { value: parts } = await tools.edit_mod_room({ ...branch, path })
const place = parts.find(c => c.NodeName?.InputText === "警察局")
const i = parts.findIndex(c => c.localPosition)
if (place?.Key === "警察局3" && parts[i].localPosition.y === -1.87) {
  const before = await tools.preview_mod_room(branch)
  if (before.preview) image(before.preview)
  if (before.path) {
    const q = s => "'" + s.replaceAll("'", "'\\''") + "'"
    const copy = room.modDir + "/.preview/police-before-" + Date.now() + ".png"
    await tools.bash({ command: "cp -- " + q(before.path) + " " + q(copy) })
    console.log(copy)
  }
  const op = { op: "set", path: [...path, i, "localPosition", "y"], value: -0.87 }
  const saved = await tools.edit_mod_room({ ...branch, operations: [op] })
  console.log(saved.text)
  if (saved.preview) image(saved.preview)
}
```

## 查同类写法

用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/WUDOUZHIXIN/Room/LUNDUIDETU.txt","field":"__type","limit":2})` 查伦敦地图。用 `Room.value.__type` 确认房型。查第三幕镇医院时，用 `inspect_game_data({"action":"search","source":"mdjx","file":"GameModules/YUANHANGZHIGUO2/Room/KUOYONGXINGDETU.txt","field":"Key","value":"镇医院2"})`。

## 重点字段

用 `ParentKey` 和 `BindMapKey` 核对上下级地图。再看 `NextMapKey` 指向哪张地图。相对父物件的位置不能当全局坐标。

- `Room.value.ParentKey`　上级地图。
- `IsRoot`　根地图。
- `MapLevelData`　阶段说明。依次检查 `Checks`，显示第一条满足条件的 `Des`。改说明时只核对条件和文字。
- `Design`　节点。
- `Transform.localPosition`　地点相对父物件的位置。移动地点时修改这个字段。
- `NodeName`　地图上显示的地点名称。
- `Key`　地点的唯一标识。游戏用它匹配模块登记。
- `NodeReference`　地点图标。使用地点图标资源（1012）。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `ActionPowerTrigger`　行动点。设置地图上的行动预算。各个地点需要扣多少点，请在对应地点设置。
- `BindMapKey`　子地图。从这个地点展开另一张地图时，选择要打开的那张传送地图。要直接进场景，请设置目的房间。
- `NextMapKey`　下一张地图。前往的地图房间。
- `CameraPos`　镜头位置。调整镜头位置，数值以原文件的坐标为准。

查询地点位置时，以房间节点为准。`ModuleForm.txt` 中的 `TransferMap.List[].NodeList[].Pos` 是登记副本，可能与房间中的实际位置不同。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 地点图标 · 1012　`find_game_asset({"kind":"image","keywords":["avgMapPanel_nodeIcon_10"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

写入时使用目标节点的实际字段路径。对照前后两张图，核对地点名称、图标和位置。同一位置的多个地点合并显示，数字表示地点数量。预览不判断当前存档是否满足显示条件。

`preview_mod_room`

```js
preview_mod_room({"modDir":"your_mods/London","file":"GameModules/WUDOUZHIXIN/Room/LUNDUIDETU.txt","branchId":0})
```

修改已有传送地图时，用 `edit_mod_room` 编辑房间文件。工具按房间键和地点键，把改动同步到同一模块的 `ModuleForm.txt` 中已有的 `TransferMap.List` 登记。只改需要的字段，不要再手动改登记。登记有变化时，把 `ModuleForm.txt` 一起检查并列入交付。

核对登记时，按地点键查找。上下文通常用默认值，需要时再增加到 30 行以内。若坐标和图标较远，按命中行号用 `read` 局部读取，核对同一条登记。

`inspect_game_data`

```js
console.log(await tools.inspect_game_data({
  action: "search", source: "mod", file: "GameModules/YUANHANGZHIGUO2/ModuleForm.txt",
  field: "NodeKey", value: "警察局3", context: 4, limit: 1
}))
```

保留节点相对父物件的坐标。房间启用传送地图的开关留在房间。

涉及其他文件时，按改动选择[探索房](../room-design/SKILL.md)、[区域地图与大地图](../map-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)。

只检查改过的来回路线和目标。动消耗时再核对重复扣费规则。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
