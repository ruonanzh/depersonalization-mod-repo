# 《人格解体》中文提示词写作标准

## 1. 游戏术语

下表以 Steam 构建 `21475384` 的原版文件和随包工程为据。中文列用于向玩家说明操作。引用文件、键名和游戏原文时保留原拼写。

| 用词 | 什么时候用 | 核对位置 |
|---|---|---|
| 模组、工程、工程父目录 | 说玩家制作的作品时用「模组」。说编辑器读写的文件时用「工程」。让玩家选择目录时写「选择包含 `Project_Depersonal` 的文件夹」。 | 随包工程 `StreamingAssets/ExtraUGCProject/3149119351/Project_Depersonal`，`CreatorProjectManager.OpenProject` |
| 模组目录 | 模组目录指当前制作会话绑定的文件夹。路径示例用 `<目录名>` 表示该文件夹的名称，如 `your_mods/<目录名>/`。 | `mod-page`、`mod-installer` |
| 调查员、NPC、伙伴 | 说可创建的玩家角色时用「调查员」。说放在房间里供交互的角色时用「NPC」。说可招募入队的角色时用「伙伴」。玩家只说「加一个角色」时，先弄清角色会在哪里出现。 | `Game/CharacterCreation`、`Game/Charator`、`Game/PartnerData` |
| 房间、对白 | 指游戏场景中的一个房间时用「房间」。指玩家在房间里读到的角色台词时用「对白」。引用具体台词时保留原文。 | 随包《诡舰迷踪》的 `GameModules/GUIJIANMIZONG/Room` |
| 任务链、任务节点 | 说明任务追踪的配置时用「任务链」和「任务节点」。玩家只关心玩法时，说「接取任务」「把线索物品交给 NPC」或「完成任务」。 | 原版 `GameModules/KASENDELADEHEISEJIANIANHUA/ModuleForm.txt` 的 `TaskChainConfigs`；同一模组的 `Room/BENZHAIDIWAIJING.txt` |
| 编辑器试玩 | 指在游戏内置编辑器中运行打开的工程。写清进哪个房间、点哪个 NPC、预期读到哪句对白。 | `CreatorProjectManager.EnterRunningState` |
| 已订阅、已安装、已启用 | Steam 确认订阅后写「已订阅」。Steam 有安装记录且安装目录可读时写「已安装」。在游戏里核对开关后写「已启用」。 | `SteamRuntimeManager.UGC_CreateWinQueryRequest`、`UGCManager.GetAllModItem` |

新增术语时，先在当前构建的界面、文件或开发组教程中核对。引用按钮时照录界面文字。只知道操作含义时，直接描述动作，避免给动作加引号冒充按钮名。

### 游戏数据键名

中文正文引用下表的键名时，用反引号标出原拼写。向玩家解释用途时，使用对应的中文名称。表中位置按 Windows Steam 构建 `21475384` 核对。

<!-- terms:keys:begin -->
| 键 | 中文名称 | 核对位置 |
|---|---|---|
| `Module` | 模块配置 | `ModuleForm.txt` 的 ES3 键 |
| `ModuleKey` | 模块键 | `ModuleConfig.ModuleKey` |
| `ModuleRecord` | 模块记录配置 | `MODHelper.GetRecordSignConfig` |
| `Room` | 房间配置 | `MODHelper.LoadRoom` 读取的 ES3 键 |
| `Design` | 房间内的对象 | `MODHelper.LoadRoom` 读取的 ES3 键 |
| `RoleConfigId` | 房间 NPC 引用的角色配置 ID | `MOD_Data_Npc.RoleConfigId` |
| `CharacterId` | 角色 ID | `Game/Charator/218501.txt`（随包《诡舰迷踪》） |
| `RoleModelReference` | 调查员模型引用 | `Game/CharacterCreation/1.txt` |
| `HeadIconReferenece` | 调查员头像引用 | `Game/CharacterCreation/1.txt` |
| `Key` | 模型或头像引用中的资源键；翻译表中的文本键列 | `Game/CharacterCreation/1.txt`；翻译表首行 |
| `TaskChainConfigs` | 任务链配置列表 | `RecordSignConfig.TaskChainConfigs` |
| `taskList` | 动作要更新的任务列表 | `GamePlayEvent.Record.SaveTaskChainOption.Run` |
| `ChainKey` | 任务链键 | `GamePlayEvent.Record.SaveTaskChainOption.Run` |
| `NodeKey` | 任务节点键 | `GamePlayEvent.Record.SaveTaskChainOption.Run` |
| `ShopKey` | 商店键 | `CommonShopResFactory.FindTarCommonShop` |
| `InputText` | 本地化字段中的原文 | `ModuleForm.txt` 中的 `IntroduceConfig.Localization_Name` |
| `TarKey` | 本地化字段指定的文本键 | `ModuleForm.txt` 中的 `IntroduceConfig.Localization_Name` |
<!-- terms:keys:end -->

## 2. 读者与语言

维护者新建、复制或修改 SKILL 前，先读本标准，再写第一稿。移植底稿也按这个顺序执行。本标准放在 `scripts/`。玩家会话的 `AGENTS.md` 和 SKILL 直接写执行所需的规则。

| 位置 | 写法 |
|---|---|
| README、本地 Wiki、`AGENTS.md`、SKILL 的触发说明与正文、斜杠命令正文 | 用简体中文。SKILL 的 `name`、工具名和命令沿用接口原名。 |
| 编辑器的按钮、字段标签、提示，以及给玩家的回复 | 用简体中文。按钮写动作，如「保存评注」。状态说明写已经发生的事，如「工程已准备好」。 |
| 工具名、参数、`description`、`promptSnippet`、`promptGuidelines`、工具生成的输出和错误 | 用英文。工具自行生成的状态和诊断用 ASCII。业务结果沿用工具契约的 `PASS`、`WARN`、`FAIL`、`PARTIAL` 和 `NEXT`；执行错误用 `throw`。 |
| 游戏文件、字段、资源键、日志、玩家输入和路径 | 引用原文，保留大小写、拼写和 UTF-8 字符。角色目录写 `Charator`，头像字段写 `HeadIconReferenece`。工具引用含中文的实际路径时也保留原文。 |

探索查询按实际检查范围报告结果。搜索零命中和正常分页用 `PASS`，精确查找未命中用 `WARN`。部分来源未检查完时用 `PARTIAL`，保留已有结果并用 `NEXT:` 说明补查方法。缺少必要数据源时用 `FAIL` 和 `NEXT:`。参数非法或探针崩溃时抛出异常。

## 3. 写一条能执行的指令

- 一句话写一个动作。条件放在动作前。文件、房间和角色写出名称。一个名词有多种意思时，写明玩家会在哪里看到它。
- 把操作和验收分开。例：「在内置编辑器中打开工程。进入目标房间，与 NPC 交谈。核对第一句对白与刚保存的文字一致。」
- 回复玩家时先说结果，再说下一步。例如工具刚生成工程时写「工程已准备好。请在内置编辑器中选择包含 `Project_Depersonal` 的文件夹。」只有实际看见目标对白，才能报告「试玩时看到了修改后的对白」。
- 工具原始状态保留英文。对玩家说明具体对象和处理办法。例如找不到游戏时写「请选择《人格解体》的安装文件夹」。把实际路径放在单独的行内代码中，方便复制。
- 模组玩法用玩家熟悉的中文。需要定位文件时再引入键名。例如「让 NPC 加入队伍」用于讨论玩法；查招募记录时才写 `Game/PartnerData`。
- 断言游戏行为时给出能复查的文件、界面或方法。只有 Windows 的证据时标明 Windows。尚待实测的步骤写「未确认」，并写明下一次观察什么。

## 4. 从底稿移植 SKILL

1. 新建或修改 SKILL 前，读本标准，再读该职责的底稿。`setup-workspace`、`how-to-speak`、`mod-installer` 使用 Duckov `cb48ebc`；`mod-page` 使用 STS2 `80ad574`。先列出底稿已有的执行顺序。
2. 移植 `mod-creator` 时，先确定工程。确认需求时查资料。需求明确后，修改工程并核对差异。最后校验工程。其余 SKILL 保留各自已经验证的顺序。把游戏特有的资料入口、工具调用、工程路径和验收动作逐项换成《人格解体》的对应项。
3. 校对每个工具和路径。只引用本仓已经提供的能力。原生文字模组的前置条件按这条流程实际所需的组件写。BepInEx 属于单独规划的代码插件流程。
4. 用一项具体需求读一遍成稿，例如「改房间里 NPC 的第一句对白」。逐步核对到哪份文件取证、在哪个界面操作、用什么现象判断成功。请维护者审阅时，列出新增文档。单独列出仍须在游戏中核对的用词。
