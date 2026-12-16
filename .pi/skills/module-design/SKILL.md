---
name: module-design
description: 查看模块入口、阶段和结局，或修改模块标题、简介、封面、结局显示标题和结算正文时使用。
---

# 模块与结局编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写模块和结局

在 `GameModules/<模块目录>/ModuleForm.txt` 新建或修改模块。`Module.value` 写作品资料、阶段和房间登记，`ModuleRecord.value.EndingConfig` 写显式结局。回读 `Room/*.txt` 中实际执行的结算动作。遇到沿用旧式结局的工程时，先核对原识别键和正文，再按现有结局保存规则调整登记及动作。保留任务和商店记录。

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"GUIJIANMIZONG"})`，读取《诡舰迷踪》的 `ModuleForm.txt` 中的 `Stages`、`IsBornRoom` 和 `EndingConfig`。对照同级 `Room/CHUANSUOJICANGNEI.txt` 的 `ModuleClearOption`。《旧裁缝铺》可对照旧式结局。

**按需求找样例。** 首房或阶段变更按相同的 `Stages`、`Rooms`、`IsBornRoom` 和 `ActiveBranchId` 查。多结局先找有多条 `EndingConfig` 的模块，再追各房间 `ModuleClearOption` 的分支和结局键。已有工程用实际结算动作判断结局写法。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作模块与结局编辑页

交付新增或修改的模块或结局时，生成或更新模块与结局编辑页。

从成品总页进入独立模块与结局页。用 `node tools/list-module-fields.mjs <ModuleForm.txt> [--game <StreamingAssets>] [候选封面键...]` 读取文本、封面，以及首房、阶段、进入分场和结算所在房间。用相对链接打开对应房间页和返回总页。

封面读取 `Module.value.IntroduceConfig.ModuleCoverReference`。成品总页页首和模块页都内嵌 `cover.current.previewFile` 对应的当前图。模块页有 `cover.field` 时，用它绑定封面下拉框，预选 `cover.key`，从 `cover.options` 取已核实的选择。查原版封面时，例如调用 `inspect_game_data({"action":"resources","query":"icon_module_","limit":10})`，将候选键传给字段清单，再比较返回的预览。按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 在模块页保存封面。总页保留生成时的预览。未设封面时显示「未配置」。新建模块且玩家未指定封面时，用 `manage_mod_assets` 的 `default-cover`。重开模块页核对新图和工程中的资源键。更新总页时，按工程记录刷新封面。

按 `field` 绑定控件。把该值用作控件名，预填返回的 `text`，加 `data-field-binding`。用「检查并保存」写回原文与简体中文本地化。把每段结算正文放在单独的文本域。流程图重复显示可编辑标题时，给标题加 `data-module-label`，值为对应的 `field`。

模组规则说明、游戏内作者署名和开场事件里的显示文字，按 [text-room-design](../text-room-design/SKILL.md) 的事件文字保存方法读取本模块的 `ModuleForm.txt`。

保留模块键、结局键和结算动作。旧式结局首次修改时以原识别键登记结局，并保留结算正文与动作。结构、结局键和结算触发的修改通过「发送给 Agent」。

生成模组封面或用玩家成品图替换时，按 [module-art-design](../module-art-design/SKILL.md) 处理。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对首房、结局标题、正文和结算房入口。重开后核对显示值和原结局键。
