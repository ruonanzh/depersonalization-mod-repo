# 原生内容表及加载范围

Windows Steam 构建 `21475384` 的 `Assembly-CSharp.dll` 中，`ResourceConfigurationData.LoadAllFactoryData` 注册了 35 项加载配置。下表的 25 项允许从模组加载。具体作品的效果用游戏试玩核对。房间、任务、结局和工程资源有各自的加载入口，定位方法见[查资料](../SKILL.md#查资料)。

表名相对于原版的 `Game/`。`inspect_game_data` 和 `find_game_asset` 的 `installed=true` 查询按本机安装的配置热更新核对原版记录。编辑器试玩可能使用基础配置，涉及热更新记录时还需在正常游玩模式验证。

原版表对应到模组工程是 `Project_Depersonal/Assets/Resources/Config/Game/`。部分注册项在原版目录里没有单独样本，例如此构建的 `CommonShop`。这时可查随包工程或对应类型的读取方法。

| 表名 | 玩家想做什么 | 需要一起核对的数据 |
|---|---|---|
| `Charator` | 定义剧情角色或敌人 | 房间 NPC 的 `RoleConfigId` 指向角色的 `CharacterId`。角色模型还可被房间实例覆盖。 |
| `PartnerData` | 定义可招募伙伴 | 在角色数据上增加伙伴 ID、解锁和关联模块。招募时还要查触发入队的事件。 |
| `CharacterCreation` | 增加创建调查员时可选的形象 | 核对模型和头像引用。职业及起始物品查 `Career`。 |
| `RoleModel` | 定义人物的外观和动作 | 按模型名核对头像、移动状态、动画和挂点。 |
| `Speaker` | 指定说话角色的发声参数 | 查角色名和 `Parames`。具体台词查剧情事件。 |
| `ExtraAnim` | 加一段可引用的精灵动画 | 核对动画的效果名和使用该动画的位置。 |
| `Career` | 定义职业、职业技能和初始物品 | 起始物品清单引用 `Item` 中的物品。 |
| `Trait` | 增加特质及其触发效果 | 核对能否在创建调查员时获得、能否重复，以及效果触发时机。 |
| `Item` | 定义道具或装备 | 核对物品 ID、类型、图标和使用效果。核对玩家获得的是哪件物品。任务要求交出这件物品时，核对两个动作引用的物品 ID。 |
| `ItemProcess` | 配置加工或合成 | 核对加工方案、成功和失败的产物，以及方案引用的物品、法术或线索。 |
| `MythicalItem` | 定义神话物品 | 核对关联物品 ID、解锁和触发事件。 |
| `CommonShop` | 定义商店 | 游戏用 `ShopKey` 查找这家商店。`RTECommonShopConfig` 配置店主、资金和商品。 |
| `BattleSkill` | 定义角色的战斗技能 | 与怪物技能共用 `MOD.BattleSkillTableData` 类型，加载时分别指定目录。 |
| `MonsterBattleSkill` | 定义怪物的战斗技能 | 查怪物实际引用的技能和本目录的记录。 |
| `Magic` | 定义法术 | 核对目标、条件、消耗及相关状态。原版法术解锁池另有公共配置。 |
| `Buff` | 定义可施加的状态效果 | 从技能、法术或事件中核对施加的是哪个状态。 |
| `BattleEnhance` | 配置战斗强化 | 基础效果用 `BaseOpts`，强化后的效果用 `AdvanceOpts`。 |
| `BattleRandomEvent` | 定义战斗随机事件 | 核对条件、效果和单场触发次数。原版场景的随机事件池另有公共配置。 |
| `ExploreInitiativeSkill` | 定义探索时可主动使用的技能 | 核对显示条件和执行动作。 |
| `TermData` | 为游戏对象关联术语名称和说明 | 例如武器类型术语通过 `WeaponTermData.CheckLink` 匹配武器类型。 |
| `TextModule` | 写从幕间进入的故事 | `MOD.InterludeData` 含开场、锁定条件、BGM 和内容配置。模组选择界面的文字团查 `GameModules`。 |
| `InterludeVacat` | 增加幕间休假活动 | 配置活动消耗、条件和结果。 |
| `InterludeStudy` | 增加幕间学习活动 | 配置学习消耗、关联技能，以及成功和失败的动作。 |
| `SceneTemplate` | 复用场景模板 | `MODHelper.LoadSceneTemplate` 读取场景对象和可选的寻路数据。作品中的具体房间查模块的 `Room/`。 |
| `ChatParam` | 配置聊天服务参数 | 查服务设置和指令。普通 NPC 的对白内容查房间事件。 |

## 当前批量加载器关闭模组加载的表

以下 10 项在同一个注册方法中显式设置了 `disableUGCLoad: true`。这些原版数据可用于理解玩法；通过普通模组增加同类条目前，需另查实际加载入口。

| 表名 | 原版用途 |
|---|---|
| `Achievement`、`GameAchievement` | 分别保存成就条件，以及游戏成就的展示、隐藏、模块绑定和 Steam ID 等信息。 |
| `Tutorial`、`HelpSystemData`、`DescriptionTemplate` | 教程、帮助内容、描述模板。 |
| `CharacterTemplate` | 预设角色的职业、属性、技能、法术和特质。创建界面里的可选形象查上表的 `CharacterCreation`。 |
| `DamageAttrInteraction`、`CommonBattleEffectShow`、`RelationSkill` | 分别配置伤害属性交互、通用战斗演出、关系技能的替代检定等。 |
| `RTEPlayerModData` | 玩家作品评选活动的参评作品、评委和奖项。 |

游戏更新后，按 [game-inspector](../../game-inspector/SKILL.md) 核对资源注册和工程收录逻辑。可从 `ResourceConfigurationData` 和 `GetAllFactoryConfig` 查起。

- 用 `inspect_game_api` 的 `search` 和 `members` 核对类型和签名。用 `references` 查调用者，用 `callees` 查方法直接调用的其他方法。
- 用 `decompile` 核对注册项、加载开关以及工坊和本地工程的收录分支。需要跨文件搜索实现时，用 `inspect_game_code` 的 `search`。
- 需要确认目录名时，查注册调用指定的目录或对应类型的 `GetFolderName`。
