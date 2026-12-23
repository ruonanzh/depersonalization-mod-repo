# find_game_asset 搜索与引用回归基线

基准提交 `d12304f`，Windows Steam 构建 `27502592`，Pi Desktop `0edf29c`。下列资源数量、路径和耗时是本次观测值。游戏更新后按新安装复核，不把这些值用作版本门槛。

## 搜索范围和输出

- 默认搜索游戏本体和已安装的 DLC。来源发现见 [shipped-configs.ts](../tools/shipped-configs.ts)。当前 Mod、`ExtraUGCProject` 下的所有本地副本和 Steam 工坊目录均不参加原版搜索。
- `keywords` 至少含一个非空词，任一词可命中。复用 [asset-search.ts](../.pi/lib/asset-search.ts) 的评分和拼音匹配。拼音可能命中同音词，分数只用于排序和过滤。
- 各组独立排序。保留前 10 个已有候选，从第 11 个起过滤低于 50 分的结果。房间最多 20 个，其他类别最多 20 条记录和 20 条资源。返回数按实际展示量统计。无分页，关键词搜索只返回文本。
- 记录与资源分别看 `candidates` 和 `assetMatches`。房间搜索看 `rooms`，用 `kind=room` 和 `roomId` 单独读取详情和可用预览。来源不可读时检查 `PARTIAL` 和失败来源，勿由零命中推断不存在。

| kind | 回归重点 |
|---|---|
| `room`、`character`、`item` | 探索房间和物件、人物和出场位置、物品记录和关联资源 |
| `image`、`magic` | 区分图片登记、魔法记录和图标引用 |
| `skill`、`buff` | 保留技能所属表和 ID，区分状态 ID 和图标 |
| `mythicalItem`、`effect` | 区分 Index 与 ItemId，区分特效预制件、战斗表现和帧特效 |
| `music`、`sound` | `AudioReference.ReferenceType` 分别为 1 和 2，保留 Key、路径、来源和同名冲突标记 |
| `animation` | 区分配置与真实动作，关联骨骼、图集和贴图。动作映射区分 exact、case_only、missing、unverified |

## 3.1 隐藏 App 实测

在四个隔离会话中用自然语言提问，均主动调用了 `find_game_asset`。写入测试使用 [废弃仓库房间样例](../reference/abandoned_warehouse/Project_Depersonal/Assets/Resources/Config/GameModules/AbandonedWarehouse/Room/Warehouse.txt) 的副本。回读 ES3 后按字段比较，样例原件未变。耗时为整个会话耗时。

| 任务 | 验收结果 | 耗时 |
|---|---|---:|
| 搜战斗音乐 battle_lvl3 | 只改 `Room.value.BattleConfig.Auido.DefaultAudio.AudioReference.Key` 为 `battle_lvl3_loop`。探索音乐不变 | 51 秒 |
| 更换文森特 MoveType=1 的木板脚步声 | `MoveSound.AudioData` 下的 `AudioRes` 和 `AudioReference.Key` 从 RR1 同步改为 RR3。首次文本编辑失败，重试后保存成功 | 47 秒 |
| 查 Model_NPC_744_SP_2 | 关联 WhoreC，配置 Idle 对应骨骼 idle，标记大小写差异，列出 JSON、Atlas 和 PNG | 32 秒 |
| 查 SFX_BadEnd | 保留 `Sound/Audio/UI/Other/SFX_BadEnd` 和 `Sound/Audio/UI/SFX_BadEnd` 两个路径，提示无法仅靠 Key 选定文件 | 93 秒 |

原版注册表有 225 条音乐和 354 条音效记录，音效有 352 个不同的 Key。检索到 63 条 SpineAnim 配置，其中 10 套具有独立骨骼文件，61 个动作均能关联图集和贴图。已确认的原版音频可直接引用。非空 `AudioRes` 优先于 BGM 引用。随包资源还需核对目标工程可见性和玩家依赖。

本次验证覆盖搜索、配置关联和保存。没有安装测试模组或验证游戏内播放。3.2 音频试听、3.3 Spine 播放器暂缓，搜索结果不承诺可播放。

## 复跑

从仓库根目录运行，使用项目现有的 Pi Desktop 开发依赖。

```sh
node --test scripts/test-asset-search.mjs scripts/test-compatible-assets.mjs "scripts/test-find-*.mjs" scripts/test-query-tool-copy.mjs
node --test --test-concurrency=4 "scripts/test-*.mjs" ".pi/lib/*.test.mjs"
```

基准全量结果为 636 项，629 通过，7 跳过。复测时另核对跳过项及本机可用样例。改搜索逻辑后，在隐藏 App 重做上表任务，核对实际调用参数、来源、文件差异和最终答复。
