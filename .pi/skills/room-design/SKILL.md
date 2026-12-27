---
name: room-design
description: 新建探索房间、更换场景、摆放可互动物件，或制作和更新探索团房间编辑页时使用。
---

# 布置探索房间

定位当前分支的 NPC、门、互动和场景引用。修改现有房间时也进入这里。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `GameModules/<模块>/Room/<房间>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 先读[《旧裁缝铺》的三个原生示例](../../../reference/old_tailor_shop/room-interaction-examples.md)。例如调用 `inspect_game_data({"action":"samples","query":"JIAOCHENGMOZU"})`，从返回的 `ModuleForm.txt` 同级读取 `Room/JIAOSEHUDONG.txt`。在 `Design` 中找 `DialogOption` 和相邻的触发组件。

## 重点字段

先定位分支和真正持有对象的文件。人物定义、房间实例和外观覆盖有三个入口。移动人物时不跟着移动附近未绑定的互动。

- `Room.value.ArtBranchConfig`　找到生效分支和模板。
- `Design`　实例与互动。
- `Art` / `Light` / `PathFind`　房间自有对象。
- `RoomKey`　房间标识。其他房间通过这个名字找到这里。
- `IsActiveTransferMap`　允许从这里快速旅行。先在模组总览开启快速旅行。勾选后，玩家默认可以从这里用地图离开。取消勾选后，通常要走门或出口。剧情可以改变这项设置。

按 `BranchId` 查 `BranchSceneKey`。改灯先用 `preview_mod_room` 看当前分支。灯属于模板时，按场景模板技能核对共用范围和自动切换列表。改后再看同一分支。

`RoleConfigId` 指向人物。先查实例的 `OverrideModelName` 和 `ModelRes`。改出口时对照 `SelfKey` 和 `TargetKey`。再查 `IsBornNode` 与 `NodeName`。改互动时核对 `OriginDir`、`Distance` 和实际站位。连续触发时再看 `IsContinued` 与 `TriggerInterval`。默认战场看 `DefaultBattleScene`。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 房间中的物件　`find_game_asset({"kind":"room","keywords":["flower_shelf_1"]})`
- 场景贴图 · 1021　`find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})`
- 背景音乐 · 1　`find_game_asset({"kind":"music","keywords":["battle_lvl3"]})`
- 环境音效 · 2　`find_game_asset({"kind":"sound","keywords":["Wood_Boards_Walk"]})`

## 写入与检查

改位置只动房间实例。改角色定义转人物，改共享灯光转场景模板。

涉及其他文件时，按改动选择[场景模板](../scene-template-design/SKILL.md)、[人物与敌人](../character-design/SKILL.md)、[战斗遭遇](../battle-design/SKILL.md)、[区域地图与大地图](../map-design/SKILL.md)、[传送地图](../transfer-map-design/SKILL.md)。

改位置只看目标实例和绑定互动。改门才核对目的房及出口。试走和禁行效果留给试玩。

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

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

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 5. 验收并展示

用最终无框全景按玩家动线核对人物、物件和出口。预览已过时或缺失时，用 `preview_mod_room` 重新出图。用工具返回的图片链接给玩家展示无框全景。试玩时检查每个目标能否走到、点中并触发预期结果。

## 6. 制作独立房间页

交付新增或修改的探索房时，生成或更新对应的独立房间页，并从成品总页链接。

每个房间对应同一 .preview 目录下一个独立的 room-<稳定标识>.modpage.html。方案和成品同时保留时用不同文件名。页首用房名作标题，提供返回所属总页的相对文件链接。编辑房名用房间键定位。样式、离线图片、模组内容和制作笔记沿用 [mod-page](../mod-page/SKILL.md) 的规则。

单设「房间连接」段落，按当前工程的房间出口或跳转事件列出目标房名、通行条件和目标房间页的相对链接。标明方向，回程以实际配置为准。单房间写「本模组只有这一个房间」，离场结算另行说明。方案阶段标清计划中的连接。

按本房间和事件定位下列内容。列出房间中的角色与物件，区分房间实例和作品共用条目。各互动按条件和分支显示，把房间内的对白、按钮和选项集中在此页编辑。处理这些显示文字时，按 [mod-creator 的「修改并核对差异」](../mod-creator/SKILL.md#3-修改并核对差异) 同步工程原文和本地化，包括只有中文或原翻译键为空的情况。

- **房间预览。** 每个房间按房名内嵌一张预览图。已有探索房用 `preview_mod_room` 生成当前布局的无框全景。尚未建成的房间用布局草图，标明「方案草图」。生成预览失败时说明缺哪张图。
- **对象贴图。** 在物件旁内嵌当前贴图，注明素材和使用位置。换图按 [room-art-design](../room-art-design/SKILL.md) 处理。
- **换图入口。** 仅为能唯一定位的独立静态图提供入口。确认 `EffectSetConfig` 未启用、`Config.SpriteTexture.Key` 非空且实际显示该图。全景、预制件覆盖或来源不明的贴图只展示。目标用 `room/<模块目录>/<房间键>/<组件_ES3Ref>/SpriteTexture`，保留渲染组件的 `_ES3Ref` 原字符串。按 [素材控件](../mod-page/SKILL.md#素材控件) 在可换图的预览下方添加「生成提示词」文本域。用目标填写 `data-asset-prompt-for`，用 `assetPrompt.<目标>` 填写 `name`。文本域不加 `data-field-binding`。
- **互动按钮与选项。** 在各事件旁给出可编辑的互动按钮文字。事件内有选项时，逐条给出可编辑的选项文字，按所属事件和分支定位。例如交互的 `Localization_ButtonName` 和 `ShowEventSelectOption.Opts` 中的 `Localization_Description`。修改显示文字时保留条件、选项顺序和后续动作。
- **全部对白和旁白。** 按房间、触发事件和条件分支分组，组内按播放顺序逐句列出。每句对白的正文和说话者分别可编辑。用 `node tools/list-text-room-fields.mjs <房间文件>` 列出能直接保存的房间名、交互菜单标题、对白、直接旁白、互动按钮、选项文字和 NPC 实例称呼。按 `location` 匹配记录，把 `field` 用作控件 `name`，预填 `text` 并加 `data-field-binding`。点「检查并保存」同步工程和简体中文本地化。文本命令生成的对白和旁白按 [text-room-design](../text-room-design/SKILL.md) 取得可保存字段。场景展示、黑屏字幕和特殊提示也按 `text-room-design` 读取可保存字段。说话者可选旁白、调查员或该房间的 NPC，并预选当前来源；已有特殊来源也要原样保留。按本句的 `IsNarrator` 和 `Target_Role` 写回对应模式及角色引用。只有正文的结算段落或独立旁白沿用原生结构。包含首次、重复、交付后对白及结局旁白；从工程检查哪些分支实际存在。玩家可自由选择的分支分别编号。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。检查最终全景、房间连接和目标互动的播放顺序。用一个对白或按钮字段验保存及重开。
