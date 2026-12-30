---
name: room-design
description: 修改探索房的事件、互动条件、对话或任务推进时使用。新建探索房间、更换场景、摆放可互动物件或修改房间灯光时也使用。
---

# 布置探索房间

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

## 修改事件

剧情流程给出房间文件和事件位置时，按消息中的路径和下标定位。`Design` 与 `Room` 同级。互动名称先看 `Config.Localization_ButtonName.InputText`，为空时看 `TipTitle`。对照玩家要求核对目标。已有数据能确定改法时，跳过查例和代码查询。否则按 [mod-creator](../mod-creator/SKILL.md) 的「先用已有实例」处理。

在 `codemode` 中保留完整列表。按下标提取条件、步骤类型和相关键。不要截取整段数据的开头，长对白可能挡住后面的步骤。目标明确时，在同一次调用中修改并回读一次。分轮处理时，写入前重新读取最新列表。目标不符时停止写入，按摘要重新定位。

**删除一个条件。** 取消「看过告示」的要求。保留其他条件和所需物品。

`edit_mod_room`

```js
const room = { modDir: "your_mods/Harbor", file: "GameModules/Harbor/Room/Dock.txt" }
const path = ["Design","value","children",0,"children",2,"components",1,"EventData","Tags","Tags",0,"Config"]
const { value } = await tools.edit_mod_room({ ...room, path })
const checks = value.TagChecks
const summary = c => c.TagChecks.map((x,i) => [i, x.__type, x.CustomWorldKey || x.WorldKey, x.State])
console.log(value.Localization_ButtonName?.InputText, summary(value), value.NeedItems?.Ids)
if (checks[0]?.CustomWorldKey === "看过告示") {
  checks.splice(0, 1)
  const op = { op: "set", path: [...path,"TagChecks"], value: checks }
  const saved = await tools.edit_mod_room({ ...room, operations: [op] })
  console.log(saved.text)
  if (saved.text.startsWith("PASS")) {
    const { value: after } = await tools.edit_mod_room({ ...room, path })
    console.log(summary(after), after.NeedItems?.Ids)
  }
}
```

**删除一个步骤。** 取消对白后的任务推进。保留对白。若同一步还更新其他任务，只删 `taskList` 中的目标项。

`edit_mod_room`

```js
const room = { modDir: "your_mods/Harbor", file: "GameModules/Harbor/Room/Dock.txt" }
const path = ["Design","value","children",0,"children",4,"components",1,"EventData","Tags","Tags",1,"Config"]
const { value } = await tools.edit_mod_room({ ...room, path })
const steps = value.Opts
const summary = list => list.map((x,i) => [i, x.__type, x.taskList?.map(t => t.SubTaskDataNodeKey)])
console.log(value.Localization_ButtonName?.InputText, summary(steps))
const tasks = steps[1]?.taskList
if (tasks?.length === 1 && tasks[0].SubTaskDataNodeKey === "港口来信——离港") {
  steps.splice(1, 1)
  const op = { op: "set", path: [...path,"Opts"], value: steps }
  const saved = await tools.edit_mod_room({ ...room, operations: [op] })
  console.log(saved.text)
  if (saved.text.startsWith("PASS")) {
    const { value: after } = await tools.edit_mod_room({ ...room, path })
    console.log(summary(after.Opts))
  }
}
```

用这次回读核对改动和保留项。玩家要求其他地点仍能推进时，按任务节点键查找并核对对应分支。

**先定位当前模组的房间。** 已知准确路径时直接使用。否则先用 `find_game_asset`。不要用 Bash 提前、并行或重复遍历目录来找房间。

- 玩家只说「去掉地图的灯光」，没有指定房间时，用 `find_game_asset({"kind":"room","source":"mod"})` 列出当前模组的所有房间。
- 玩家说了房间名时，用 `find_game_asset({"kind":"mod","keywords":["博物馆"]})` 搜索。选择 `table` 为 `Room` 的记录，核对所属模块。
- 只有一个房间时直接使用。有多个房间时，按对话确定目标。无法确定时再问玩家。把返回的 `file` 直接传给 `preview_mod_room` 或 `edit_mod_room`。

定位当前分支的 NPC、门、互动和场景引用。修改现有房间时也进入这里。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

```js
preview_mod_room({"modDir":"your_mods/MuseumTrip","file":"GameModules/YUANHANGZHIGUO2/Room/BOWUGUAN.txt","branchId":0})
edit_mod_room({"modDir":"your_mods/MuseumTrip","file":"GameModules/YUANHANGZHIGUO2/Room/BOWUGUAN.txt","path":["Room","value","ArtBranchConfig"]})
```

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 先读[《旧裁缝铺》的三个原生示例](../../../reference/old_tailor_shop/room-interaction-examples.md)。例如调用 `inspect_game_data({"action":"samples","query":"JIAOCHENGMOZU"})`，从返回的 `ModuleForm.txt` 同级读取 `Room/JIAOSEHUDONG.txt`。在 `Design` 中找 `DialogOption` 和相邻的触发组件。

给已有 NPC 增加对话选项时，先查 `BindNpc` 指向该人物的互动节点。参照旧裁缝铺 `TalkToOldLady` 的多项互动，在 `EventData.Tags.Tags` 追加一项。沿用当前房间的说话人和对白动作，保留原有选项。核对新选项的条件，不要照搬示例的任务条件。按动作类型查例，不要用玩家新写的台词搜索原版。

## 重点字段

先定位分支和真正持有对象的文件。人物定义、房间实例和外观覆盖有三个入口。移动人物时不跟着移动附近未绑定的互动。

- `Room.value.ArtBranchConfig`　找到生效分支和模板。
- `Design`　实例与互动。
- `Art` / `Light` / `PathFind`　房间自有对象。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `IsActiveTransferMap`　允许从这里快速旅行。先在模组总览开启快速旅行。勾选后，玩家默认可以从这里用地图离开。取消勾选后，通常要走门或出口。剧情可以改变这项设置。

调整灯光前后，用 `preview_mod_room` 预览同一分支。核对 `lightCounts` 中房间（`room`）和场景模板（`sceneTemplate`）各自生效的全局光（`global`）和局部灯（`local`）。玩家要求去掉全部光斑时，两处的局部灯都要检查。修改共用模板前，先查哪些房间也使用它。若会影响其他房间，先向玩家说明并确认范围。仍有局部灯时，说明来源和保留原因。模板无法读取时，说明未核实。不要说只剩全局光。

按 `BranchId` 查 `BranchSceneKey`。改灯先用 `preview_mod_room` 看当前分支。灯属于模板时，按场景模板技能核对共用范围和自动切换列表。改后再看同一分支。

`RoleConfigId` 指向人物。实例优先用 `ModelRes.Key`。键为空时，查 `OverrideModelName`。两者都为空时，再查人物的默认外观。改出口时对照 `SelfKey` 和 `TargetKey`。再查 `IsBornNode` 与 `NodeName`。改互动时核对 `OriginDir`、`Distance` 和实际站位。连续触发时再看 `IsContinued` 与 `TriggerInterval`。改默认战场时，按[战斗遭遇](../battle-design/SKILL.md)核对战场覆盖条件。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 房间中的物件　`find_game_asset({"kind":"room","keywords":["flower_shelf_1"]})`
- 场景贴图 · 1021　`find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`
- 环境音效 · 2　`find_game_asset({"kind":"sound","keywords":["Wood_Boards_Walk"]})`

## 写入与检查

改位置只动房间实例。调整快速旅行时，核对模块的 `IsTransferMapOn` 和房间的 `IsActiveTransferMap`。改角色定义转人物，改共享灯光转场景模板。

涉及其他文件时，按改动选择[场景模板](../scene-template-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)、[战斗遭遇](../battle-design/SKILL.md)、[区域地图与大地图](../map-design/SKILL.md)、[传送地图](../transfer-map-design/SKILL.md)。

改位置只看目标实例和绑定互动。改门才核对目的房及出口。试走和禁行效果留给试玩。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 1. 确定玩家动线

按玩家原话走一遍：从哪里进入，要看见谁或什么，走到哪里做什么，会得到什么结果。只在调查后获得的物品记在互动结果里。

## 2. 选房并复制

用 `find_game_asset` 查找探索房间。先传 `kind="room"` 和 `keywords` 搜索候选，再只传 `kind="room"` 和返回的 `roomId` 查看房间详情和可用预览。按 `roomStructure` 在 `roomRecords` 中定位物件和组件。能指出目标放在哪里、玩家怎样走到，就用 `copy_room_to_mod` 复制这间房。用 `find_game_asset` 查找符合场景和用途的原版物件。独立静态贴图按 [room-art-design](../room-art-design/SKILL.md) 处理。

**背景音乐和音效。** 用 `find_game_asset({"kind":"music","keywords":["battle_lvl3"]})` 查战斗音乐，用 `find_game_asset({"kind":"sound","keywords":["Wood_Boards_Walk"]})` 查木地板脚步声。背景音乐用 `ReferenceType=1`，音效用 `ReferenceType=2`。修改背景音乐前检查 `AudioRes`，非空路径优先加载。分别核对探索和战斗的音频配置。

## 3. 先布置，再看图

按 [character-design](../character-design/SKILL.md) 选 NPC，看过模型预览再放进房间。用 `edit_mod_room` 摆放人物和玩家能认出的物件，出生点设在入口内侧，互动点旁留出站位。

每批保存后看返回的标框预览，核对对象和位置，移动时核对起点和终点。换摆设但保留玩法时，把新摆设对准原互动点；取消玩法时一并处理互动点。有引用时先查引用方。

## 4. 编写房间

在全景里能认出目标后，再接对白、道具、条件和结局。背包物品按 [item-design](../item-design/SKILL.md) 制作。《废弃仓库》可参考交谈、战斗和离场的做法。核对首次和重复互动的结果，涉及结局时按 [mod-creator 的结局验收](../mod-creator/SKILL.md#验收结局) 检查。

在 `GameModules/<模块目录>/Room/<房间文件>.txt` 新建或修改这一间探索房。`Room.value` 内的 `ExploreRoomConfig` 定义房间配置，`Design.value` 存放房间对象及其组件。在对象的 `EventData` 中写互动、对白、条件和动作。只改本房使用的布景时，先核对 `Game/SceneTemplate/<模板>.txt` 的使用范围。新增房间时，按 `module-design` 在关联 `ModuleForm.txt` 登记，再核对首房、入口和出口。

**按需求找样例。** 先用 `ExploreRoomConfig` 筛探索房。做交谈时找 `DialogOption`，做接战时找 `EnterFightOption`，做出入口时找 `EnterRoomOption`。同时读动作所在互动的触发条件及后续分支。需要整间无战斗的房间时，核对房间和要复用的互动分支里是否有接战动作。原版教程里 `JIAOSEHUDONG.txt` 有对白且无接战动作，`ZHANDOU.txt` 有接战动作。

## 5. 验收并展示

用最终无框全景按玩家动线核对人物、物件和出口。预览已过时或缺失时，用 `preview_mod_room` 重新出图。用工具返回的图片链接给玩家展示无框全景。试玩时检查每个目标能否走到、点中并触发预期结果。
