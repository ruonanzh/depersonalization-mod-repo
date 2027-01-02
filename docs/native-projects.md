# 原生工程速查

以下文件在 Windows Steam 构建 `21475384` 中核对。路径以游戏数据目录里的 `StreamingAssets/` 为起点。

| 要查的内容 | 在哪核对 |
|---|---|
| 可选调查员的形象 | `Game/CharacterCreation/1.txt` 的 `RoleModelReference` 和 `HeadIconReferenece` |
| NPC 的角色定义 | 随包《诡舰迷踪》的 `Project_Depersonal/Assets/Resources/Config/Game/Charator/218501.txt` |
| 任务链与房间事件 | 原版 `GameModules/KASENDELADEHEISEJIANIANHUA/ModuleForm.txt` 的 `TaskChainConfigs`；同一模组的 `Room/BENZHAIDIWAIJING.txt` 以 `ChainKey`、`NodeKey` 引用任务节点 |
| 参考工程 | `ExtraUGCProject/3149119351`（《诡舰迷踪》）和 `ExtraUGCProject/3098816861`（《天空尽头的来客》） |

**打开工程。** 在游戏内置编辑器里选择包含 `Project_Depersonal` 的文件夹。模块配置位于 `Project_Depersonal/Assets/Resources/Config/GameModules/<模块目录>/ModuleForm.txt`。中文模块键可能对应拼音目录，查找时核对实际目录和表单里的 `Module.value.ModuleKey`。房间位于表单同级的 `Room/` 下。单独添加表数据的作品可以没有剧情模块。

**读取对白。** 房间保存为 Easy Save 3（ES3）文本。随包《诡舰迷踪》的 `Room/CHUANSUOJICANGNEI.txt` 含带反斜杠的中文引号。查看或修改对白时，保留未知字段、类型信息和已有转义。严格 JSON 解析器报错时用游戏读取结果核对。

**本地安装。** `install_mod` 把绑定工程中的 `Project_Depersonal/` 安装到 `ExtraUGCProject/<目录名>/`。游戏启动时，`ModuleManager.FreshExtraUGCPackages` 从各工程读取剧情。Windows 玩家在模组选择界面打开了《最后一盏灯》，进入「值夜室」并核对了守夜人的对白。Steam 工坊有独立的订阅和安装记录。

## 工程图片资源

**从对象查图片。** 仓库样例《旧裁缝铺》的配置目录是 `reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/`。`Game/SceneTemplate/TailorWorkroom.txt` 中，针线篮的 `SpriteTexture` 用 `ReferenceType`（`1021`）和 `Key`（`OTS_SewingBasket`）引用场景贴图。`InternalConfigure.txt` 的 `ResourceReferenceConfigure.value.SceneTextureDatas` 中有同键登记。`Path` 和 `Ext` 拼成相对于 `Assets/` 的路径。实际文件是 `Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png`。查原版图标的例子是 `inspect_game_data({"action":"resources","query":"icon_item_luosidao","limit":5})`，结果中的 `Source` 指向原版登记。

**共享图片。** `manage_mod_assets` 的 `list` 结果中，`uses` 列出引用该类型和键的文件与字段，`sharedWith` 列出指向同一 PNG 的其他登记及其使用位置。`replace` 改写原 PNG，所有共用该文件的对象都会换图。只换部分对象时，可用 `register` 登记同类型的新键，再把目标对象的引用改为新键。

**生成尺寸。** `size` 对应游戏内 PNG 的宽高。放大预览只用于查看。工具按满足生成面积要求的最小整数倍放大画幅，生成后用 Unfake 缩回原尺寸。倍率为 1 时，只有 `npc` 立绘仍使用 Unfake。回执中的 `rawPath` 指向原图，`previewPath` 指向成图，`processing` 表示是否经过 Unfake。

## 按制作问题查原件

调用 `validate_mod` 时，`modDir` 填包含 `Project_Depersonal` 的父目录，例如 `your_mods/night_train`。工具按表检查原生加载键，法术和特质等表使用 `Data.value`。查物品和法术引用时，工具按各表的有效 ID 核对工程、本体和已识别的随包记录。工具结果的 `details.references` 列出引用位置和已匹配的目标文件。

**读校验结果。** `FAIL` 表示找到可定位的问题。动作或条件放错位置时，工具写出文件、字段路径、下标和预期类型。`PARTIAL` 表示有项目未核对。先按工具提示检查资料和游戏路径，再重跑。

**核对引用。** 任务节点、房间和结算动作按所属模块核对。伙伴经历通过 `EndingKeys` 引用模块键和结局键。完成结局时解锁伙伴，由结局路线中的解锁动作处理。改结局的显示标题时，保留已有结局键，再核对引用与本地化。

**结局收录冲突。** 按诊断中的两处动作检查同一语言下的实际显示标题。若两条路线各自收录不同结局，把其中一个标题改成可区分的名称，并保留原结局键。

排查读取器规则、拼音表和回归基线时，见[校验器维护](../scripts/validator-maintenance.md)。

| 要确认什么 | 读取入口 | 当前构建可核对的结果 |
|---|---|---|
| 玩家创建调查员时，形象从哪里取？ | 调用 `inspect_game_data`，参数为 `{"action":"record","table":"CharacterCreation","id":"1"}`。 | 原版记录的 `RoleModelReference.Key` 是 `Model_Custom_000`。头像字段拼作 `HeadIconReferenece`。 |
| 怎样查随包工程的剧情和角色？ | 安装对应 DLC 后，调用 `inspect_game_data({"action":"samples","query":"YUANHANGZHIGUO2"})`，从返回的 `ModuleForm.txt` 同级读取 `Room/`。没有命中时，用 `samples` 列出本机可用工程。 | Windows Steam 构建 `27502592` 的样例位于 `DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config/`。核对该目录下 `Game/Charator/458487001.txt` 的 `CharacterId`。 |
| 房间中的哪个动作推进了一条任务？ | 在原版 `GameModules/KASENDELADEHEISEJIANIANHUA/Room/BENZHAIDIWAIJING.txt` 搜 `GamePlayEvent.Record.SaveTaskChainOption`。读取动作的 `taskList`，再到同模块的 `ModuleForm.txt` 查 `TaskChainConfigs`。 | 房间文件第 911 行起的一项动作引用 `ChainKey`「寻找突破口」和 `NodeKey`「货运清单(塔林)」。用这两个值追踪配置两端，避免把对白中提到任务的文字当成任务动作。 |

这些原件可以作为修改已有工程的依据。

### 查找原版字段与引用

原版表查询沿用 `table` 和 `id`。仅在查询全部原版表时同时省略两者和 `source`。按文件查询时，指定来源和相对路径。游戏本体（`game`）优先读取有效的配置热更新。对照原始文件（`base`）和热更新（`hotfix`）时，分别搜索同一路径。

用 `inspect_game_data({"action":"search","source":"game","file":"GameModules/MOWUGUIYIZHE/Room/DIANHUATING.txt","field":"RoomKey"})` 查电话亭。用 `inspect_game_data({"action":"search","source":"mdjx","file":"GameModules/YUANHANGZHIGUO2/Room/KUOYONGXINGDETU.txt","field":"Key","value":"镇医院2"})` 查 MDJX 的镇医院。查当前模组时，用 `source="mod"` 和 `find_game_asset` 返回的 `file`。

结果中的 `>` 标出命中行，`Path` 标出字段在记录中的位置。`$` 表示记录根节点，数组下标从 0 开始，例如 `Fields[21]` 是第 22 项。以下示例在 Windows Steam 构建 `27502592` 核对。

| 要查什么 | 调用参数 | 可核对的结果 |
|---|---|---|
| 状态 1 的记录中哪些行包含 `Duration`？ | `{"action":"search","table":"Buff","id":"1","query":"Duration","context":1}` | 命中第 20、159、259 行。第 159 行的 `Duration` 是 `$.Data.value.FullConfigData.Fields[21].FieldName` 的字符串值。 |
| 哪些行直接给 `Duration` 赋值？ | `{"action":"search","table":"Buff","id":"1","field":"Duration"}` | 第 20 行是 `$.Data.value.PresetData.BasicConfig.Duration`，第 259 行是 `$.Data.value.Duration`。两处的值都是数字 `0`。 |
| 哪些背包物品的 `MythicalId` 等于数字 1？ | `{"action":"search","table":"Item","field":"MythicalId","value":1}` | 命中 `30073.txt` 第 179 行和 `30074.txt` 第 50 行，路径均为 `$.Data.value.MythicalId`。字符串 `"1"` 与数字 `1` 分开匹配。 |

`query` 按子串查找，忽略大小写，资源路径中的 `/` 和 `\/` 都能匹配。`field` 只传区分大小写的完整字段名，例如 `Duration`。遇到同名字段时，对照 `Path` 和行号区分。全文搜索返回 `Path: unavailable` 时，仍可按行号核对原文。

`context` 指定每处命中前后各显示几行。默认各 2 行。建议每侧不超过 30 行。`search` 的 `limit` 默认是 20，最多 200。同一行命中多处只计一行，上下文不计入限额。继续搜索时，保留原查询条件，把 `next_offset` 传给 `offset`。在单个文件中按 `_ES3Ref` 精确搜索时，`Owner path` 给出可以确定的主定义路径。若返回 `PARTIAL`，还有文件未能完整检查。

## 《最后一盏灯》的实机验证

《最后一盏灯》从空工程制作，安装时只包含以下三份配置。路径相对于该工程的 `Project_Depersonal/Assets/Resources/Config/`。

- 模组配置 `GameModules/LastLight/ModuleForm.txt`
- 房间配置 `GameModules/LastLight/Room/WatchRoom.txt`
- 守夜人角色配置 `Game/Charator/888001.txt`

在 Windows 实机上，从「收录模组」打开《最后一盏灯》后，可以进入「值夜室」，连续两次选择「与守夜人交谈」并读到「灯还亮着，我就守到天亮。」`Project.rtmeta` 是内置编辑器的工程元数据，游戏加载这个示范时无需该文件。
