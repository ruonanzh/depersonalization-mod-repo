---
name: quest-design
description: 制作任务链或线索，查看任务推进路线时使用。
---

# 任务与线索

创建任务链、推进节点、奖励和章节线索。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/ModuleForm.txt`
- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/KASENDELADEHEISEJIANIANHUA/ModuleForm.txt","field":"TaskChainConfigs"})` 查《卡森德拉的黑色嘉年华》的任务链。查同级 `Room/BENZHAIDIWAIJING.txt` 时，沿 `SaveTaskChainOption` 的 `taskList` 对照 `ChainKey` 和 `NodeKey`。

## 重点字段

任务定义在模块记录，推进动作在房间。关联节点不是已经触发的证据。

- `ModuleRecord.value.TaskChainConfigs`　任务定义。
- `ChainKey` / `NodeKey`　定位键。
- 房间动作　接取或推进。
- `ChaptClueConfigs`　线索。保留已有线索。
- `ChaptRecordConfigs`　剧情记录。保留已有记录。

在任务链的 `Nodes` 中按节点键查找目标。不要把数组下标写成节点键。

## 写入与检查

先改任务定义，再按需修改触发事件。只改提示文字不改任务进度。

涉及其他文件时，按改动选择[模块入口与结局](../module-design/SKILL.md)、[探索房](../room-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

改进度核对接取、推进和目标节点。只改提示时看本地化和显示。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写任务和线索

在 `GameModules/<模块目录>/ModuleForm.txt` 的 `ModuleRecord.value` 新增或修改任务链、节点、引导和章节线索。按 `ChainKey`、`NodeKey` 和线索键定位。核对各 `Room/*.txt` 中的接取、推进、奖励或线索动作。改本地触发条件时，按所属房间 SKILL 处理。保留共享模块文件中的商店和结局。

**按需求找样例。** 按接取、跨房推进、完成或线索判断选择参考。跨房任务先在表单找多节点任务链与 `TargetNodeKeys`，再用 `ChainKey` 追到不同房间的实际更新动作。只做线索时查 `ChaptClueConfigs` 和同一线索键的发放或判断。需要引导时再查 `GuideRooms`。
