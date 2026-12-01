# 原生工程速查

以下文件在 Windows Steam 构建 `21475384` 中核对。路径以游戏数据目录里的 `StreamingAssets/` 为起点。

| 要查的内容 | 在哪核对 |
|---|---|
| 可选调查员的形象 | `Game/CharacterCreation/1.txt` 的 `RoleModelReference` 和 `HeadIconReferenece` |
| 放在房间的 NPC | 随包《诡舰迷踪》的 `Project_Depersonal/Assets/Resources/Config/Game/Charator/218501.txt` |
| 任务链与房间事件 | 原版 `GameModules/KASENDELADEHEISEJIANIANHUA/ModuleForm.txt` 的 `TaskChainConfigs`；同一模组的 `Room/BENZHAIDIWAIJING.txt` 以 `ChainKey`、`NodeKey` 引用任务节点 |
| 参考工程 | `ExtraUGCProject/3149119351`（《诡舰迷踪》）和 `ExtraUGCProject/3098816861`（《天空尽头的来客》） |

**打开工程。** 在游戏内置编辑器里选择包含 `Project_Depersonal` 的文件夹。模块配置位于工程内的 `Assets/Resources/Config/GameModules/<模块键>/ModuleForm.txt`。房间位于同一模块的 `Room/` 下。单独添加表数据的作品可以没有剧情模块。

**读取对白。** 房间保存为 Easy Save 3（ES3）文本。随包《诡舰迷踪》的 `Room/CHUANSUOJICANGNEI.txt` 含带反斜杠的中文引号。查看或修改对白时，保留未知字段、类型信息和已有转义。严格 JSON 解析器报错时用游戏读取结果核对。

**区分状态。** 编辑器可以试玩本地工程。Steam 订阅、下载完成和游戏开关分别有自己的状态。`install_mod` 在绑定目录内的 `.delivery/` 生成独立工程，每次交付保留上一份。试玩最新改动时选工具这次返回的路径。随包作品的 `Uploader` 含作者上传信息，不能当作新模组的元数据。

开发组提供分步骤示例。[创建工程](https://meownaturn.yuque.com/cgigk7/depersonal/hi41po6gl148glp0) · [配置剧情事件](https://meownaturn.yuque.com/cgigk7/depersonal/is87t97y7nwe1d4c) · [NPC 对话](https://meownaturn.yuque.com/cgigk7/depersonal/wlgbvavri3yyf8yb) · [GM 测试工具](https://meownaturn.yuque.com/cgigk7/depersonal/xd3v41t72o1omg72)
