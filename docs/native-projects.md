# 原生工程速查

以下文件在 Windows Steam 构建 `21475384` 中核对。路径以游戏数据目录里的 `StreamingAssets/` 为起点。

| 要查的内容 | 在哪核对 |
|---|---|
| 可选调查员的形象 | `Game/CharacterCreation/1.txt` 的 `RoleModelReference` 和 `HeadIconReferenece` |
| NPC 的角色定义 | 随包《诡舰迷踪》的 `Project_Depersonal/Assets/Resources/Config/Game/Charator/218501.txt` |
| 任务链与房间事件 | 原版 `GameModules/KASENDELADEHEISEJIANIANHUA/ModuleForm.txt` 的 `TaskChainConfigs`；同一模组的 `Room/BENZHAIDIWAIJING.txt` 以 `ChainKey`、`NodeKey` 引用任务节点 |
| 参考工程 | `ExtraUGCProject/3149119351`（《诡舰迷踪》）和 `ExtraUGCProject/3098816861`（《天空尽头的来客》） |

**打开工程。** 在游戏内置编辑器里选择包含 `Project_Depersonal` 的文件夹。模块配置位于工程内的 `Assets/Resources/Config/GameModules/<模块键>/ModuleForm.txt`。房间位于同一模块的 `Room/` 下。单独添加表数据的作品可以没有剧情模块。

**读取对白。** 房间保存为 Easy Save 3（ES3）文本。随包《诡舰迷踪》的 `Room/CHUANSUOJICANGNEI.txt` 含带反斜杠的中文引号。查看或修改对白时，保留未知字段、类型信息和已有转义。严格 JSON 解析器报错时用游戏读取结果核对。

**本地安装。** `install_mod` 把绑定工程中的 `Project_Depersonal/` 安装到 `ExtraUGCProject/<目录名>/`。游戏启动时，`ModuleManager.FreshExtraUGCPackages` 从各工程读取剧情。Windows 玩家在模组选择界面打开了《最后一盏灯》，进入「值夜室」并核对了守夜人的对白。Steam 工坊有独立的订阅和安装记录。

## 按制作问题查原件

`validate_mod` 按表检查原生加载键。法术和特质需要 `Data.value`。查职业起始物品、发放或扣除物品、特质习得法术和解锁伙伴时，工具按对应表的记录 ID 核对当前工程、游戏本体和已识别的随包工程。匹配的引用方和目标文件在结果的 `details.references` 中。原件无法读取且当前工程也无法确认目标时，结果为 `PARTIAL`。

动作槽和条件槽按游戏读取器核对元素基类。读取方法为 `ES3UserType_GamePlayTag_TouchTriggerConfig.ReadObject`、`ES3UserType_GamePlayEvent_Check_CheckOption.ReadObject`、`ES3UserType_GamePlayEvent_OptionData.ReadObject` 和 `ES3UserType_GamePlayEvent_BranchContent.ReadObject`。前者把 `Opts` 读成 `List<BaseOption>`，把 `TagChecks` 读成 `List<BaseBranchCheck>`；第二个把 `ConfigChecks` 读成 `List<BaseBranchCheck>`，把 `ConfigSuccessOpts` 和 `ConfigFailOpts` 读成 `List<BaseOption>`；第三个把 `ConfigFuncs` 读成 `List<BaseOption>`，把 `Checks` 读成 `List<BaseBranchCheck>`；第四个把 `ConfigChecks` 读成 `List<BaseBranchCheck>`。元素类型放错时报工程文件、完整字段路径和下标、实际 `__type` 和预期基类。读取器跳过的字段不按动作或引用处理。省略 `__type` 的元素由声明基类读取。该元素通过这项基类检查。

普通动作列表按同一判据核对，父类型和字段取自 `eventActionFields`。`TextParserOption.OptLines`、`TriggerEvent.ConfigFuncs`、`CheckSwitchOption.SwitchOption.Options`、`Helper.ListOption.ConfigBaseOpts`、`RandomOption.ConfigOpts`、`RandomOptionData.Opts`、`DarkDiceCheckOption` 与 `SkillCompareOption` 的成功/失败分支、`EnterFightOption` 的六个战斗分支、`NpcEachDialogOption.EachData.Opts`、`ShowBlackScreenOption.Opts`、`ShowContent.ConfigTriggerContents`、`BaseStoryData.Opts`、`TextStoryData.Opts` 等由各自生成的 `ES3UserType_*.ReadObject` 读成 `List<BaseOption>`。Buff、物品与先攻技能记录中的 `MOD.Buff_ConvertToGameOption`、`MOD.Item_ConvertToGameOption`、`MOD.Item_ToGameFuntionOption`、`Initiative_ConvertToGameOption` 的 `Opts` 同样读成 `List<BaseOption>`；`MOD_Data_Door` 的 `ConfigFailOpts`、`ConfigAfterOpts`、`ConfigBeforeOpts` 由 `ES3UserType_MOD_Data_Door.ReadComponent` 读成 `List<BaseOption>`。`RecordSwitchData.TarOpt`、`BaseContentData.ConfigOpts`、`StorageConfig` 的三个配置字段读成单个 `BaseOption`，按对象核对。父对象省略 `__type` 时按声明类型取读取器；省略 `__type` 的元素按声明基类读取。诊断写出该槽位的读取器名称。模组表单里的 `MOD_Pack_Shop.OpenOpt`、`CloseOpt`、`TouchRoleOpt`、`ShopCheckOptonData.options`、`ItemOptionData.options`、`BeforeModuleStartConfig.ConfigOpts` 和 `ConfigAfterOpts`，以及地图节点 `OptionsDatas` 的 `MapOptionsData.Options`，也按同一判据核对。

装备动作另按 `ES3UserType_MOD_ItemConfigInfoData.ReadObject` 核对 `BaseOptions`，每个元素须符合 `MOD.ItemBaseOption`。

`__type` 先按声明的程序集解析，再核对元素基类。本构建已核对的 769 个层级类型全部声明在 `Assembly-CSharp`。`ES3Reflection.GetType` 把整串 `__type` 交给 `Type.GetType`，只在字符串声明的程序集内查找，因此该类名配上另一个已核对程序集时读取失败，工具报错并写出类名、声明程序集和该类的实际程序集。程序集不在已核对范围内时，该项记为未核对并返回 `PARTIAL`。

槽位本身和列表元素分别校验形状。槽位必须是数组或 `null`：`ES3JSONReader.StartReadCollection` 只接受 `[` 或 `null`。槽位为 `null` 时 `ES3ListType.Read` 返回 `null`，本项检查通过；消费侧先判 `null`（`BattleHelper.TriggerOpts`、`BattleHelper.TriggerChecks`），`null` 与空列表不是同一个值；对象或标量代替数组时报出该槽位。元素按 `ES3Reader.ReadObject` 读取：它先调 `StartReadObject`，该方法只接受 `{` 或 `null`。`null` 元素在此返回默认值，不进入 `ES3ObjectType.Read`，因此通过本项检查；标量或数组在此读取失败。元素的诊断给出槽位路径和元素下标。单个 `BaseOption` 的槽位以同一方式读一个对象：数组或标量时报出该字段。

任务推进动作、地图节点的固定目标房间和结算动作按所属剧情查。伙伴经历按 `PartnerLibraryData.Init` 的读取路径查：`MODHelper.GetRecordSign` 先把模块键交给 `GameHelper.ToPinYin` 得到目录名，再读游戏本体的 `GameModules/<目录名>/ModuleForm.txt`，本体表单没有 `ModuleRecord` 时，再查当前工程的同一路径。

`ToPinYin` 只转换首字符落在 U+4E00–U+9FBB 的键：去掉首尾空白后逐字取该字的第一条拼音、去掉声调、转成大写，其余字符原样保留；其它键原样返回。工具用同一份首条拼音表算出目录名并核对。该表由 `tools/pinyin-table.ps1` 从本机游戏构建 `21475384` 安装目录的 `PinYinConverterCore.dll` 生成，写到 `~/.gamer-agent-pi/pinyin/table.txt`，不进入本仓库；本仓只保留生成脚本、加载逻辑与最小测试夹具。测试或迁移时可用环境变量 `DEPERSONAL_PINYIN_TABLE` 改指其他路径。表覆盖 U+4E00–U+9FBB 中库内有的 20538 个字，其余 386 个字库内无条目。表文件缺失、内容读不出，或记录值与已安装 DLL 的 SHA-256 或字节数不符时（DLL 读不到时同样未核对），工具不计算目录名，相关项记为未核对并返回 `PARTIAL`，同时给出生成命令。工程表单的 `Module.value.ModuleKey` 与所在目录名不一致时报错并写出 `ToPinYin` 结果；伙伴经历引用的模块目录被改名时，报出记录该键的表单、实际目录、`ToPinYin` 结果和查过的路径。`ModuleForm.txt` 没有 `ModuleRecord` 键时该来源不参与查找。`ModuleRecord` 已读到但 `ModuleRecord.value.EndingConfig` 缺该结局键时，工具报出这条记录的文件和键对；两处都没有该模块的记录时，工具报出查过的路径（表单缺少 `ModuleRecord` 键时报出该表单路径）。游戏未安装时本体来源不可读，工具报 `WARN` 并返回 `PARTIAL`，不输出路径列表。表单读不到时同样记为未核对并返回 `PARTIAL`。模块键中有字不在这份拼音表内时，目录名无法计算，工具返回 `PARTIAL` 并写出该字。

**结局收录。** 工具在同一语言下比较可收录结局的解析标题。结局文本或键不同、标题相同时，工具指出两处位置。仅供读档的结算不参与标题比较。相同结局从多个入口触发、或同一段文字分成不同页，均可通过这一项。

| 要确认什么 | 读取入口 | 当前构建可核对的结果 |
|---|---|---|
| 玩家创建调查员时，形象从哪里取？ | 调用 `inspect_game_data`，参数为 `{"action":"record","table":"CharacterCreation","id":"1"}`。 | 原版记录的 `RoleModelReference.Key` 是 `Model_Custom_000`。头像字段拼作 `HeadIconReferenece`。 |
| 《诡舰迷踪》的剧情放在哪个工程？ | 调用 `inspect_game_data`，参数为 `{"action":"samples","query":"GUIJIANMIZONG"}`。以返回的 `ModuleForm.txt` 为起点，读取同级 `Room/` 中对应的 ES3 文件。 | 样本位于 `ExtraUGCProject/3149119351`。查角色条目时，从该工程的 `Assets/Resources/Config/Game/Charator/218501.txt` 读 `CharacterId`。 |
| 房间中的哪个动作推进了一条任务？ | 在原版 `GameModules/KASENDELADEHEISEJIANIANHUA/Room/BENZHAIDIWAIJING.txt` 搜 `GamePlayEvent.Record.SaveTaskChainOption`。读取动作的 `taskList`，再到同模块的 `ModuleForm.txt` 查 `TaskChainConfigs`。 | 房间文件第 911 行起的一项动作引用 `ChainKey`「寻找突破口」和 `NodeKey`「货运清单(塔林)」。用这两个值追踪配置两端，避免把对白中提到任务的文字当成任务动作。 |

这些原件可以作为修改已有工程的依据。

## 《最后一盏灯》的实机验证

《最后一盏灯》从空工程制作，安装时只包含以下三份配置。路径相对于该工程的 `Project_Depersonal/Assets/Resources/Config/`。

- 模组配置 `GameModules/LastLight/ModuleForm.txt`
- 房间配置 `GameModules/LastLight/Room/WatchRoom.txt`
- 守夜人角色配置 `Game/Charator/888001.txt`

在 Windows 实机上，从「收录模组」打开《最后一盏灯》后，可以进入「值夜室」，连续两次选择「与守夜人交谈」并读到「灯还亮着，我就守到天亮。」`Project.rtmeta` 是内置编辑器的工程元数据，游戏加载这个示范时无需该文件。
