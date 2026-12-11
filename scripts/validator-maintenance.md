# 原生模组校验器维护

本页记录 Windows Steam 构建 `21475384` 的校验依据。制作时的工程入口和诊断说明见[原生工程速查](../docs/native-projects.md#按制作问题查原件)。

## 工具入口与规则

| 要核对的内容 | 实现位置 |
|---|---|
| 静态检查入口与诊断 | [validate_mod](../.pi/extensions/mod-lint.ts) · [工程检查](../.pi/lib/native-project.ts) |
| 动作、条件与读取器允许的字段 | [元素类型与槽位](../.pi/lib/native-element-types.ts) · [子字段](../.pi/lib/native-reader-fields.ts) |
| 任务、伙伴经历及结局引用 | [引用检查](../.pi/lib/native-references.ts) · [结局标题的本地化解析](../.pi/lib/ending-localization.ts) |
| 文本命令和实际执行的动作 | [OptLines 检查](../.pi/lib/native-text-parser.ts) |

## ES3 读取器与槽位

动作槽和条件槽按游戏读取器核对元素基类。读取方法为 `ES3UserType_GamePlayTag_TouchTriggerConfig.ReadObject`、`ES3UserType_GamePlayEvent_Check_CheckOption.ReadObject`、`ES3UserType_GamePlayEvent_OptionData.ReadObject` 和 `ES3UserType_GamePlayEvent_BranchContent.ReadObject`。前者把 `Opts` 读成 `List<BaseOption>`，把 `TagChecks` 读成 `List<BaseBranchCheck>`；第二个把 `ConfigChecks` 读成 `List<BaseBranchCheck>`，把 `ConfigSuccessOpts` 和 `ConfigFailOpts` 读成 `List<BaseOption>`；第三个把 `ConfigFuncs` 读成 `List<BaseOption>`，把 `Checks` 读成 `List<BaseBranchCheck>`；第四个把 `ConfigChecks` 读成 `List<BaseBranchCheck>`。元素类型放错时报工程文件、完整字段路径和下标、实际 `__type` 和预期基类。读取器跳过的字段不按动作或引用处理。省略 `__type` 的元素由声明基类读取。该元素通过这项基类检查。

普通动作列表按同一判据核对，父类型和字段取自 `eventActionFields`。`TextParserOption.OptLines`、`TriggerEvent.ConfigFuncs`、`CheckSwitchOption.SwitchOption.Options`、`Helper.ListOption.ConfigBaseOpts`、`RandomOption.ConfigOpts`、`RandomOptionData.Opts`、`DarkDiceCheckOption` 与 `SkillCompareOption` 的成功/失败分支、`EnterFightOption` 的六个战斗分支、`NpcEachDialogOption.EachData.Opts`、`ShowBlackScreenOption.Opts`、`ShowContent.ConfigTriggerContents`、`BaseStoryData.Opts`、`TextStoryData.Opts` 等由各自生成的 `ES3UserType_*.ReadObject` 读成 `List<BaseOption>`。Buff、物品与先攻技能记录中的 `MOD.Buff_ConvertToGameOption`、`MOD.Item_ConvertToGameOption`、`MOD.Item_ToGameFuntionOption`、`Initiative_ConvertToGameOption` 的 `Opts` 同样读成 `List<BaseOption>`；`MOD_Data_Door` 的 `ConfigFailOpts`、`ConfigAfterOpts`、`ConfigBeforeOpts` 由 `ES3UserType_MOD_Data_Door.ReadComponent` 读成 `List<BaseOption>`。`RecordSwitchData.TarOpt`、`BaseContentData.ConfigOpts`、`StorageConfig` 的三个配置字段读成单个 `BaseOption`，按对象核对。父对象省略 `__type` 时按声明类型取读取器；省略 `__type` 的元素按声明基类读取。诊断写出该槽位的读取器名称。模组表单里的 `MOD_Pack_Shop.OpenOpt`、`CloseOpt`、`TouchRoleOpt`、`ShopCheckOptonData.options`、`ItemOptionData.options`、`BeforeModuleStartConfig.ConfigOpts` 和 `ConfigAfterOpts`，以及地图节点 `OptionsDatas` 的 `MapOptionsData.Options`，也按同一判据核对。

装备动作另按 `ES3UserType_MOD_ItemConfigInfoData.ReadObject` 核对 `BaseOptions`，每个元素须符合 `MOD.ItemBaseOption`。

`__type` 先按声明的程序集解析，再核对元素基类。本构建已核对的 769 个层级类型全部声明在 `Assembly-CSharp`。`ES3Reflection.GetType` 把整串 `__type` 交给 `Type.GetType`，只在字符串声明的程序集内查找，因此该类名配上另一个已核对程序集时读取失败，工具报错并写出类名、声明程序集和该类的实际程序集。程序集不在已核对范围内时，该项记为未核对并返回 `PARTIAL`。

槽位本身和列表元素分别校验形状。列表槽位必须是数组或 `null`：`ES3JSONReader.StartReadCollection` 只接受 `[` 或 `null`。槽位为 `null` 时 `ES3ListType.Read` 返回 `null`，本项检查通过；消费侧先判 `null`（`BattleHelper.TriggerOpts`、`BattleHelper.TriggerChecks`），`null` 与空列表不是同一个值；对象或标量代替数组时报出该槽位。元素按 `ES3Reader.ReadObject` 读取：它先调 `StartReadObject`，该方法只接受 `{` 或 `null`。`null` 元素在此返回默认值，不进入 `ES3ObjectType.Read`，因此通过本项检查；标量或数组在此读取失败。元素的诊断给出槽位路径和元素下标。单个 `BaseOption` 的槽位以同一方式读一个对象：数组或标量时报出该字段。

## 房间跳转落点

`EnterRoomOption.Run` 先解析 `Target_Node`。找到节点后，动作使用节点所在的房间及坐标。用 `TargetNodeKey` 选择落点时，若同一阶段两个已核对的本模组房间在各自的 `Common` 中使用相同的节点键，工具报出跳转动作和冲突位置。测试以《夜班仓库》的两房往返为例。各房使用唯一的落点键后，诊断消失。[实现](../.pi/lib/native-project.ts) · [回归](test-native-project.mjs)

## 伙伴引用与拼音表

任务推进动作、地图节点的固定目标房间和结算动作按所属剧情查。伙伴经历按 `PartnerLibraryData.Init` 的读取路径查：`MODHelper.GetRecordSign` 先把模块键交给 `GameHelper.ToPinYin` 得到目录名，再读游戏本体的 `GameModules/<目录名>/ModuleForm.txt`，本体表单没有 `ModuleRecord` 时，再查当前工程的同一路径。

`ToPinYin` 只转换首字符落在 U+4E00–U+9FBB 的键：去掉首尾空白后逐字取该字的第一条拼音、去掉声调、转成大写，其余字符原样保留；其它键原样返回。工具用同一份首条拼音表算出目录名并核对。该表由 `tools/pinyin-table.ps1` 从本机游戏构建 `21475384` 安装目录的 `PinYinConverterCore.dll` 生成，写到 `~/.gamer-agent-pi/pinyin/table.txt`，不进入本仓库；本仓只保留生成脚本、加载逻辑与最小测试夹具。测试或迁移时可用环境变量 `DEPERSONAL_PINYIN_TABLE` 改指其他路径。表覆盖 U+4E00–U+9FBB 中库内有的 20538 个字，其余 386 个字库内无条目。表文件缺失、内容读不出，或记录值与已安装 DLL 的 SHA-256 或字节数不符时（DLL 读不到时同样未核对），工具不计算目录名，相关项记为未核对并返回 `PARTIAL`，同时给出生成命令。工程表单的 `Module.value.ModuleKey` 与所在目录名不一致时报错并写出 `ToPinYin` 结果；伙伴经历引用的模块目录被改名时，报出记录该键的表单、实际目录、`ToPinYin` 结果和查过的路径。`ModuleForm.txt` 没有 `ModuleRecord` 键时该来源不参与查找。`ModuleRecord` 已读到但 `ModuleRecord.value.EndingConfig` 缺该结局键时，工具报出这条记录的文件和键对；两处都没有该模块的记录时，工具报出查过的路径（表单缺少 `ModuleRecord` 键时报出该表单路径）。本体来源不可读时，工程里即使存在匹配的结局也只作为候选，相关引用记为未核对。表单不可读时，也记为未核对。诊断会说明缺少的来源。模块键中有字不在这份拼音表内时，目录名无法计算，工具返回 `PARTIAL` 并写出该字。

需要重新生成拼音表时，从仓库根目录运行 [pinyin-table.ps1](../tools/pinyin-table.ps1)。将示例路径换成已核对的游戏程序集目录。

```powershell
$managed = 'E:/SteamLibrary/steamapps/common/Depersonalization/Depersonalization-Release_Data/Managed'
powershell -NoProfile -File tools/pinyin-table.ps1 -ManagedDir $managed
```

## 结局收录

工具在同一语言下比较可收录结局的解析标题。结局文本或键不同、标题相同时，工具指出两处位置。仅供读档的结算不参与标题比较。相同结局从多个入口触发、或同一段文字分成不同页，均可通过这一项。

## 回归

在仓库根目录执行回归。以下路径取自 Windows 验收环境。换机器时，填写实际的 pi-desktop 仓库和游戏数据路径。随包工程的回归还会读取仓库根目录 `.gamer-agent.local.json` 中的 `gameDir`。

```powershell
$env:PI_DESKTOP_DIR = 'D:/pi-desktop'
$env:DEPERSONAL_LIVE = '1'
$env:DEPERSONALIZATION_STREAMING_ASSETS = 'E:/SteamLibrary/steamapps/common/Depersonalization/Depersonalization-Release_Data/StreamingAssets'
node --test .pi/lib/native-tools.test.mjs scripts/test-character-item.mjs scripts/test-mod-page.mjs scripts/test-native-project.mjs scripts/test-product-reload.mjs
```

第三部分结案时，提交 `0876a95` 的 138 项回归全部通过。《逆转召唤》条目 `3252047536`、manifest `6721415395787461924` 的只读整包基线为 **12 FAIL、4 WARN、669 条引用记录**。改规则后，逐项核对新增、消失或变动的诊断。测试坏值和还原时使用临时副本。

逐条定位、整包复跑命令和《雾港灯亭》的编辑器验收见[结案验收与回归基线](validator-acceptance-baseline.md)。
