---
name: map-design
description: 制作区域地图，或编辑地图点位、显示条件、进入条件和目标房间时使用。
---

# 区域地图编辑页

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 编写地图房

在 `GameModules/<模块目录>/Room/<地图房文件>.txt` 新建或修改区域地图。用 `Room.value` 的 `MapRoomConfig` 配底图及画布，在 `Design.value` 中按 `MOD_Data_MapNode` 定位图钉。分别核对 `DisplayChecks`、`TriggerChecks`、`EnterRoomOpt` 和分场动作，并按 `module-design` 核对地图及目标房登记。默认底图的选图与替换按 [map-art-design](../map-art-design/SKILL.md) 处理。

区域地图使用 `MapRoomConfig` 和 `MOD_Data_MapNode`。传送地图使用 `TransferMapConfig` 和 `MOD_Data_TransferMapNode`。修改已有地图时，保留房间类型、节点类型和地图登记。不要为了使用区域地图编辑页而转换节点类型。

`TarUIPos` 是区域地图的自定义 UI 坐标。`Transform.localPosition` 是场景中的局部坐标。两者使用不同的坐标系。不要直接复制坐标值，也不要按固定比例换算。修改自定义 UI 坐标时，保留场景坐标和传送地图登记。

移动已有的传送地图节点时，按房间键和节点键核对 `ModuleForm.txt` 中的 `TransferMap.List[].NodeList[].Pos`。如果原有登记坐标与节点的 `Transform.localPosition` 一致，移动时同步修改对应的坐标分量。如果两者不同，先核对该工程的其他节点和登记方式。保留未启用的 `TarUIPos` 和 `UseCustomPoint` 原值。

**查例示范。** 例如调用 `inspect_game_data({"action":"samples","query":"MOWUGUIYIZHE"})`，从 `ModuleForm.txt` 同级读取 `Room/PULUOWEISIDENGCHENGOU.txt`，查 `MapBgTrigger`、`TarUIPos`、`DisplayChecks`、`TriggerChecks` 和 `EnterRoomOpt`。

**按需求找样例。** 用 `MapRoomConfig` 筛地图房。无条件点位看 `EnterRoomOpt`，按线索或记录解锁的点位查非空的 `DisplayChecks` 或 `TriggerChecks`，进入指定分场时查点位动作并到目标房核对分场。选有相同点位行为的记录。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作地图编辑页

交付新增或修改的地图房时，生成或更新对应的区域地图编辑页。

从成品总页进入独立区域地图页。用 `node tools/list-map-fields.mjs <地图房文件>` 读取底图、点位、显示条件、进入条件和目标。用当前底图叠加点位，逐项列出目标房间及分场，并链接到已有房间页。底图文件缺失时说明缺失的资源键。

清单给出的字段用 `field` 作控件名，预填 `value`，加 `data-field-binding`。编辑页可直接保存已有的自定义 UI 坐标、线索或记录的存在条件，以及普通目标房和单一的无条件分场切换。坐标控件标明「地图显示位置」。保存坐标时只修改 `TarUIPos`。新增条件或处理多分支动作时用「发送给 Agent」。显示条件和进入条件分别说明。

区域地图的房间名和点位名用 `node tools/list-text-room-fields.mjs <地图房文件>` 读取。按位置匹配，用 `field` 绑定，预填 `text` 并加 `data-field-binding`。「检查并保存」会同步本地化。

点位的补充说明从 `list-map-fields.mjs` 的 `description` 字段读取。预填返回的 `value`。保存说明时同步简体中文本地化，保留点位和导航。

在地图叠加图旁预览当前底图。生成或替换时保留原图、点位和跳转，等玩家确认后应用。

新选底图时，找主题、布局和画布比例相近的原版地图。从原版 `MapRoomConfig` 核对实际引用，再预览底图。

默认底图的目标用 `map/<模块目录>/<房间键>/DefaultMapBg`。按 [素材控件](../mod-page/SKILL.md#素材控件) 在可换图的预览下方添加「生成提示词」文本域。用目标填写 `data-asset-prompt-for`，用 `assetPrompt.<目标>` 填写 `name`。文本域不加 `data-field-binding`。换图后核对图钉和点击位置。

坐标用数字输入框。用 `preview_mod_room` 取得地图底图，按 `list-map-fields` 返回的 `canvas` 和 `previewPosition` 绘制点位。图钉位置直接使用 `previewPosition.leftPercent` 和 `.topPercent`，把 `.inside` 的相反值填入 `data-map-outside`。点位标记保留 `data-map-x` 和 `data-map-y`，值为对应坐标字段名，供保存后刷新。底图范围外的点位在列表中标明「底图外」，保留原坐标和编辑控件。底图上只绘制范围内的点位。

目标和条件用下拉框。目标值用 `[房间键,分场索引]`，沿用房间当前分场时用 `[房间键,null]`。条件值用 `[键,状态]`，`0` 为存在，`1` 为不存在。目标选项有对应房间页时，加 `data-room-page`，值为该页相对文件名。目标链接加 `data-map-target`，值为该目标字段名。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对底图、CLI 计算的图钉位置、底图外标记、目标页链接和重开后的值。
