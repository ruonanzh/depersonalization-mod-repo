---
name: text-room-design
description: 制作以按钮和文字推进的房间，或编辑文字房里的按钮、对白和旁白时使用。
---

# 文字房编辑页

修改文字选项、旁白、对白和条件背景。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 调用 `inspect_game_data({"action":"samples","query":"SHUOYUEHEIDA"})`，从《朔月黑塔》的 `ModuleForm.txt` 同级打开 `Room/CANGCHUOU.txt`，查 `TextRoomConfig`、`DefaultRoomCover`、`Localization_ButtonName` 和 `EnterRoomOption`。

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

只修改目标事件。脚本生成的内容先查来源，保持选项与动作对应。

涉及其他文件时，按改动选择[任务与线索](../quest-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)、[战斗遭遇](../battle-design/SKILL.md)、[说话人](../speaker-design/SKILL.md)。

改一句话只回读该句和翻译。动选项时再核对条件、顺序和对应去向。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

## 编写文字房

在 `GameModules/<模块目录>/Room/<房间文件>.txt` 新建或修改文字房。核对 `Room.value` 的 `TextRoomConfig`，在 `Design.value` 下按实际组件写分场、按钮、条件、对白和跳转。由文本命令生成的对白和旁白同步核对 `Content`、`List` 和游戏执行的 `OptLines`。新增房间时按 `module-design` 登记。

选择文字房背景时，按 [text-room-art-design](../text-room-art-design/SKILL.md) 查游戏原版。从同类文字房的 `ResTrigger.DefaultRoomCover` 追到资源键和预览，再填写目标房间的 `DefaultRoomCover`。

**按需求找样例。** 先用 `TextRoomConfig` 筛文字房。普通按钮、对白或旁白按 `Localization_ButtonName`、`Dialogs` 查；有检定时追条件或检定动作的成功和失败分支；改文字命令时找同一条动作同时含 `Content`、`List` 和 `OptLines` 的例子。需要跨房时再追 `EnterRoomOption` 的目标房和进入分场。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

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

## 制作文字房编辑页

交付新增或修改的文字房时，生成或更新对应的独立文字房编辑页。

制作文字房时，从成品总页链接到同目录的独立房间页，并提供返回总页的链接。按分场和分支显示按钮、对白和旁白。

用 `preview_mod_room` 取得文字房背景，将当前默认背景标为 `data-room-preview="text-room-background"`。人物模型单独展示。背景无法读取时说明原因。按条件切换的背景随对应条件展示。

按 [素材生成控件](../mod-page/SKILL.md#素材控件) 在可换的文字房背景下方手写「生成提示词」文本域。默认背景用 `text-room/<模块目录>/<房间键>/DefaultRoomCover`，条件背景用 `text-room/<模块目录>/<房间键>/TriggerDatas/<下标>/RoomCoverRes`。下标从零开始，保留原数组位置，跳过空项时不重排。`data-asset-prompt-for` 填目标，`name` 用 `assetPrompt.<目标>`，不加 `data-field-binding`。绘制、预览和换图按 [text-room-art-design](../text-room-art-design/SKILL.md) 处理。

用 `node tools/list-text-room-fields.mjs <房间文件>` 取得可保存字段。按清单里的 `location` 匹配记录并分组。把 `IsBornNode` 为真的节点对应的 `NodeName` 放在「开场」，标为「出生点名称」。NPC 实例称呼随对应角色展示。空白的可选提示可放在折叠区。

把清单中的完整 `field` 用作控件 `name`，预填 `text`，加 `data-field-binding`。找不到匹配行时，用普通文字展示已知原文。交付前双向核对。每个绑定控件有非空的清单字段作为 `name`，清单中本页负责的可编辑字段都有控件。玩家在字段旁点「检查并保存」，同步工程和简体中文本地化。

生成的对白和旁白用 `node tools/list-text-room-fields.mjs <房间文件> --game <StreamingAssets>` 读取。只为清单列出的正文提供「检查并保存」，同步 `Content`、`List`、`OptLines` 和简体中文本地化。修改命令本身、检定条件、跳转或清单未列出的生成文字时用「发送给 Agent」。

场景展示、黑屏字幕和特殊提示等事件文字用 `node tools/list-event-text-fields.mjs <记录文件>` 读取。用清单中的 `field` 绑定，预填 `text`，加 `data-field-binding`。用「检查并保存」同步工程和简体中文本地化。清单未列出的文本经「发送给 Agent」处理。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对分支条件、选项和对白的播放顺序。用一个字段验保存及重开。
