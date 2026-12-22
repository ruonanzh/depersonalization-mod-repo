# 游戏程序集探针

`inspect_game_api` 和 `inspect_game_code` 使用 Pi Desktop 内置的 .NET 运行时和本目录的预编译探针。玩家无需安装 SDK、下载依赖或编译探针。探针只读取程序集，不运行游戏代码。查询示例和分页规则见 [game-inspector](../../.pi/skills/game-inspector/SKILL.md)。

先用 `try_set_game_dir` 确认游戏目录。热更新版的 API 查询默认读取 `HotfixBaseline/pc` 顶层游戏程序集。源码缓存默认覆盖 `Project.Scripts.Runtime`、`Project.Data.Runtime` 和 `Assembly-CSharp`。旧版 Mono 默认读取 `Assembly-CSharp`。程序集副本和反编译结果只保留在本机。

## 维护

通用探针和查询逻辑由 [csharp-game-inspector](https://github.com/ruonanzh/csharp-game-inspector) 维护。升级时按[接入指南](https://github.com/ruonanzh/csharp-game-inspector/blob/main/INTEGRATION.md) 同步并核对[版本与校验值](../../vendor/csharp-game-inspector/revision.json)。第三方组件见[许可](../../THIRD_PARTY_LICENSES.md)。

游戏专属的类型层级读取由 `tools/dp-metadata` 提供。仅维护者修改该工具后才需要重新生成其随仓文件。将 `PI_DESKTOP_DOTNET` 和 `PI_DESKTOP_CSC` 分别设为内置 dotnet 和 Roslyn 编译器的绝对路径，然后在仓库根目录运行 `node tools/dp-metadata/build.mjs`。
