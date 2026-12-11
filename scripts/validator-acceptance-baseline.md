# DP 校验器结案验收与回归基线

第三部分于 2026-12-10 结案。基准为 DP 提交 `0876a95` 和 Windows Steam 游戏构建 `21475384`。当时 138 项回归和严格 TypeScript 检查通过。验收覆盖静态诊断和 Pi Desktop 编辑往返。游戏内行为另行验收。

《逆转召唤》原件的只读基线为 **12 FAIL、4 WARN、669 条引用记录**，`partial=false`。工坊条目为 `3252047536`，manifest 为 `6721415395787461924`。改动校验规则后，按文件、字段路径和原因逐条比较新增、消失或变动的诊断。只读复跑使用原件，改坏值和还原使用临时副本。

## 《逆转召唤》逐条定位

编号沿用 T21 原报告。下表的文件路径从 `Project_Depersonal/Assets/Resources/Config/` 开始。`Room/` 表示 `GameModules/NIZHUAISHAOHUAN/Room/`，`Buff/` 表示 `Game/Buff/`。列表下标从 0 开始。

| 编号 | 结果 | 文件 | 字段路径 | 原因 |
| --- | --- | --- | --- | --- |
| F01 | FAIL | `Room/XIASHUIDAO.txt` | `Design.value.children[1].children[3].components[1].EventData.Tags.Tags[0].Config.Opts[0].ResultData.SuccessOpts[2].taskList[0]` | 新建任务指向「不是哥们野钓也不能下水道钓啊」，任务链缺该节点。 |
| F02 | FAIL | `Room/XIASHUIDAO.txt` | `Design.value.children[1].children[4].components[1].EventData.Tags.Tags[0].Config.Opts[3].NOptions[1].ConfigFuncs[0].ConfigSuccessOpts[2].NOptions[0].ConfigFuncs[0].ConfigSuccessOpts[4].taskList[1]` | 完成任务指向「开始钓鱼」，任务链缺该主节点。 |
| F03 | FAIL | `Room/XIASHUIDAO.txt` | `Design.value.children[1].children[4].components[1].EventData.Tags.Tags[2].Config.Opts[15].taskList[0]` | 另一完成动作把「寻找黄金鲈鱼」作为主节点，任务链缺该主节点。 |
| F05 | WARN | `Room/DONGDAOYANJIUSUO.txt` | `Design.value.children[1].children[1].components[1].EventData.Tags.Tags[0].Config.Opts[0].OptLines[6].Dialogs[0].Data.Localization_DesKey.InputText` | 源文第 9 行附近的独立颜色行。重新生成动作可能丢失当前对白正文。 |
| F06 | FAIL | `Room/MINGDANJIE.txt` | `Design.value.children[1].children[5].components[1].EventData.Tags.Tags[4].Config.Opts[0].OptLines[0].Dialogs[0].Data.Localization_DesKey.InputText` | 枪匠对白的源文提到知识博物馆，执行动作仍写知识储存库。 |
| F07 | WARN | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[1].children[1].components[1].EventData.Tags.Tags[3].Config.Opts[0].OptLines[10].Dialogs[0].Data.Localization_DesKey.InputText` | 源文第 18 行附近的独立颜色行。重新生成动作可能丢失「蒂林哈斯特机器」这句对白。 |
| F08 | WARN | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[2].children[0].components[1].EventData.Tags.Tags[1].Config.Opts[1].OptLines[0].Localization_Des.InputText` | 源旁白末尾多一个换行。重新生成动作可能增加标准旁白的确认步数。 |
| F09 | FAIL | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[3].children[2].components[1].EventData.Tags.Tags[0].Config.Opts[0].OptLines[0].Localization_Des.InputText` | 源旁白写档案室权限卡，执行动作仍写实验室权限卡。 |
| F10 | WARN | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[4].children[3].components[1].EventData.Tags.Tags[1].Config.Opts[0].OptLines[1].Localization_Des.InputText` | 源文第 4 行附近的独立颜色行。重新生成动作可能丢失当前旁白正文。 |
| F11 | FAIL | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[4].children[3].components[1].EventData.Tags.Tags[1].Config.Opts[0].OptLines[22].Localization_Des.InputText` | 源文第 64–65 行与存储旁白的时态和引号不同。游戏执行存储的 `OptLines`。 |
| F12 | FAIL | `Buff/20172.txt` | `Data.value.Events[2].Funcs[0].Opts[0].Id` | 奖励引用物品 `20898`，已核对来源缺该有效 ID。 |
| F13 | FAIL | `Buff/20333.txt` | `Data.value.Events[1].Funcs[0].Opts[0].Results[35].ConfigSuccessOpts[0].Id` | 第 36 个搜索结果引用物品 `584605110`，已核对来源缺该有效 ID。 |
| F14 | FAIL | `Room/JIUBAOYUMEIDEGU.txt` | `Design.value.children[1].children[1].components[1].EventData.Triggers[0].ConfigFuncs[2].ResultData.SuccessOpts[1].Id` | 直接成功分支引用缺失物品 `20828`。 |
| F15 | FAIL | `Room/JIUBAOYUMEIDEGU.txt` | `Design.value.children[1].children[1].components[1].EventData.Triggers[0].ConfigFuncs[2].ResultData.FailOpts[1].ConfigResultFuncs.SuccessOpts[1].Id` | 嵌套检定成功分支也引用缺失物品 `20828`。 |
| F16 | FAIL | `Room/JIUBAOYUMEIDEGU.txt` | `Design.value.children[1].children[1].components[1].EventData.Triggers[0].ConfigFuncs[2].ResultData.FailOpts[1].ConfigResultFuncs.FailOpts[2].Id` | 嵌套检定失败分支也引用缺失物品 `20828`。 |
| F17 | FAIL | `Room/YANJIUSUODONGOU.txt` | `Design.value.children[3].children[3].components[1].EventData.Tags.Tags[0].Config.Opts[0].OptLines[3].Id` | 源文要发放「过载升级」。已核对来源缺该名称，动作保留 `Id=0` 且 `Ids` 为空。 |

原 F04 为 `XIASHUIDAO` 的仅供读档出口。该出口不参与大厅结局收录，修订后不报冲突。另用物品 `720820` 的 `EquipmentConfigData.InfoDatas[0].BaseOptions[0]` 做受控反例。只换错该元素的类型时新增一条 FAIL，定位到下标 `[0]`。还原后完整结果恢复。

## 只读复跑

在待验 DP 提交的仓库根目录运行。示例使用 Windows PowerShell 和 Node 24。将路径指向本机 Steam 库。先核对游戏的 `appmanifest_1477070.acf` 中的 `buildid`，并核对 `workshop/appworkshop_1477070.acf` 中条目 `3252047536` 的 manifest。换构建或工坊版本时，记录新版本，再解释诊断差异。出现 `partial=true` 时，先检查依赖诊断及匹配本机游戏构建的拼音表。生成方式见[伙伴引用与拼音表](validator-maintenance.md#伙伴引用与拼音表)。

```powershell
$dpSteam = 'E:/SteamLibrary/steamapps'
$dpGameData = "$dpSteam/common/Depersonalization/Depersonalization-Release_Data"
$dpWorkshop = "$dpSteam/workshop/content/1477070/3252047536"

@'
import { registerHooks } from 'node:module';
import { join } from 'node:path';

const hooks = registerHooks({ resolve(specifier, context, next) {
  const local = context.parentURL?.includes('/.pi/') && specifier.startsWith('.') && !specifier.endsWith('.ts');
  return next(local ? specifier + '.ts' : specifier, context);
} });
const { projectTree, validateProject } = await import('./.pi/lib/native-project.ts');
hooks.deregister();

const [gameData, workshop] = process.argv.slice(2);
const report = await validateProject(
  workshop, await projectTree(workshop), undefined,
  join(gameData, 'StreamingAssets'), join(gameData, 'Managed'),
);
console.log(JSON.stringify({
  partial: report.partial,
  errorCount: report.errors.length,
  warningCount: report.warnings.length,
  referenceCount: report.references.length,
  errors: report.errors,
  warnings: report.warnings,
}, null, 2));
'@ | node --input-type=module - $dpGameData $dpWorkshop
```

命令直接调用 `validate_mod` 共用的检查核心。输出含完整错误和警告路径。复跑项目测试时，使用[仓库回归命令](validator-maintenance.md#回归)。

## 《雾港灯亭》编辑器验收

使用原创的一房双结局夹具。两个结局都登记为 `ClearMode=Normal`。在 Pi Desktop 0.4.3（源码 `0b2f821`、Electron 43.1.1）中，用 DP `0876a95` 的临时归档和隔离 profile 创建新制作会话。测试只从本机读取游戏资源。

| 步骤 | 验收结果 |
| --- | --- |
| 从成品总页打开房间页 | 聊天里的总页链接可以打开。房间页显示「灯亮到天明」和「潮声里的灯」。初始校验为 PASS，附一条缺少 `Project.rtmeta` 的提示。 |
| 保存同名结局 | 通过「发送给 Agent」把第二个标题改为「灯亮到天明」。工程和简体中文本地化同步，两个本地化键保持独立。校验只新增一条 FAIL，定位到 `LanternRoom.txt` 的 `Design.value.children[0].children[0].components[1].EventData.Tags.Tags[0].Config.Opts[0]` 和 `Design.value.children[0].children[1].components[1].EventData.Tags.Tags[0].Config.Opts[0]`。 |
| 修正并复跑 | 从页面恢复「潮声里的灯」。独立复跑恢复 PASS。对照原件时，`ModuleForm.txt`、`LanternRoom.txt` 的解码内容和 `Localization_LanternStand.xlsx` 的单元格值均一致。 |
| 关闭页面再从总页重开 | 关闭页面标签，重新打开成品总页，再进入房间页。两个标题与已保存的工程及简体中文表一致。 |

桌面会话 ID 为 `01a25bc2-3773-753d-9413-406d05922f83`。在验收机上，截图、三次诊断、字段快照和复验汇总保存在 `D:/dp-validation/t21-editor-retest/evidence/`。这轮未安装模组，游戏内效果未验。
