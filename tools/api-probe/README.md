# Mono 程序集探针

用 ILSpy 读取《人格解体》安装目录中的程序集。探针可查看私有成员、反编译 C# 和 IL，以及搜索字符串字面量。它不执行被检查的程序集。

原生工程使用游戏内置运行时。调用 `inspect_game_api` 需要可用的 .NET SDK 8 或更高版本。工具按当前 SDK 构建探针，构建输出在 `bin/` 和 `obj/`。依赖随仓提供。第三方组件信息见[许可](../../THIRD_PARTY_LICENSES.md)。

在工作区通过 `try_set_game_dir` 记录安装目录后，调用 `inspect_game_api`。`dll` 默认取 `Assembly-CSharp`。

| 动作 | 参数示例 | 结果 |
|---|---|---|
| `search` | `target: CreatorProject` | 名称含该子串的类型和成员。 |
| `members` | `target: CreatorProjectManager` | 类型、基类与成员。 |
| `decompile` | `target: CreatorProjectManager`、`member: OpenProject` | 指定方法的 C#。省略 `member` 时读取整个类型。 |
| `il` | `target: CreatorProjectManager`、`member: OpenProject` | 指定方法的 IL。 |
| `strings` | `target: Project_Depersonal` | 与子串匹配的程序集字符串。 |

维护者可从仓库根目录直接复核。以下为使用 .NET 9 SDK 的 PowerShell 示例。`$managed` 指向经 `check_game_paths` 核对的游戏程序集目录。

```powershell
dotnet build tools/api-probe -c Release -p:ApiProbeTargetFramework=net9.0
dotnet tools/api-probe/bin/Release/net9.0/api-probe.dll --managed $managed --dll Assembly-CSharp --action decompile --target CreatorProjectManager --member OpenProject
```

源码和随仓依赖来自 `escape-from-duckov-mod@cb48ebc`。游戏程序集留在本机安装目录。
