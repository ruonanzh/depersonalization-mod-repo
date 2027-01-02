---
name: mod-creator
description: 制作或修改《人格解体》模组时，先读本技能，再搜索或写入文件。询问制作方法或评估玩法时也使用本技能。安装或试玩时读取 `mod-installer`。
---

# 制作原生模组

**先用已有实例。** 续改时先读玩家刚保存的文件。已知文件时，用 `inspect_game_data` 的 `search` 搜索文件内的字段或引用。已知房间内的字段路径时，直接用 `edit_mod_room` 读取。查例时优先查游戏本体和 MDJX。先看完实例。已有写法能满足需求时，沿用结构，只改相关字段，然后检查和交付。不要把查实例和查游戏代码并行执行。只有玩家明确要求查代码，或看完实例后仍有影响改法的运行规则无法确认时，才按文末「核对游戏代码」处理。

**修改探索房事件。** 消息中已有房间文件和事件位置时，先读 [room-design](../room-design/SKILL.md) 的「修改事件」。用 `edit_mod_room` 读指定事件。只输出相关条件和步骤的摘要。目标明确时，在同一次 `codemode` 调用中读取、修改并回读一次。已有结果足以核对时，直接校验和交付。不要重复搜索房间或在交付时再读同一列表。

**先定位当前模组的房间和地图。** 探索房、区域地图和传送地图都属于 `Room`。已知准确路径时直接使用。已知房间名或地图名时，先用 `find_game_asset` 按名称搜索。只有不知道名称时才列出房间。在 `codemode` 中先处理完整数组，再输出摘要。截取返回文本的开头会漏掉后面的房间。

**已知地图名和地点名。** 例如，修改「适用性地图」里的镇医院。先查「适用性地图」，从 `candidates` 中选出房间，核对所属模块。

`find_game_asset`

```js
const result = await tools.find_game_asset({"kind":"mod","keywords":["适用性地图"]})
const maps = result.candidates.filter(r => r.table === "Room")
console.log(maps.map(({ module, key, file, transferMap }) => ({ module, key, file, transferMap })))
```

用匹配记录的 `file` 调用 `edit_mod_room`，在指定分支中查找镇医院。需要查字段或引用时，给 `inspect_game_data` 传入 `source: "mod"` 和同一个 `file`。只知道地点名时，用 `inspect_game_data` 在当前模组的 `GameModules` 或已知模块的 `Room` 目录中查找地点，再核对所属地图和分支。

**未指定房间。** 例如，玩家只说「去掉地图的灯光」。先从 `rooms` 列出模块和房间名，保留原记录中的路径。

`find_game_asset`

```js
const result = await tools.find_game_asset({"kind":"room","source":"mod"})
console.log(result.rooms.map(r => [r.module, r.key]))
```

只有一个房间时直接使用。有多个房间时，按对话确定目标。无法确定时再问玩家。把目标记录的 `file` 直接传给 `preview_mod_room` 或 `edit_mod_room`。玩家已说出房间名时，按名称搜索即可，例如 `find_game_asset({"kind":"mod","keywords":["博物馆"]})`。

搜索结果中 `transferMap` 为 `true` 时，读取 [传送地图](../transfer-map-design/SKILL.md)。地图类型不明确时，核对 `Room.value.__type`。`MapRoomConfig` 按 [区域地图](../map-design/SKILL.md) 处理，`TransferMapConfig` 按 [传送地图](../transfer-map-design/SKILL.md) 处理。

制作或修改模组时，依次完成以下步骤。先核对工作区和需求，再读对应的设计技能。修改后核对差异，检查改动的文件，再校验整个工程。最后创建或更新成品小结，向玩家发送小结和改动文件的链接。只回答问题时无需制作页面。

**原生模组怎么做。** 制作《人格解体》原生模组，就是在 `Project_Depersonal/Assets/Resources/Config/` 里新建或修改游戏读取的 `.txt` 配置。游戏用 Easy Save 3（ES3）格式保存这些配置，记录通常包含 `__type` 和 `value`。例如，`GameModules/<模块>/ModuleForm.txt` 定义模块，`GameModules/<模块>/Room/<房间>.txt` 定义房间及其互动，`Game/<表名>/<记录>.txt` 定义角色、物品等条目。按玩家需求选对应的 design SKILL，参考真实样例编写或修改配置。直接编辑后，按本页「单文件校验」检查。

## 1. 确定工程

开始制作前，按 [setup-workspace](../setup-workspace/SKILL.md) 核对工作区。沿用当前会话已确认的环境。

已有绑定时沿用原目录。玩家只问能否制作时，可以直接查资料。制作会话尚未绑定目录时，首次写文件前，用 `create_mod_folder` 绑定目录。

绑定目录无法访问时，请玩家恢复该目录。游戏原版和参考工程只读。

## 2. 确认需求

从玩家原话中确认两件事。玩家希望在哪里看到变化？玩家希望看到什么结果？沿用本会话中玩家已经确定的选择。

需要方案时，写清交付的工程、预览和核对方法。玩家同时要求装进游戏时，再把安装列入方案。

确认需求时，按本节「查资料」核对相关内容。修改已有模组时，先读当前工程。新建玩法时，查相似的模组工程或游戏本体剧情事件。玩家只问能否制作时，根据查到的依据回答。

制作前先读负责本次改动的 design SKILL。玩家已说清要改什么、预期结果明确，且能定位到目标工程和记录时，可以直接制作，无需先交付方案页。修改后仍要交付成品小结。从已明确的只读样例建立工作副本，也按这个判断。

多个工程、房间、角色或事件都符合描述时，只问能区分目标的问题。玩家要求先看方案，或需要玩家在不同玩法或结果之间选择时，按 [mod-page 的「方案页」](../mod-page/SKILL.md#方案页)交付，等玩家确认后再制作。

已确认范围内的续改沿用该方案。玩家在正式编辑器中直接保存字段时，按该控件的保存规则处理。

### 选择设计技能

先读直接负责目标文件的技能。只有改动涉及其他文件时，才沿引用继续读。

- **场景与地图**　[探索房](../room-design/SKILL.md)、[场景模板](../scene-template-design/SKILL.md)、[战斗房](../battle-room-design/SKILL.md)、[区域地图与大地图](../map-design/SKILL.md)、[传送地图](../transfer-map-design/SKILL.md)
- **剧情与流程**　[模块入口与结局](../module-design/SKILL.md)、[试玩起点](../test-design/SKILL.md)、[文字房](../text-room-design/SKILL.md)、[任务与线索](../quest-design/SKILL.md)、[战斗遭遇](../battle-design/SKILL.md)、[模块商店与通用商店](../shop-design/SKILL.md)、[成就条件](../achievement-design/SKILL.md)、[幕间学习与休整](../interlude-design/SKILL.md)、[文字幕间](../text-module-design/SKILL.md)
- **人物与成长**　[人物与敌人](../character-design/SKILL.md)、[人物战斗配置](../character-battle-design/SKILL.md)、[角色外观配置](../role-model-design/SKILL.md)、[伙伴](../partner-design/SKILL.md)、[调查员形象](../investigator-design/SKILL.md)、[职业](../career-design/SKILL.md)、[特质](../trait-design/SKILL.md)
- **物品和能力**　[物品与装备](../item-design/SKILL.md)、[物品加工](../item-process-design/SKILL.md)、[神话条目](../mythical-item-design/SKILL.md)、[探索主动技能](../explore-skill-design/SKILL.md)、[法术](../magic-design/SKILL.md)、[状态效果](../buff-design/SKILL.md)、[我方与敌方战技](../battle-skill-design/SKILL.md)、[关系技能](../relation-skill-design/SKILL.md)、[战斗强化](../battle-enhance-design/SKILL.md)、[战斗随机事件](../battle-random-event-design/SKILL.md)
- **资源、配音与文字**　[资源登记](../registry-design/SKILL.md)、[贴图动画配置](../extra-anim-design/SKILL.md)、[说话人](../speaker-design/SKILL.md)、[模块配音与配音总表](../voice-design/SKILL.md)、[对话参数](../chat-param-design/SKILL.md)、[术语与关键词](../term-design/SKILL.md)

例如，玩家要求去掉地图的灯光时，先查探索房当前分支。灯在场景模板中时，再读场景模板技能。确认哪些房间会一起变化。

### 查资料

制作模组或回答制作问题时，优先查阅现有工程、制作 SKILL 和真实的 ES3 样例。

- 修改已有内容时，先读目标记录和本次修改涉及的字段。保留玩家未要求修改的配置。只修改名称、说明或图标时，无需重新调查已有的战斗机制、事件流程或运行时实现。
- 查找可复用的资源时，先用 `find_game_asset`。
- 核对原版数据、字段、资源引用和事件配置时，用 `inspect_game_data` 查指定的 ES3 文件。
- 已有资料足以回答问题或完成修改时，停止调研。

查资料时，优先使用 `codemode`。把互不依赖的查询放在一次调用中并行执行。后一步需要前一步的结果时，按顺序执行。

需要素材时，先找游戏里用途相同、外观或声音接近的资源。没有完全吻合的，直接选一个类型兼容、能正常使用、最贴近需求的替代品。优先选本体中不增加依赖的资源。先把内容做出来，不为选图暂停，不主动生图。玩家之后可以在编辑器里指定要换的素材或提出生成要求。

玩家要求制作或更换图片、动画时，先读对应的美术 SKILL。玩家指定已有成品和替换目标时，原样替换，无需再次确认。玩家选用已展示的成品时，直接应用该版本。参考图只用于创作。生成或加工后，先展示最终效果。等玩家确认后再写入。

其他静态图先核对用途。绘图用 `generate_2d_asset` 的 `general` 类型。原样换图用 `manage_mod_assets`。

生成通用静态图时，保留玩家原话。生成替换图时用 `size` 传入原图宽高。独立物件和图标用 `background: "transparent"`，完整背景用 `background: "opaque"`。有两张参考图时，图一提供游戏风格，图二提供玩家指定的主体。只有玩家参考图时，它是图一。

从 `docs/INDEX.md` 查已有制作说明。按当前问题选择资料。

新建可游玩的剧情模组时，默认制作探索团。按下表选择房间底稿。按玩家需求查对白、任务或战斗。修改已有模组时，沿用原有类型。只新增职业或物品时，按需求修改对应数据。

先从玩家需求选出要核对的房间类型、记录类型、触发条件或动作。用 SKILL 里的示范确认读法，再查与本次玩法相符的原件。一个参考只覆盖部分需求时，继续找缺少的部分。修改已有工程时，先以当前记录和相邻事件为对照。用当前工程的房间键、ID 和资源键写入。

查找现有资源时，先用 `find_game_asset`。关键词搜索默认同时查当前会话绑定的 Mod、游戏本体和 MDJX 快照。物品有 `UniqueKey` 时，引用候选返回的有效编号。按下表选择 `kind`，在 `keywords` 中填写名称、近义词或资源键。核对候选的名称、来源和匹配字段。拼音可能命中同音词。结果过多时，换用更具体的关键词。

在当前工程、玩家指定的参考资料和游戏资源中查找素材。需要预览时，使用工具返回的预览文件。离线快照只记录资源键和路径。核对本机原版图标时，查看编辑器或工具从游戏文件读取的预览。游戏刚更新时，重启游戏后再核对实际画面。不要搜索系统临时目录、其他会话记录或无关工程。

未找到指定资源时，换用近义词、用途或资源键查找。没有可用素材时，保留原有资源并说明缺口。不要用相似的物品、人物或事件替换玩家指定的玩法记录。

| 要查什么 | kind |
|---|---|
| 探索房间、场景物件 | `room` |
| 当前模组中的房间、地图、记录或资源，按名称、编号、键或路径搜索 | `mod` |
| 人物、NPC、角色外观 | `character` |
| 普通物品、装备 | `item` |
| 图片、头像、图标、背景 | `image` |
| 魔法、法术 | `magic` |
| 战斗技能、探索技能、关系技能 | `skill` |
| Buff、状态 | `buff` |
| 神话物品 | `mythicalItem` |
| 战斗特效、帧特效 | `effect` |
| 背景音乐 | `music` |
| 音效、环境声音 | `sound` |
| 模型动画、Spine 动作 | `animation` |

复用原版已登记资源时，将搜索结果中的 `reference` 写入类型匹配的字段。无需提取或重新登记。先检查当前工程是否有同名资源。使用 DLC 或随包资源时，确认目标工程能读取该资源，并说明玩家需要的依赖。

核对原版记录和实际引用时，用 `inspect_game_data`。

查原版或随包工程的模块和房间示例时，用 `samples` 找模块。已知文件时，用 `search` 直接查文件。当前模组用 `source="mod"`，把 `find_game_asset` 返回的 `file` 原样传入。查游戏本体用 `game`，查 MDJX 用 `mdjx`。

例如查同一模块中哪些房间用到商店，调用 `inspect_game_data({"action":"search","source":"game","directory":"GameModules/MOWUGUIYIZHE/Room","query":"EnterShopOption"})`。

查原版表记录时，使用 `inspect_game_data`。按玩家意图选表时，见[原生内容表及加载范围](references/native-data.md)。

| 要查什么 | 调用方式 |
|---|---|
| 表名或记录文件名 | 用 `tables` 或 `ids`，用 `query` 筛名称。 |
| 显示名、资源键或原文片段 | 用 `search` 的 `query`。 |
| 指定字段 | 用 `search` 的 `field`，按完整字段名匹配。 |
| 哪些记录的字段等于指定值 | 用 `search` 的 `field` 和 `value`，保留值的原始类型。 |
| 原版表记录的原文 | 用 `record`，传 `table` 和 `id`。输出截断时，用 `search` 查目标字段。 |

按原版表查单条记录时，`search` 和 `record` 都传 `table` 和 `id`。查整张表时，传 `table`，不传 `id`。查全部原版表时，不传 `table` 和 `id`。对照返回的 `Path` 和行号区分同名字段。调用示例见[查找原版字段与引用](../../../docs/native-projects.md#查找原版字段与引用)。

| 玩家想做什么 | 去哪里找依据 |
|---|---|
| 新建探索团，让玩家在房间里走动 | 按 [`room-design`](../room-design/SKILL.md) 选择和布置探索房间。[《废弃仓库》](../../../reference/abandoned_warehouse/Project_Depersonal/Assets/Resources/Config/GameModules/AbandonedWarehouse/)可供核对出生点、交谈、战斗和离场结局。 |
| 让一个 NPC 在房间里说话 | 选择或修改 NPC 时，按 [`character-design`](../character-design/SKILL.md) 查角色和模型。从房间实例 `MOD_Data_Npc.RoleConfigId` 追到 `Game/Charator` 的角色条目。改台词时定位交互触发器和对白动作。改外观时核对实例的外观覆盖和角色条目的模型引用。 |
| 调整角色、怪物的战斗属性、技能或出招策略 | 按 [角色战斗能力](../character-battle-design/SKILL.md) 制作角色战斗能力页。 |
| 制作背包物品或更换图标 | 按 [`item-design`](../item-design/SKILL.md) 选择物品和图标，核对物品的获得和使用位置。 |
| 加一条玩家可以接取并完成的支线任务 | 按 [`quest-design`](../quest-design/SKILL.md) 查任务链、节点和房间动作。核对两端的 `ChainKey`、`NodeKey`。任务要求玩家交出物品时，查 `Game/Item` 中对应的条目。 |
| 让玩家获得一条线索 | 背包物品按 [`item-design`](../item-design/SKILL.md) 核对。调查记录里的线索和任务追踪的进度按 [`quest-design`](../quest-design/SKILL.md) 核对。 |
| 制作文字团，或改文字房的按钮、对白和旁白 | 按 [`text-room-design`](../text-room-design/SKILL.md) 查文字房。从模组选择界面进入的文字团，查 `GameModules` 里类型为 `Text` 的模块。可参考《最后一盏灯》。 |
| 制作从幕间进入的故事 | 查 `Game/TextModule` 中的 `MOD.InterludeData`。 |
| 换头像、人物动画或声音 | 从实际使用资源的角色、房间或事件找到资源键。复用原版资源时核对现有键；使用自制资源时，再读相似工程的 `Config/InternalConfigure.txt` 和它引用的资源文件。 |

原版查询返回 `GAME_DIRECTORY_NOT_FOUND` 时，按 `setup-workspace` 恢复游戏路径。恢复后，用原参数重试查询。仍无法读取时，向玩家说明缺哪份原件。

修改已有工程时，读取当前绑定目录里的源工程。用模块和房间定位目标，再核对角色或事件。续改时，先读本会话的玩家原话。重新读取本会话前一轮修改过的文件，再确认本轮目标。

## 3. 修改并核对差异

把玩家有权修改的工程放在绑定目录内，保留 `Project_Depersonal` 层级。

新建 `ModuleForm.txt` 时，作者署名优先用玩家指定的名字。玩家没指定时，调用 `community_get_current_user({})`，用已登录结果里的 `user.name`。取不到名字时用 `mod agent`。用 `copy_room_to_mod` 新建模块时，把选好的名字传给 `author`；直接制作工程时，写入 `Module.value.IntroduceConfig.ModuleAuthor.InputText`。更新已有模组时保留原署名。

新建模块且玩家未指定封面时，用 `manage_mod_assets` 的 `default-cover`。已有封面沿用原引用。

新建对象时，自定义 key 用英文，引用处沿用同一拼写。中文原文写在对应对象的配置里：模组标题和简介写在 `ModuleForm.txt`，房间名、交互选项和对白写在房间文件，角色名写在角色表。本地化字段把中文填入 `InputText`，普通字符串字段按原格式填写。

从页面反馈中修改的游戏显示文本，即使只有中文也要写入本地化表。保存后按实际使用的键，回读并逐字核对工程字段和对应语言列，再清理页面反馈。需要用工具核对简体中文条目时，给 `validate_mod` 传 `localizationFiles`，列出本次需要同步的配置文件相对 `Config/` 的路径。其他制作需求需要多语言时，沿用已有翻译表。新建翻译表时，将它放在 `Project_Depersonal/Assets/Resources/Config/GameModules/`，文件名用 `Localization_<模组英文key>.xlsx`，例如 `Localization_LastLight.xlsx`。第一张工作表每行对应一条文本。`Key` 列填该文本的 `TarKey`；`TarKey` 为空时，使用游戏根据 `InputText` 生成的文本键。译文填入对应语言列，列名沿用当前游戏翻译表。

共享键若还供未修改的文本使用，为本次独立修改的字段分配模组专用键。保留旧键的翻译和已有的其他语言译文。

只改目标字段。修改已有房间时，优先用 `edit_mod_room` 读取和修改目标字段。区域地图和传送地图也用这个工具。工具不支持目标改动时，再按原文局部编辑。保留其他对白、未知字段、类型标记、编码和原有转义。

玩家给出确切文本时，逐字写入其指定内容，包括引号内的标点和空格。写入 ES3 字符串时，用工作区的 `tools/quote-es3-string.mjs` 把原文编码为带引号的字符串。该脚本从标准输入读取原文。对游戏是否添加标点的判断须有实测证据。

修改后重读目标字段。按文件的转义规则还原文字，再与玩家原话逐字核对。比较修改前后的原文。差异超出需求时，恢复多改的部分，再检查一次。

## 4. 校验

先按所属技能检查本次改动。直接编辑的文件按下节逐个检查。完成全部改动后，对源工程父目录运行一次 `validate_mod`。检查工具报告的文件、引用和 `NEXT`。

- 返回 `PASS` 时，说明通过了哪些静态检查。
- 返回 `PARTIAL` 时，记录未检查的文件或键。用内置编辑器核对对应内容。
- 返回 `FAIL` 时，依据工程或原件定位错误。修正已确认的问题后重新校验。引用的正确对象仍不明确时，先查证或向玩家确认。
- 调用抛错时，先核对参数、绑定目录和读取权限，再决定是否重试。

### 单文件校验

只检查改动过的文件。单文件检查不解析跨文件引用，也不能证明游戏中的实际效果。返回 `PARTIAL` 时，先看未检查的内容。原件也报同一错误时，说明差异，不要修补无关字段。

直接编辑 ES3 文件时，用 `check_es3_file` 检查。`file` 填相对 `Assets/Resources/Config` 的路径。写回前检查候选稿时，另传相对于绑定模组目录的 `candidate`。交付前对整个工程运行 `validate_mod`。

在 `codemode` 中，`check_es3_file` 和 `validate_mod` 直接返回文本。直接输出返回值，不要取 `.text`。已拿到结果时，复用这次结果。

`check_es3_file`、`validate_mod`

```js
const modDir = "your_mods/Harbor"
const file = "GameModules/Harbor/Room/Dock.txt"
console.log(await tools.check_es3_file({ modDir, file }))
console.log(await tools.validate_mod({ modDir }))
```

### 验收结局

新建 `GameModules` 下的剧情模块，或修改已有模块的互动条件、道具来源、世界记录或结局时，从工作区根目录运行下列命令。把 `<模组目录>` 换成本会话绑定的实际目录。 只改任务推进步骤，且不影响上述内容时，跳过这项审计。

```sh
node tools/audit-module-endings.mjs "<模组目录>/Project_Depersonal/Assets/Resources/Config/GameModules" --details
```

先看 `issues` 和 `unresolved`。按[互动条件与结局的文件验收](../../../tools/audit-module-endings.md)核对本轮改动。找到候选来源时，检查玩家能否在触发互动前取得道具或写入记录。涉及结局时，沿 `endings` 给出的配置路径核对触发条件。修正工程后，再运行脚本核对同一条路线。

新建有明确故事目标的探索团时，从新开局沿实际交互核对每个结局。目标完成前，检查玩家能否误触成功结局。目标完成后，检查玩家能否用本模组提供的物品和线索进入预期结算。允许提前离开时，结局文字要符合当时的进度。

## 5. 交付

`validate_mod` 只检查工程。修改后，即使只改一个文件，也要读 [mod-page 的「成品交付」](../mod-page/SKILL.md#成品交付)，创建或更新成品小结。

1. 在小结中说明改动、影响范围、验证结果和未验证项。为每个改动的 ES3 文件添加 HTML 相对链接，复用 `check_es3_file` 返回的 `Mod Page HTML`。Markdown 链接只用于聊天。
2. 回读小结，核对链接和图片。
3. 在最终回复中链接成品小结和每个改动的 ES3 文件。用玩家能看懂的名称标明每个链接的用途。候选稿不交付。

玩家已要求把这版装进本机游戏、更新已安装版本，或表示现在要进游戏试这版时，按 `mod-installer` 执行。安装后，告诉玩家从哪里进入游戏内容、做什么、预期看到什么。实际验证时，确认工程能打开、目标行为符合需求，再重复一次相关交互或检查相邻行为。

## 补充：核对游戏代码

玩家明确要求查询代码，或现有工程、原版数据和样例无法确认某项运行时行为时，读取 [game-inspector](../game-inspector/SKILL.md)。

先明确哪条运行规则会改变写法。优先用 `inspect_game_api` 查相关类型或方法。已知方法时用 `decompile`。只有定点查询无法解答、确需跨文件搜索源码时，才用 `inspect_game_code`。证据足够时停止查询。

热更新版的 API 查询默认查本机有效的游戏程序集。没有代码热更新时查 `HotfixBaseline/pc`。用 `check_game_paths` 核对磁盘上的版本。游戏更新后尚未重启时，运行中的版本可能不同。源码缓存默认覆盖 `Project.Scripts.Runtime`、`Project.Data.Runtime` 和 `Assembly-CSharp`。旧版 Mono 默认查询 `Assembly-CSharp`。

玩家限定程序集时，每次查询都使用指定的 `dll`。

查询代码不表示游戏可以加载代码模组。
