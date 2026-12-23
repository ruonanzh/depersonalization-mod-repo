# DP 离线候选值

快照取自 Windows Steam 27502592。本体在 `base.json`，DLC 在 `MDJX.json`。编辑器可以直接读取相应的 JSON。只有刷新快照时才需要游戏安装目录。

| 来源 | 表记录 | 按类别去重的资源键 | 房间文件 | 人物相关九张表 | 头像键 | 模型预制体键 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 本体 | 3388 | 13640 | 258 | 1915 | 182 | 257 |
| MDJX | 405 | 1158 | 65 | 320 | 17 | 0 |

- `tables` 按表保存 `key` 和可用的短名称。同名或同号记录按来源保留。物品沿用 `itemEffectiveId`。角色、模型、职业、物品、战技、敌方战技、法术、特质、状态构成人物页的九张表。
- `Charator.textKeys` 只统计角色配置里用过的本地化键。没有校验语言包。模型的 `name` 是说话人标签，`key` 才是模型名。模型和附加动画的 `actions` 仅属于该记录。
- `resources` 按引用类别记录原始登记数和可查的键。沿用 `resourceRows` 选择新旧格式，同类同键取最后一条登记，缺少路径时不列入候选。注册表无法保证素材可加载。MDJX 的 45 个模型名称与预制体键分别统计。
- `modules` 按模块目录分组，保留房间、地图、阶段、线索、任务节点等。MDJX 有一个名为 `.txt` 的房间文件没有房间键，记录为 null。未推断缺失键。当前 Mod 内的线索等局部引用不能直接使用其他模块的数据。
- 范围限于提取脚本列出的表、模块字段和注册表。跳过外部 UGC 链接、聊天配置、热更新校验、资源文件和剧情正文。未覆盖运行时生成的值。查不到候选时仍可保留原值。

从 DP 仓根目录运行以下命令，传入对应版本的实际路径和 Steam 构建号。全量对照测试通过环境变量 `DP_OFFLINE_27502592` 定位同一版本的 StreamingAssets。

```sh
node scripts/export-editor-candidates.mjs "<StreamingAssets>" 27502592
node --test scripts/test-editor-candidates.mjs scripts/test-shipped-configs.mjs
```

规划仓的 HTML 示例使用 `node scripts/sync-dp-character.mjs <DP仓路径>` 生成可随页面打开的子集。加上 `--check` 可核对是否同步。
