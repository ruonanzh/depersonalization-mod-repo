---
name: battle-room-design
description: 制作或修改《人格解体》的战斗房时使用。改战场的镜头、背景、灯光与战场布置。
---

# 战斗房

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

改战场的镜头、背景、灯光与战场布置。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/JIAOCHENGMOZU/Room/JIAOCHENGMOZUTONGYONGCHANGJING.txt","field":"__type","limit":2})` 查 `Room.value.__type`，确认房型。

## 重点字段

战斗场地决定画面和站位。遇敌名单、战后去向在遭遇事件中。先看是否有分支镜头。

- `Room.value.CameraSize`　镜头范围。
- `SceneType`　场景类型。
- `Art` / `Light` / `Design`　本房间对象。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。

镜头偏移看 `CameraOffset`。若有 `BranchCameras`，先确认当前分支的取值。只调镜头时保留 `IsNoise` 和四人紧凑站位开关 `CompactFourRolePositions`。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 场景贴图 · 1021　`find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

只改战场自身。遭遇敌人和胜负结果留在触发战斗的房间。

涉及其他文件时，按改动选择[战斗遭遇](../battle-design/SKILL.md)、[场景模板](../scene-template-design/SKILL.md)。

换背景看目标分支和站位。只改镜头不检查敌人 AI。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。
