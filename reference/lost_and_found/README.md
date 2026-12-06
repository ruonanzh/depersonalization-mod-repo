# 《失物招领处》文字支线样例

管理员请玩家在失物架上找一块铜壳怀表。玩家可以拒绝，也可以接下委托，找到怀表并交给管理员领取 120 工钱。故事在一个文字房间里完成，流程止于委托交付。工程用世界记录保存进度，没有配置任务追踪或整部模组的结算。[原生工程](Project_Depersonal/)

## 普通游戏试玩记录

2026 年 12 月 6 日，玩家在 Windows Steam 构建 `21475384` 的普通游戏里验过以下六步。试玩时安装的四份工程文件均已与源件逐个核对 SHA-256。

| 玩家操作 | 实际结果 |
|---|---|
| 接委托前选「翻找失物架」 | 架上有「失主登记之前，烦请勿动」的提示，背包里没有怀表。 |
| 「与管理员交谈」时选「我没空」，再与他交谈 | 仍可选「我去找」接取委托。 |
| 接取后先和管理员交谈 | 管理员提示去柜台后面找，金钱不增加。 |
| 连续两次「翻找失物架」 | 第一次取得一块「旧怀表」，第二次只看到旧手套和皮鞋。 |
| 拿着怀表与管理员交谈，交表后再交谈 | 背包扣除怀表，金钱增加 120。再次交谈时金额不变。 |
| 交付后保存并读档，再与管理员交谈、翻找失物架 | 工钱已经结清，怀表和奖励都不能重复领取。 |

## 工程里的对应文件

[模块配置](Project_Depersonal/Assets/Resources/Config/GameModules/LostAndFound/ModuleForm.txt)将首房设为 `LostAndFoundOffice`。[管理员角色表](Project_Depersonal/Assets/Resources/Config/Game/Charator/888101.txt)的角色 ID 是 `888101`。[物品表](Project_Depersonal/Assets/Resources/Config/Game/Item/888201.txt)把对白里的铜壳怀表命名为「旧怀表」，物品 ID 是 `888201`。

接取、搜架和交付都写在[房间事件](Project_Depersonal/Assets/Resources/Config/GameModules/LostAndFound/Room/LostAndFoundOffice.txt)里，可以用下面的记录名定位写入动作和读取条件。

| 世界记录 | 何时写入 | 影响的互动 |
|---|---|---|
| `LNF_Accepted` | 选择「我去找」 | 允许从失物架找到怀表。选择「我没空」时仍可再次接取。 |
| `LNF_ShelfSearched` | 第一次从失物架取得旧怀表 | 再翻架子只显示已搜过的对白。 |
| `LNF_RewardClaimed` | 管理员收下怀表并支付工钱 | 再与管理员交谈时说明已经结清。 |
