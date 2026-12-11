# 《旧裁缝铺》的三个房间互动示例

这三段都来自已经试玩到结算的《旧裁缝铺》。[试玩记录](README.md) · [房间原件](Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/Room/TailorShop.txt) · [模块原件](Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/ModuleForm.txt)

房间的 `Room.value.NodeKeys` 登记了 `SpawnPoint`、`TalkToOldLady`、`SewingBasket`、`LeaveShop`，`Room.value.NpcKeys` 登记了 `OldLady`。在 `Design.value` 的 `Common` 下查这些节点。互动节点的 `MOD_Data_Node` 组件把触发项存于 `EventData.Tags.Tags`。

## 1. 点击 NPC 播对白

**需求。** 点老太太时，她说银顶针丢了。对白里同时有旁白和调查员台词。

**原件。** 查节点 `TalkToOldLady` 的「与老太太说话」。`MOD_Data_Node.BindNpc` 是 `OldLady`，与 NPC 实例的 `RoleKey` 一致。触发项的 `Tag` 是 `14`，`Config` 是 `GamePlayTag.TouchTriggerConfig,Assembly-CSharp`。「与老太太说话」同时出现在 `TipTitle` 和 `Config.Localization_ButtonName.InputText`。对白动作是 `Config.Opts[0]` 的 `GamePlayEvent.TimeLine.NpcEachDialogOption,Assembly-CSharp`。

| 原件的 `Dialogs` 行 | `Data.IsNarrator` | `Data.Target_Role.IsHero` | `Data.Target_Role.TargetNpcKey` |
| --- | --- | --- | --- |
| 第 1 句，铺垫铺子里的气味和光线 | `true` | `false` | `null` |
| 第 2 句，老太太让调查员坐 | `false` | `false` | `OldLady` |
| 第 3 句，调查员问她怎么没缝东西 | `false` | `true` | `null` |

三种说话者的原文字段都是 `Dialogs[i].Data.Localization_DesKey.InputText`。按实际播放顺序读取原件的 `Dialogs`。

## 2. 写一条记录，用它切换互动

**需求。** 交还银顶针后关闭寻物对白，打开交付后的对白。

**原件。** 同一节点 `TalkToOldLady` 有三项触发。自定义记录由 `RecordCheck` 的 `TagChecks` 读取，由 `Config.Opts` 里的 `SaveRecordOption` 写入。

| 按钮 | 读取的条件 | 按顺序执行的动作 |
| --- | --- | --- |
| 与老太太说话 | `银顶针已归还` 的 `State: 1`，原件用它检查记录不存在 | 播寻物对白 |
| 把银顶针还给她 | `找到银顶针` 的 `State: 0`，`银顶针已归还` 的 `State: 1`，并且 `NeedItems.Ids` 含 `906001` | 播交还对白，扣除顶针，写入 `银顶针已归还` |
| 和老太太再聊聊 | `银顶针已归还` 的 `State: 0`，原件用它检查记录存在 | 播交还后的对白 |

读取和写入都用 `UseCustomWorldKey: true`，两处 `CustomWorldKey` 必须一致。交还时用 `GamePlayEvent.Record.SaveRecordOption,Assembly-CSharp`，原件值为 `RecordType: 1`、`Result: 1`、`Value: 1`。`找到银顶针` 的写入来源在 `SewingBasket`。

## 3. 条件满足后离场结算

**需求。** 银顶针归还后，玩家在出口听到门铃声，进入一次正式结算。

**原件。** 节点 `LeaveShop` 已在 `Room.value.NodeKeys` 登记。「离开裁缝铺」的 `TagChecks` 使用 `银顶针已归还` 和 `State: 0`。`Config.Opts[0]` 播门铃旁白，`Config.Opts[1]` 是 `GamePlayEvent.ModuleClearOption,Assembly-CSharp`，`ClearMode` 为 `1`。两段结算正文在该动作的 `ClearText.Datas[].InputText`。

这是隐式结局。原件的 `EndingKey` 为空，`ModuleForm.txt` 也没有显式结局登记。模块表单的首房 `Module.value.Stages[0].Rooms[0].DataKey` 是 `TailorShop`。目标工程已有显式结局时，从目标模块的 `ModuleRecord.value.EndingConfig` 核对动作应引用的键。

## 应用到当前房间

从当前工程取 NPC 实例键、互动键、父节点引用和结局键。为新对象登记当前房间的唯一 ID。保留相邻节点和 ES3 原文。先核对登记处和动作里用的是同一个键，再运行单文件检查。
