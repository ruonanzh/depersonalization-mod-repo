# 互动条件与结局的文件验收

用这个只读脚本查两个问题：哪个动作触发结局？玩家从哪里取得该互动要求的道具或世界记录？

脚本把证据写到标准输出，格式为 JSON。agent 根据报告中的位置重读配置，再按玩家的操作顺序核对结局。脚本独立运行。工程校验仍使用 `validate_mod`。[脚本入口](audit-module-endings.mjs) · [mod-creator 的结局验收步骤](../.pi/skills/mod-creator/SKILL.md#验收结局)

## 运行脚本

从仓库根目录运行下面的命令。命令使用仓库自带的《废弃仓库》。

```sh
node tools/audit-module-endings.mjs "reference/abandoned_warehouse/Project_Depersonal/Assets/Resources/Config/GameModules" --details
```

查自己的模组时，把目录参数换成工程里的 `Assets/Resources/Config/GameModules`。查游戏本体时，使用游戏安装目录里的 `StreamingAssets/GameModules`。

省略 `--details` 时，报告列出统计、待核对的条件和文件问题。加上 `--details` 后，报告还列出逐项条件、候选来源和结局位置。**候选来源**指配置中与道具 ID 或世界记录名匹配的位置。

## 脚本怎样检查

```mermaid
flowchart TD
    A["读取 GameModules，按模块解析配置"] --> B["检查房间内的对象引用"]
    A --> C["定位结局动作 ModuleClearOption"]
    A --> D["读取互动要求的道具和世界记录"]
    A --> E["收集取得道具或写入世界记录的位置"]
    D --> F{"逐项判断条件"}
    E --> F
    F -->|"缺少世界记录时条件成立"| G["passesWhenAbsent"]
    F -->|"条件需要来源，找到匹配项"| H["candidateSource"]
    F -->|"条件需要来源，未找到匹配项"| I["noCandidateSource"]
    F -->|"记录名或比较方式无法识别"| J["unknownWorldCheck"]
    I --> K["道具：列出持有它的 NPC<br/>世界记录：查受影响的互动及调用位置"]
    B --> R["输出 JSON 报告"]
    C --> R
    G --> R
    H --> R
    K --> R
    J --> R
```

- **结局。** 脚本记录结局动作的文件和配置路径。详细报告用 `placement` 区分三种位置：互动的直接动作（`direct`）、互动的嵌套分支（`nested`）、互动之外（`outsideInteraction`）。
- **条件。** 脚本逐项判断 `NeedItems.Ids` 和顶层的世界记录检查（`RecordCheck.Type = 1`）。其他顶层检查按类型计入 `otherTagCheckTypes`。agent 核对玩家路线时还要读这些条件。
- **道具。** 脚本查同一模块内的道具来源。它识别直接发放、奖励、容器和角色转交。它也检查商店、NPC 背包交易和使用道具产生的物品。脚本从相邻的 `../Game/Item` 读取道具定义。如果 `itemCatalog.available` 为 `false`，NPC 背包交易和使用道具产物的检查缺少这份依据。[道具来源规则](module-audit-sources.ts)

## agent 怎样读报告

先看 `issues`。有条目时，打开指定文件，核对解析错误或引用错误。结局动作计数不符时，对照报告中的类型标记数和已解析动作数，检查 `__type` 和 ES3 结构。脚本支持 `Assembly-CSharp` 和 `Project.Scripts.Runtime`，同一文件可以同时使用这两种程序集名称。保留已有类型声明。

`unresolved` 单独列出待核对的条件。即使退出码为 `0`，这里也可以有条目。

| 条件结果 | agent 接下来做什么 |
|---|---|
| `candidateSource` | 在详细报告中，用 `candidateSourceIndices` 查同一模块的 `sources`。从新开局核对取得顺序。如果钥匙放在它自己才能打开的门后，玩家仍然会卡住。 |
| `passesWhenAbsent` | 先核对开场是否应当满足这个条件。如果互动只能执行一次，再查执行后谁写入记录。原版的“熄灭”互动会写入“仪式堂蜡烛左侧熄灭”。再次互动时，同一条件不再成立。 |
| `noCandidateSource` | 缺道具时，查看 `npcHoldings`。若 NPC 持有该道具，继续查玩家怎样取得它。缺世界记录时，查看 `interaction` 中受影响的按钮、移动方向和剧情调用。 |
| `unknownWorldCheck` | 按 `file` 和 `path` 重读条件。字段含义仍未确认时，用 `inspect_game_api` 的 `decompile` 读取 `RecordCheck.IsReach`。 |

原版钟表店的报告给出 `clueHint`。查看 `consumers`，可以找到使用相应线索的“查看店铺”按钮。原版酒厂的报告给出 `roomTransfer`。分别看进入该节点的 `incoming` 和从互动出发的 `outgoing`。要查剧情是否直接调用该互动，查看 `directCalls`。如果报告给出 `unclassified`，按配置路径核对用途。[互动判断规则](module-audit-interactions.mjs)

## 用《废弃仓库》验收结局

| 玩家进度 | 详细报告中的证据 | agent 核对什么 |
|---|---|---|
| 刚进仓库 | “与守卫交谈”对“仓库守卫已击倒”的判断为 `passesWhenAbsent`。“离开仓库”要求同一记录存在。 | 核对守卫交谈的其他条件。核对玩家此时能否提前触发胜利结局。 |
| 战斗结束 | 两个互动都指向 `sources[0]`。该位置在守卫交谈触发的战斗胜利分支。 | 核对胜利分支写入的记录名。检查失败分支是否也写入这条记录。 |
| 战胜守卫后离场 | `endings` 把结局定位到 `LeaveWarehouse` 的直接动作。 | 核对玩家主动离场时触发的结算及文字。 |

如果作品还允许提前离开，另查这条路线的结局文字是否符合当时的进度。文件验收后，玩家能否走到守卫面前、战后能否继续移动，以及离场时是否出现结算画面，留到游戏内验收。[《废弃仓库》房间配置](../reference/abandoned_warehouse/Project_Depersonal/Assets/Resources/Config/GameModules/AbandonedWarehouse/Room/Warehouse.txt)
