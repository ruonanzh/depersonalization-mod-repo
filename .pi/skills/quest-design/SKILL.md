---
name: quest-design
description: 制作任务链或线索，查看任务推进路线，或在模组总页打开任务与线索编辑页时使用。
---

# 任务与线索编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写任务和线索

在 `GameModules/<模块目录>/ModuleForm.txt` 的 `ModuleRecord.value` 新增或修改任务链、节点、引导和章节线索。按 `ChainKey`、`NodeKey` 和线索键定位。核对各 `Room/*.txt` 中的接取、推进、奖励或线索动作。改本地触发条件时，按所属房间 SKILL 处理。保留共享模块文件中的商店和结局。

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"HEISEJIA"})`，在返回的卡森德拉的黑色嘉年华 `ModuleForm.txt` 查 `TaskChainConfigs`。从同级读取 `Room/BENZHAIDIWAIJING.txt`，沿 `SaveTaskChainOption` 的 `taskList` 对照 `ChainKey` 和 `NodeKey`。

**按需求找样例。** 按接取、跨房推进、完成或线索判断选择参考。跨房任务先在表单找多节点任务链与 `TargetNodeKeys`，再用 `ChainKey` 追到不同房间的实际更新动作。只做线索时查 `ChaptClueConfigs` 和同一线索键的发放或判断。需要引导时再查 `GuideRooms`。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作任务与线索编辑页

交付新增或修改的任务链、节点或线索时，生成或更新任务与线索编辑页。

从成品总页进入独立任务与线索页。用 `node tools/list-quest-fields.mjs <ModuleForm.txt> [任务链键]` 读取任务链、节点、线索及房间触发位置。用流程图展示接取、推进和完成，区分配置中的后续节点与房间动作实际选择的后续节点。给触发房间提供相对链接。

用清单中的 `field` 作控件名，预填 `text`，加 `data-field-binding`。任务链标题、节点标题和说明、线索标题和说明可直接保存并同步简体中文本地化。流程图里重复显示可编辑标题时，给标题加 `data-quest-label`，值为对应的 `field`。任务链键、节点键和线索键作为定位依据；修改任务路线、条件或奖励时用「发送给 Agent」。

节点下的每条引导提示也可直接保存。用清单返回的 `field` 对应原记录。保留提示的显示条件和跳转。

线索分类名按清单返回的 `field` 绑定。保存时同步简体中文本地化，保留分类键和关联线索。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对流程图、实际动作选中的下一节点和触发房间链接。用一项引导文本验保存及重开。
