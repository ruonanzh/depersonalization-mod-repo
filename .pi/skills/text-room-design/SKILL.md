---
name: text-room-design
description: 制作以按钮和文字推进的房间，或编辑文字房里的按钮、对白和旁白时使用。
---

# 文字房

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

修改文字选项、旁白、对白和条件背景。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/SHUOYUEHEIDA/Room/CANGCHUOU.txt","field":"DefaultRoomCover"})` 查《朔月黑塔》的默认背景。核对 `TextRoomConfig`、`Localization_ButtonName` 和 `EnterRoomOption`。

## 重点字段

区分普通文本、脚本生成台词、按钮和执行动作。不要把展示用的行列表写回 ES3。

- `Room.value.ResTrigger`　背景。
- `Design`　事件树。
- `Content` / `List` / `OptLines`　文本和选项的相关表示。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `DefaultRoomCover`　房间背景。未触发其他画面时显示的背景。
- `TriggerDatas`　条件画面。满足对应条件时，房间会切换背景。

对白指定了 `TargetNpcKey` 时，从当前房间找对应的 NPC。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 文字房背景 · 1013　`find_game_asset({"kind":"image","keywords":["cg_syht_scene_cangchuqu"]})`
- 地点图标 · 1012　`find_game_asset({"kind":"image","keywords":["avgMapPanel_nodeIcon_10"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`

## 写入与检查

改背景时，先按顺序查 `ResTrigger.TriggerDatas` 的条件和 `RoomCoverRes`。没有取到图片时，再查 `DefaultRoomCover`。改后核对目标分支。

只修改目标事件。脚本生成的内容先查来源，保持选项与动作对应。

涉及其他文件时，按改动选择[任务与线索](../quest-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)、[战斗遭遇](../battle-design/SKILL.md)、[说话人](../speaker-design/SKILL.md)。

改一句话只回读该句和翻译。动选项时再核对条件、顺序和对应去向。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写文字房

在 `GameModules/<模块目录>/Room/<房间文件>.txt` 新建或修改文字房。核对 `Room.value` 的 `TextRoomConfig`，在 `Design.value` 下按实际组件写分场、按钮、条件、对白和跳转。由文本命令生成的对白和旁白同步核对 `Content`、`List` 和游戏执行的 `OptLines`。新增房间时按 `module-design` 登记。

选择文字房背景时，按 [text-room-art-design](../text-room-art-design/SKILL.md) 查游戏原版。从同类文字房的 `ResTrigger.DefaultRoomCover` 追到资源键和预览，再填写目标房间的 `DefaultRoomCover`。

**按需求找样例。** 先用 `TextRoomConfig` 筛文字房。普通按钮、对白或旁白按 `Localization_ButtonName`、`Dialogs` 查；有检定时追条件或检定动作的成功和失败分支；改文字命令时找同一条动作同时含 `Content`、`List` 和 `OptLines` 的例子。需要跨房时再追 `EnterRoomOption` 的目标房和进入分场。

### 交互次数与房间通行

配置 `TouchTriggerConfig` 时，根据交互用途确定触发次数。省略 `IsDouble` 时默认为单次触发。

| 交互用途 | IsDouble |
|---|---|
| 打开地图、往返房间、离开场景 | `true` |
| 反复查阅资料、查看环境 | 按剧情需求决定 |
| 接受一次性任务、领取奖励 | `false` |
| 不可逆剧情选择、结局 | `false` |

**错误示例**。打开地图的按钮没有配置 `IsDouble`，玩家打开地图后返回原房间，按钮消失，无法再次出发。

**正确示例**。打开地图配置 `IsDouble: true`，接受任务使用独立的一次性交互。

验收时覆盖正常推进、提前探索、返回原房间、重复交互。确认玩家改变操作顺序后仍能完成剧情。
